import React, { useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, Pencil, ShieldAlert } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { DataTable } from '../components/ui/DataTable';
import {
  FormErrorBanner,
  FormField,
  ModalFooter,
  inputClassName,
} from '../components/ui/FormField';
import { Modal } from '../components/ui/Modal';
import { OrderJourneyModal } from '../components/ui/OrderJourneyModal';
import { PageHeader } from '../components/ui/PageHeader';
import { StageTabs } from '../components/ui/StageTabs';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  calcOrderKitStatus,
  calcRemainingProducibleForOrder,
  calcSfgAccepted,
} from '../services/calculations';
import { canApprovePartialKit, canEditModule } from '../services/permissions';
import { erpService, useErpStore } from '../store/useErpStore';
import { JobCard, JobCardStatus, ShiftType } from '../types/erp';

interface ReadyOrderQueueRow {
  rowType: 'ready';
  id: string;
  jobCardNo: string;
  orderId: string;
  orderNo: string;
  kitNo: string;
  sfgCode: string;
  sfgName: string;
  plannedQty: number;
  materialIssuedSummary: string;
  startDate: string;
  endDate: string;
  machine: string;
  shift: string;
  operator: string;
  status: 'Ready for JC';
  isPartialKit: boolean;
  adminApprovedBy?: string;
}

type JobCardTableRow = (JobCard & { rowType: 'jobcard' }) | ReadyOrderQueueRow;

const createJcSchema = z.object({
  plannedQty: z.coerce.number().positive('Planned qty must be > 0'),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
  machine: z.string().min(2, 'Machine is required'),
  shift: z.enum(['Morning', 'Afternoon', 'Night']),
  operator: z.string().min(2, 'Operator name is required'),
  remarks: z.string().optional(),
});

const editJcSchema = z.object({
  plannedQty: z.coerce.number().positive('Planned qty must be > 0'),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
  machine: z.string().min(2, 'Machine is required'),
  shift: z.enum(['Morning', 'Afternoon', 'Night']),
  operator: z.string().min(2, 'Operator name is required'),
  status: z.enum([
    'Pending Approval',
    'Released',
    'In Progress',
    'Completed',
    'On Hold',
    'Cancelled',
  ]),
  remarks: z.string().optional(),
});

const produceSfgSchema = z
  .object({
    actual: z.coerce.number().positive('Actual produced must be > 0'),
    rejected: z.coerce.number().min(0, 'Rejected cannot be negative'),
    scrap: z.coerce.number().min(0, 'Scrap cannot be negative'),
    batch: z.string().min(2, 'Batch number is required'),
    date: z.string().min(1, 'Production date is required'),
    operator: z.string().min(2, 'Operator is required'),
    qcStatus: z.enum(['Pending', 'Passed', 'Partial', 'Rejected']),
    warehouse: z.string().min(2, 'Warehouse is required'),
    remarks: z.string().default(''),
  })
  .refine((v) => v.rejected <= v.actual, {
    message: 'Rejected qty cannot exceed Actual produced',
    path: ['rejected'],
  });

type CreateJcValues = z.infer<typeof createJcSchema>;
type EditJcValues = z.infer<typeof editJcSchema>;
type ProduceSfgValues = z.infer<typeof produceSfgSchema>;

const JC_STATUSES: JobCardStatus[] = [
  'Pending Approval',
  'Released',
  'In Progress',
  'Completed',
  'On Hold',
  'Cancelled',
];
const SHIFTS: ShiftType[] = ['Morning', 'Afternoon', 'Night'];

export const JobCardsPage: React.FC = () => {
  const data = useErpStore((s) => s.data);
  const user = useErpStore((s) => s.getCurrentUser());
  const execute = useErpStore((s) => s.execute);

  const canEdit = canEditModule(user.role, 'jobCards');
  const canProduce = canEditModule(user.role, 'sfgProduction');
  const isAdmin = canApprovePartialKit(user.role);

  const [activeTab, setActiveTab] = useState<'pending' | 'history'>('pending');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [creatingFromReady, setCreatingFromReady] = useState<ReadyOrderQueueRow | null>(null);
  const [updatingJc, setUpdatingJc] = useState<JobCard | null>(null);
  const [jcUpdateMode, setJcUpdateMode] = useState<'approve' | 'produce' | 'edit'>('edit');
  const [viewingOrderId, setViewingOrderId] = useState<string | null>(null);

  const createForm = useForm<CreateJcValues>({ resolver: zodResolver(createJcSchema) });
  const editForm = useForm<EditJcValues>({ resolver: zodResolver(editJcSchema) });
  const produceForm = useForm<ProduceSfgValues>({ resolver: zodResolver(produceSfgSchema) });

  const tableRows = useMemo<JobCardTableRow[]>(() => {
    const readyRows: ReadyOrderQueueRow[] = [];
    for (const order of data.orders) {
      if (order.status === 'Cancelled' || order.status === 'Completed') continue;
      const bom = data.boms.find((b) => b.id === order.bomId);
      const orderKits = data.kitting.filter((k) => k.orderId === order.id);
      if (!bom || orderKits.length === 0) continue;

      const cap = calcRemainingProducibleForOrder(
        order.id,
        data.kitting,
        bom,
        data.jobCards
      );
      if (cap.remainingProducible <= 0) continue;

      const kitStatus = calcOrderKitStatus(orderKits);
      readyRows.push({
        rowType: 'ready',
        id: `ready_${order.id}`,
        jobCardNo: 'Unscheduled',
        orderId: order.id,
        orderNo: order.orderNo,
        kitNo: orderKits[0].kitNo,
        sfgCode: bom.sfgCode,
        sfgName: bom.sfgName,
        plannedQty: cap.remainingProducible,
        materialIssuedSummary: orderKits
          .map((k) => `${k.materialCode}: ${k.issued}/${k.required} ${k.uom}`)
          .join(' | '),
        startDate: '-',
        endDate: '-',
        machine: '-',
        shift: '-',
        operator: '-',
        status: 'Ready for JC',
        isPartialKit: kitStatus !== 'Full',
      });
    }

    const existingRows: JobCardTableRow[] = data.jobCards.map((jc) => ({
      ...jc,
      rowType: 'jobcard',
    }));

    return [...readyRows, ...existingRows];
  }, [data.orders, data.boms, data.kitting, data.jobCards]);

  const pendingRows = useMemo(
    () =>
      tableRows.filter(
        (r) =>
          r.rowType === 'ready' ||
          (r.status !== 'Completed' && r.status !== 'Cancelled')
      ),
    [tableRows]
  );

  const historyRows = useMemo(
    () =>
      tableRows.filter(
        (r) =>
          r.rowType === 'jobcard' &&
          (r.status === 'Completed' || r.status === 'Cancelled')
      ),
    [tableRows]
  );

  const filteredRows = useMemo(() => {
    const base = activeTab === 'pending' ? pendingRows : historyRows;
    if (statusFilter === 'ALL') return base;
    return base.filter((r) => r.status === statusFilter);
  }, [activeTab, pendingRows, historyRows, statusFilter]);

  const openCreateModal = (readyRow: ReadyOrderQueueRow) => {
    setCreatingFromReady(readyRow);
    createForm.reset({
      plannedQty: readyRow.plannedQty,
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10),
      machine: 'CNC-Turn-01',
      shift: 'Morning',
      operator: 'S. Jadhav',
      remarks: '',
    });
  };

  const selectJcMode = (mode: 'approve' | 'produce' | 'edit', jc: JobCard) => {
    setJcUpdateMode(mode);
    if (mode === 'produce') {
      const alreadyAccepted = data.sfgProduction
        .filter((p) => p.jobCardId === jc.id)
        .reduce((s, p) => s + p.accepted, 0);
      const remaining = Math.max(1, jc.plannedQty - alreadyAccepted);
      produceForm.reset({
        actual: remaining,
        rejected: 0,
        scrap: 0,
        batch: `${jc.sfgCode}-B${String(data.sfgProduction.length + 1).padStart(2, '0')}`,
        date: new Date().toISOString().slice(0, 10),
        operator: jc.operator,
        qcStatus: 'Passed',
        warehouse: 'SFG-Floor-1',
        remarks: '',
      });
    } else if (mode === 'edit') {
      editForm.reset({
        plannedQty: jc.plannedQty,
        startDate: jc.startDate,
        endDate: jc.endDate,
        machine: jc.machine,
        shift: jc.shift,
        operator: jc.operator,
        status: jc.status,
        remarks: jc.remarks ?? '',
      });
    }
  };

  const openUpdateRow = (row: JobCardTableRow) => {
    if (row.rowType === 'ready') {
      openCreateModal(row);
      return;
    }
    setUpdatingJc(row);
    const defaultMode: 'approve' | 'produce' | 'edit' =
      row.status === 'Pending Approval' && isAdmin
        ? 'approve'
        : (row.status === 'Released' || row.status === 'In Progress') && canProduce
          ? 'produce'
          : 'edit';
    selectJcMode(defaultMode, row);
  };

  const onCreateSubmit = (values: CreateJcValues) => {
    if (!creatingFromReady) return;
    const res = execute(
      (state) =>
        erpService.createJobCard(state, {
          orderId: creatingFromReady.orderId,
          ...values,
        }),
      'Job Card Created',
      `SFG production Job Card created for ${creatingFromReady.orderNo}.`
    );
    if (res.ok) {
      setCreatingFromReady(null);
    } else if (res.error) {
      createForm.setError('root', { message: res.error });
    }
  };

  const onEditSubmit = (values: EditJcValues) => {
    if (!updatingJc) return;
    const res = execute(
      (state) => erpService.updateJobCard(state, updatingJc.id, values),
      'Job Card Updated',
      `${updatingJc.jobCardNo} updated.`
    );
    if (res.ok) {
      setUpdatingJc(null);
    } else if (res.error) {
      editForm.setError('root', { message: res.error });
    }
  };

  const handleConfirmApprovePartialKit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!updatingJc) return;
    const res = execute(
      (state) => erpService.approvePartialKitJobCard(state, updatingJc.id),
      'Partial-Kit Job Card Approved',
      `${updatingJc.jobCardNo} is now Released for SFG Production.`
    );
    if (res.ok) setUpdatingJc(null);
  };

  const onProduceSubmit = (values: ProduceSfgValues) => {
    if (!updatingJc) return;
    const res = execute(
      (state) =>
        erpService.recordSfgProduction(state, {
          jobCardId: updatingJc.id,
          ...values,
        }),
      'SFG Production Recorded',
      `Accepted ${calcSfgAccepted(values.actual, values.rejected)} SFG units moved to SFG Stock.`
    );
    if (res.ok) {
      setUpdatingJc(null);
    } else if (res.error) {
      produceForm.setError('root', { message: res.error });
    }
  };

  const columns = useMemo<ColumnDef<JobCardTableRow, unknown>[]>(
    () => [
      {
        accessorKey: 'jobCardNo',
        header: 'Job Card No',
        cell: ({ row }) => (
          <div>
            <span
              className={`font-mono font-semibold ${
                row.original.rowType === 'ready'
                  ? 'text-slate-500 italic'
                  : 'text-accent-700 dark:text-accent-300'
              }`}
            >
              {row.original.jobCardNo}
            </span>
            {row.original.isPartialKit && (
              <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                <ShieldAlert className="h-2.5 w-2.5" />
                Partial Kit
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'orderNo',
        header: 'Order',
        cell: ({ row }) => <span className="font-mono font-medium">{row.original.orderNo}</span>,
      },
      {
        accessorKey: 'kitNo',
        header: 'Kit',
        cell: ({ row }) => <span className="font-mono">{row.original.kitNo}</span>,
      },
      {
        accessorKey: 'sfgCode',
        header: 'SFG Code',
        cell: ({ row }) => (
          <div>
            <div className="font-mono font-medium">{row.original.sfgCode}</div>
            <div className="text-[11px] text-slate-500">{row.original.sfgName}</div>
          </div>
        ),
      },
      {
        accessorKey: 'plannedQty',
        header: 'Planned Qty',
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums">
            {row.original.plannedQty}
          </span>
        ),
      },
      {
        accessorKey: 'materialIssuedSummary',
        header: 'Material Issued',
        cell: ({ row }) => (
          <span className="block max-w-[240px] truncate font-mono text-[11px] text-slate-600 dark:text-slate-300">
            {row.original.materialIssuedSummary}
          </span>
        ),
      },
      {
        accessorKey: 'startDate',
        header: 'Start Date',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.startDate}</span>,
      },
      {
        accessorKey: 'endDate',
        header: 'End Date',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.endDate}</span>,
      },
      { accessorKey: 'machine', header: 'Machine' },
      { accessorKey: 'shift', header: 'Shift' },
      { accessorKey: 'operator', header: 'Operator' },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <StatusBadge value={row.original.status} />
            {row.original.adminApprovedBy && (
              <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                Approved: {row.original.adminApprovedBy}
              </div>
            )}
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <PageHeader
        module="jobCards"
        title="Job Cards (SFG Production Orders)"
        description="Kitted orders appear automatically as 'Ready for JC'. Click Update to create/approve/produce; click View for full history."
      />

      <StageTabs
        activeTab={activeTab}
        onChange={(tab) => {
          setActiveTab(tab);
          setStatusFilter('ALL');
        }}
        tabs={[
          { key: 'pending', label: 'Pending', count: pendingRows.length, icon: 'pending' },
          { key: 'history', label: 'History', count: historyRows.length, icon: 'history' },
        ]}
      />

      <DataTable
        data={filteredRows}
        columns={columns}
        searchPlaceholder="Search job card no, order, kit, SFG code, machine..."
        filters={[
          {
            label: 'Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { label: 'All Statuses', value: 'ALL' },
              { label: 'Ready for JC', value: 'Ready for JC' },
              ...JC_STATUSES.map((s) => ({ label: s, value: s })),
            ],
          },
        ]}
        renderActions={(row) => {
          const canUpdateRow =
            row.rowType === 'ready'
              ? canEdit
              : canEdit ||
                (row.status === 'Pending Approval' && isAdmin) ||
                ((row.status === 'Released' || row.status === 'In Progress') && canProduce);
          return (
            <>
              <button
                type="button"
                disabled={!canUpdateRow}
                onClick={() => openUpdateRow(row)}
                className="inline-flex items-center gap-1 rounded border border-accent-200 bg-accent-50 px-2 py-1 text-[11px] font-medium text-accent-700 hover:bg-accent-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-accent-800 dark:bg-accent-950/60 dark:text-accent-300"
              >
                <Pencil className="h-3 w-3" />
                Update
              </button>
              <button
                type="button"
                onClick={() => setViewingOrderId(row.orderId)}
                className="inline-flex items-center gap-1 rounded border border-surface-border px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-surface-subtle dark:text-slate-300"
              >
                <Eye className="h-3 w-3" />
                View
              </button>
            </>
          );
        }}
      />

      {/* Create Job Card Modal (from Ready for JC row) */}
      <Modal
        open={!!creatingFromReady}
        onClose={() => setCreatingFromReady(null)}
        title={creatingFromReady ? `Create Job Card — ${creatingFromReady.orderNo}` : ''}
        subtitle={
          creatingFromReady
            ? `Kit: ${creatingFromReady.kitNo} | SFG: ${creatingFromReady.sfgCode} | Producible Cap: ${creatingFromReady.plannedQty} units`
            : ''
        }
        size="lg"
      >
        {creatingFromReady && (
          <form onSubmit={createForm.handleSubmit(onCreateSubmit)} className="space-y-4">
            <FormErrorBanner message={createForm.formState.errors.root?.message} />

            {creatingFromReady.isPartialKit && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                Kit is Partial. This Job Card will require Admin approval before production.
              </p>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label="Planned SFG Qty"
                required
                error={createForm.formState.errors.plannedQty?.message}
              >
                <input
                  type="number"
                  step="any"
                  {...createForm.register('plannedQty')}
                  className={inputClassName(!!createForm.formState.errors.plannedQty)}
                />
              </FormField>
              <FormField
                label="Machine / Work Center"
                required
                error={createForm.formState.errors.machine?.message}
              >
                <input
                  {...createForm.register('machine')}
                  className={inputClassName(!!createForm.formState.errors.machine)}
                />
              </FormField>
              <FormField
                label="Start Date"
                required
                error={createForm.formState.errors.startDate?.message}
              >
                <input
                  type="date"
                  {...createForm.register('startDate')}
                  className={inputClassName(!!createForm.formState.errors.startDate)}
                />
              </FormField>
              <FormField
                label="End Date"
                required
                error={createForm.formState.errors.endDate?.message}
              >
                <input
                  type="date"
                  {...createForm.register('endDate')}
                  className={inputClassName(!!createForm.formState.errors.endDate)}
                />
              </FormField>
              <FormField label="Shift" required>
                <select {...createForm.register('shift')} className={inputClassName(false)}>
                  {SHIFTS.map((sh) => (
                    <option key={sh} value={sh}>
                      {sh}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField
                label="Operator"
                required
                error={createForm.formState.errors.operator?.message}
              >
                <input
                  {...createForm.register('operator')}
                  className={inputClassName(!!createForm.formState.errors.operator)}
                />
              </FormField>
              <FormField label="Remarks" className="sm:col-span-2">
                <input {...createForm.register('remarks')} className={inputClassName(false)} />
              </FormField>
            </div>

            <ModalFooter
              onCancel={() => setCreatingFromReady(null)}
              submitLabel="Create Job Card"
              isSubmitting={createForm.formState.isSubmitting}
            />
          </form>
        )}
      </Modal>

      {/* Unified Job Card Update Modal */}
      <Modal
        open={!!updatingJc}
        onClose={() => setUpdatingJc(null)}
        title={updatingJc ? `Update Job Card — ${updatingJc.jobCardNo}` : ''}
        subtitle={
          updatingJc
            ? `${updatingJc.orderNo} | ${updatingJc.sfgCode} | Planned: ${updatingJc.plannedQty}`
            : ''
        }
        size="lg"
      >
        {updatingJc && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {updatingJc.status === 'Pending Approval' && (
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => selectJcMode('approve', updatingJc)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                    jcUpdateMode === 'approve'
                      ? 'border-accent-600 bg-accent-600 text-white'
                      : 'border-surface-border bg-surface-subtle text-slate-700 dark:text-slate-200'
                  }`}
                >
                  Admin Approve Partial Kit
                </button>
              )}
              {(updatingJc.status === 'Released' || updatingJc.status === 'In Progress') && (
                <button
                  type="button"
                  disabled={!canProduce}
                  onClick={() => selectJcMode('produce', updatingJc)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                    jcUpdateMode === 'produce'
                      ? 'border-accent-600 bg-accent-600 text-white'
                      : 'border-surface-border bg-surface-subtle text-slate-700 dark:text-slate-200'
                  }`}
                >
                  Record SFG Production
                </button>
              )}
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => selectJcMode('edit', updatingJc)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                  jcUpdateMode === 'edit'
                    ? 'border-accent-600 bg-accent-600 text-white'
                    : 'border-surface-border bg-surface-subtle text-slate-700 dark:text-slate-200'
                }`}
              >
                Edit Job Card
              </button>
            </div>

            {jcUpdateMode === 'approve' ? (
              <form onSubmit={handleConfirmApprovePartialKit} className="space-y-4 text-xs">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <p className="font-semibold">Partial-Kit Job Card Release</p>
                  <p className="mt-1 font-mono text-[11px]">{updatingJc.materialIssuedSummary}</p>
                </div>
                <ModalFooter
                  onCancel={() => setUpdatingJc(null)}
                  submitLabel="Approve & Release Job Card"
                />
              </form>
            ) : jcUpdateMode === 'produce' ? (
              <form onSubmit={produceForm.handleSubmit(onProduceSubmit)} className="space-y-4">
                <FormErrorBanner message={produceForm.formState.errors.root?.message} />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    label="Actual Produced"
                    required
                    error={produceForm.formState.errors.actual?.message}
                  >
                    <input
                      type="number"
                      step="any"
                      {...produceForm.register('actual')}
                      className={inputClassName(!!produceForm.formState.errors.actual)}
                    />
                  </FormField>
                  <FormField
                    label="Rejected Qty"
                    required
                    error={produceForm.formState.errors.rejected?.message}
                  >
                    <input
                      type="number"
                      step="any"
                      {...produceForm.register('rejected')}
                      className={inputClassName(!!produceForm.formState.errors.rejected)}
                    />
                  </FormField>
                  <FormField label="Scrap (KG)" required>
                    <input
                      type="number"
                      step="any"
                      {...produceForm.register('scrap')}
                      className={inputClassName(false)}
                    />
                  </FormField>
                  <FormField
                    label="SFG Batch"
                    required
                    error={produceForm.formState.errors.batch?.message}
                  >
                    <input
                      {...produceForm.register('batch')}
                      className={inputClassName(!!produceForm.formState.errors.batch)}
                    />
                  </FormField>
                  <FormField label="Production Date" required>
                    <input
                      type="date"
                      {...produceForm.register('date')}
                      className={inputClassName(false)}
                    />
                  </FormField>
                  <FormField label="Operator" required>
                    <input
                      {...produceForm.register('operator')}
                      className={inputClassName(false)}
                    />
                  </FormField>
                  <FormField label="QC Status" required>
                    <select {...produceForm.register('qcStatus')} className={inputClassName(false)}>
                      <option value="Passed">Passed</option>
                      <option value="Pending">Pending</option>
                      <option value="Partial">Partial</option>
                      <option value="Rejected">Rejected</option>
                    </select>
                  </FormField>
                  <FormField label="Warehouse" required>
                    <input
                      {...produceForm.register('warehouse')}
                      className={inputClassName(false)}
                    />
                  </FormField>
                  <FormField label="Remarks" className="sm:col-span-2">
                    <input {...produceForm.register('remarks')} className={inputClassName(false)} />
                  </FormField>
                </div>
                <ModalFooter
                  onCancel={() => setUpdatingJc(null)}
                  submitLabel="Record SFG Production"
                  isSubmitting={produceForm.formState.isSubmitting}
                />
              </form>
            ) : (
              <form onSubmit={editForm.handleSubmit(onEditSubmit)} className="space-y-4">
                <FormErrorBanner message={editForm.formState.errors.root?.message} />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    label="Planned Qty"
                    required
                    error={editForm.formState.errors.plannedQty?.message}
                  >
                    <input
                      type="number"
                      step="any"
                      {...editForm.register('plannedQty')}
                      className={inputClassName(!!editForm.formState.errors.plannedQty)}
                    />
                  </FormField>
                  <FormField label="Status" required>
                    <select {...editForm.register('status')} className={inputClassName(false)}>
                      {JC_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField
                    label="Start Date"
                    required
                    error={editForm.formState.errors.startDate?.message}
                  >
                    <input
                      type="date"
                      {...editForm.register('startDate')}
                      className={inputClassName(!!editForm.formState.errors.startDate)}
                    />
                  </FormField>
                  <FormField
                    label="End Date"
                    required
                    error={editForm.formState.errors.endDate?.message}
                  >
                    <input
                      type="date"
                      {...editForm.register('endDate')}
                      className={inputClassName(!!editForm.formState.errors.endDate)}
                    />
                  </FormField>
                  <FormField
                    label="Machine"
                    required
                    error={editForm.formState.errors.machine?.message}
                  >
                    <input
                      {...editForm.register('machine')}
                      className={inputClassName(!!editForm.formState.errors.machine)}
                    />
                  </FormField>
                  <FormField label="Shift" required>
                    <select {...editForm.register('shift')} className={inputClassName(false)}>
                      {SHIFTS.map((sh) => (
                        <option key={sh} value={sh}>
                          {sh}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField
                    label="Operator"
                    required
                    error={editForm.formState.errors.operator?.message}
                  >
                    <input
                      {...editForm.register('operator')}
                      className={inputClassName(!!editForm.formState.errors.operator)}
                    />
                  </FormField>
                  <FormField label="Remarks">
                    <input {...editForm.register('remarks')} className={inputClassName(false)} />
                  </FormField>
                </div>
                <ModalFooter
                  onCancel={() => setUpdatingJc(null)}
                  submitLabel="Save Job Card"
                  isSubmitting={editForm.formState.isSubmitting}
                />
              </form>
            )}
          </div>
        )}
      </Modal>

      <OrderJourneyModal
        orderId={viewingOrderId}
        onClose={() => setViewingOrderId(null)}
        focusLabel="Job Cards"
      />
    </div>
  );
};
