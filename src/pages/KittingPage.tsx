import React, { useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, Pencil } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { DataTable } from '../components/ui/DataTable';
import {
  FormErrorBanner,
  FormField,
  ModalFooter,
  inputClassName,
} from '../components/ui/FormField';
import { KpiCard } from '../components/ui/KpiCard';
import { Modal } from '../components/ui/Modal';
import { OrderJourneyModal } from '../components/ui/OrderJourneyModal';
import { PageHeader } from '../components/ui/PageHeader';
import { StageTabs } from '../components/ui/StageTabs';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  buildRmStockLookup,
  calcFreeStock,
  calcKittingShortage,
  calcOrderKitStatus,
  calcRemainingProducibleForOrder,
  roundQty,
} from '../services/calculations';
import { canEditModule } from '../services/permissions';
import { erpService, useErpStore } from '../store/useErpStore';
import { KittingRecord, ShiftType } from '../types/erp';

interface EnrichedKitRow extends KittingRecord {
  freeStock: number;
  warehouseStock: number;
  warehouseReserved: number;
  shortage: number;
  remainingProducible: number;
}

const qtyActionSchema = z.object({
  qty: z.coerce.number().positive('Quantity must be > 0'),
  batch: z.string().min(1, 'Batch is required'),
  warehouse: z.string().min(1, 'Warehouse is required'),
  issueDate: z.string().optional(),
});

const createJcFromKitSchema = z.object({
  plannedQty: z.coerce.number().positive('Planned qty must be > 0'),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
  machine: z.string().min(2, 'Machine is required'),
  shift: z.enum(['Morning', 'Afternoon', 'Night']),
  operator: z.string().min(2, 'Operator name is required'),
  remarks: z.string().default(''),
});

type QtyActionValues = z.infer<typeof qtyActionSchema>;
type CreateJcValues = z.infer<typeof createJcFromKitSchema>;

const SHIFTS: ShiftType[] = ['Morning', 'Afternoon', 'Night'];

export const KittingPage: React.FC = () => {
  const data = useErpStore((s) => s.data);
  const user = useErpStore((s) => s.getCurrentUser());
  const execute = useErpStore((s) => s.execute);
  const canEditKit = canEditModule(user.role, 'kitting');
  const canCreateJc = canEditModule(user.role, 'jobCards');

  const [activeTab, setActiveTab] = useState<'pending' | 'history'>('pending');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [orderFilter, setOrderFilter] = useState('ALL');

  const [updatingKit, setUpdatingKit] = useState<EnrichedKitRow | null>(null);
  const [updateMode, setUpdateMode] = useState<'issue' | 'reserve' | 'release' | 'jobcard'>('issue');
  const [viewingOrderId, setViewingOrderId] = useState<string | null>(null);

  const rmById = useMemo(() => buildRmStockLookup(data.rmStock), [data.rmStock]);

  const remainingByOrder = useMemo(() => {
    const map: Record<string, number> = {};
    for (const order of data.orders) {
      const bom = data.boms.find((b) => b.id === order.bomId);
      const cap = calcRemainingProducibleForOrder(
        order.id,
        data.kitting,
        bom,
        data.jobCards
      );
      map[order.id] = cap.remainingProducible;
    }
    return map;
  }, [data.orders, data.boms, data.kitting, data.jobCards]);

  const enrichedRows = useMemo<EnrichedKitRow[]>(() => {
    return data.kitting.map((k) => {
      const rm = rmById[k.rmItemId];
      const warehouseStock = rm?.stock ?? 0;
      const warehouseReserved = rm?.reserved ?? 0;
      const freeStock = calcFreeStock(warehouseStock, warehouseReserved);
      const shortage = calcKittingShortage(k.required, k.issued, k.reserved, freeStock);
      return {
        ...k,
        freeStock,
        warehouseStock,
        warehouseReserved,
        shortage,
        remainingProducible: remainingByOrder[k.orderId] ?? 0,
      };
    });
  }, [data.kitting, rmById, remainingByOrder]);

  const pendingRows = useMemo(
    () =>
      enrichedRows.filter(
        (r) => r.kitStatus === 'Pending' || r.kitStatus === 'Partial'
      ),
    [enrichedRows]
  );

  const historyRows = useMemo(
    () =>
      enrichedRows.filter(
        (r) => r.kitStatus === 'Full' || r.kitStatus === 'Closed'
      ),
    [enrichedRows]
  );

  const filteredRows = useMemo(() => {
    const base = activeTab === 'pending' ? pendingRows : historyRows;
    return base.filter((row) => {
      if (statusFilter !== 'ALL' && row.kitStatus !== statusFilter) return false;
      if (orderFilter !== 'ALL' && row.orderId !== orderFilter) return false;
      return true;
    });
  }, [activeTab, pendingRows, historyRows, statusFilter, orderFilter]);

  const qtyForm = useForm<QtyActionValues>({
    resolver: zodResolver(qtyActionSchema),
  });

  const jcForm = useForm<CreateJcValues>({
    resolver: zodResolver(createJcFromKitSchema),
  });

  const selectModeForKit = (
    mode: 'issue' | 'reserve' | 'release' | 'jobcard',
    kit: EnrichedKitRow
  ) => {
    setUpdateMode(mode);
    if (mode === 'jobcard') {
      jcForm.reset({
        plannedQty: kit.remainingProducible > 0 ? kit.remainingProducible : 1,
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10),
        machine: 'CNC-Turn-01',
        shift: 'Morning',
        operator: 'S. Jadhav',
        remarks: '',
      });
    } else {
      const remainingNeeded = roundQty(Math.max(0, kit.required - kit.issued));
      const defaultQty =
        mode === 'release'
          ? kit.reserved
          : mode === 'reserve'
            ? Math.min(Math.max(0, remainingNeeded - kit.reserved), kit.freeStock)
            : Math.min(remainingNeeded, roundQty(kit.reserved + kit.freeStock));

      qtyForm.reset({
        qty: defaultQty > 0 ? defaultQty : 1,
        batch: kit.batch || 'BATCH-01',
        warehouse: kit.warehouse || 'RM-Bay-A',
        issueDate: new Date().toISOString().slice(0, 10),
      });
    }
  };

  const openUpdateModal = (kit: EnrichedKitRow) => {
    setUpdatingKit(kit);
    const defaultMode: 'issue' | 'reserve' | 'release' | 'jobcard' =
      kit.issued < kit.required && canEditKit
        ? 'issue'
        : kit.remainingProducible > 0 && canCreateJc
          ? 'jobcard'
          : 'issue';
    selectModeForKit(defaultMode, kit);
  };

  const onSubmitQtyAction = (values: QtyActionValues) => {
    if (!updatingKit) return;
    const res =
      updateMode === 'reserve'
        ? execute(
            (state) =>
              erpService.reserveKittingMaterial(state, {
                kitId: updatingKit.id,
                qty: values.qty,
                batch: values.batch,
                warehouse: values.warehouse,
              }),
            'Material Reserved',
            `Reserved ${values.qty} ${updatingKit.uom} of ${updatingKit.materialCode} for ${updatingKit.kitNo}.`
          )
        : updateMode === 'release'
          ? execute(
              (state) => erpService.releaseKittingReservation(state, updatingKit.id, values.qty),
              'Reservation Released',
              `Released ${values.qty} ${updatingKit.uom} from ${updatingKit.kitNo}.`
            )
          : execute(
              (state) =>
                erpService.issueKittingMaterial(state, {
                  kitId: updatingKit.id,
                  qty: values.qty,
                  batch: values.batch,
                  warehouse: values.warehouse,
                  issueDate: values.issueDate || new Date().toISOString().slice(0, 10),
                }),
              'Material Issued',
              `Issued ${values.qty} ${updatingKit.uom} of ${updatingKit.materialCode} to ${updatingKit.orderNo}.`
            );

    if (res.ok) {
      setUpdatingKit(null);
    } else if (res.error) {
      qtyForm.setError('root', { message: res.error });
    }
  };

  const onSubmitCreateJc = (values: CreateJcValues) => {
    if (!updatingKit) return;
    const res = execute(
      (state) =>
        erpService.createJobCard(state, {
          orderId: updatingKit.orderId,
          ...values,
        }),
      'Job Card Created',
      `Job Card created for ${updatingKit.orderNo} (${values.plannedQty} units).`
    );
    if (res.ok) {
      setUpdatingKit(null);
    } else if (res.error) {
      jcForm.setError('root', { message: res.error });
    }
  };

  const summary = useMemo(() => {
    const shortageLines = enrichedRows.filter((r) => r.shortage > 0 && r.kitStatus !== 'Full').length;
    const partialOrPending = enrichedRows.filter(
      (r) => r.kitStatus === 'Pending' || r.kitStatus === 'Partial'
    ).length;
    const fullCount = enrichedRows.filter((r) => r.kitStatus === 'Full').length;
    return { shortageLines, partialOrPending, fullCount };
  }, [enrichedRows]);

  const jcOrderKitStatus = useMemo(() => {
    if (!updatingKit) return 'Pending';
    return calcOrderKitStatus(data.kitting.filter((k) => k.orderId === updatingKit.orderId));
  }, [updatingKit, data.kitting]);

  const columns = useMemo<ColumnDef<EnrichedKitRow, unknown>[]>(
    () => [
      {
        accessorKey: 'kitNo',
        header: 'Kit No',
        cell: ({ row }) => (
          <span className="font-mono font-semibold text-accent-700 dark:text-accent-300">
            {row.original.kitNo}
          </span>
        ),
      },
      {
        accessorKey: 'orderNo',
        header: 'Order',
        cell: ({ row }) => <span className="font-mono">{row.original.orderNo}</span>,
      },
      {
        accessorKey: 'materialName',
        header: 'Material',
        cell: ({ row }) => (
          <div>
            <div className="font-medium text-slate-900 dark:text-slate-100">
              {row.original.materialName}
            </div>
            <div className="font-mono text-[11px] text-slate-500">
              {row.original.materialCode} ({row.original.uom})
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'required',
        header: 'Required',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">
            {row.original.required} {row.original.uom}
          </span>
        ),
      },
      {
        accessorKey: 'freeStock',
        header: 'Available (Free)',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
            {row.original.freeStock}
          </span>
        ),
      },
      {
        accessorKey: 'reserved',
        header: 'Reserved',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">{row.original.reserved}</span>
        ),
      },
      {
        accessorKey: 'shortage',
        header: 'Shortage',
        cell: ({ row }) => (
          <span
            className={`font-mono font-semibold tabular-nums ${
              row.original.shortage > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-400'
            }`}
          >
            {row.original.shortage}
          </span>
        ),
      },
      {
        accessorKey: 'issued',
        header: 'Issued',
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums">
            {row.original.issued}
          </span>
        ),
      },
      {
        accessorKey: 'batch',
        header: 'Batch',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.batch}</span>,
      },
      { accessorKey: 'warehouse', header: 'Warehouse' },
      {
        accessorKey: 'kitStatus',
        header: 'Kit Status',
        cell: ({ row }) => <StatusBadge value={row.original.kitStatus} />,
      },
      {
        accessorKey: 'issueDate',
        header: 'Issue Date',
        cell: ({ row }) => (
          <span className="font-mono text-[11px]">{row.original.issueDate || '-'}</span>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <PageHeader
        module="kitting"
        title="Material Kitting"
        description="Orders flow here automatically upon creation. Click Update to issue/reserve RM or create a Job Card; click View for full history."
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiCard
          label="Full Kit Lines"
          value={summary.fullCount}
          sublabel="100% issued to floor"
          tone="success"
        />
        <KpiCard
          label="Pending / Partial Lines"
          value={summary.partialOrPending}
          sublabel="Partial kitting allowed (needs Admin JC approval)"
          tone="warning"
        />
        <KpiCard
          label="Lines With RM Shortage"
          value={summary.shortageLines}
          sublabel="Shortage = max(0, req - issued - res - free)"
          tone={summary.shortageLines > 0 ? 'danger' : 'default'}
        />
      </div>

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
        searchPlaceholder="Search kit no, order, material, batch..."
        filters={[
          {
            label: 'Kit Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { label: 'All Statuses', value: 'ALL' },
              { label: 'Pending', value: 'Pending' },
              { label: 'Partial', value: 'Partial' },
              { label: 'Full', value: 'Full' },
              { label: 'Closed', value: 'Closed' },
            ],
          },
          {
            label: 'Order',
            value: orderFilter,
            onChange: setOrderFilter,
            options: [
              { label: 'All Orders', value: 'ALL' },
              ...data.orders.map((o) => ({ label: o.orderNo, value: o.id })),
            ],
          },
        ]}
        renderActions={(kit) => {
          const canDoAnyUpdate =
            (canEditKit && (kit.issued < kit.required || kit.reserved > 0)) ||
            (canCreateJc && kit.remainingProducible > 0);
          return (
            <>
              <button
                type="button"
                disabled={!canDoAnyUpdate}
                onClick={() => openUpdateModal(kit)}
                className="inline-flex items-center gap-1 rounded border border-accent-200 bg-accent-50 px-2 py-1 text-[11px] font-medium text-accent-700 hover:bg-accent-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-accent-800 dark:bg-accent-950/60 dark:text-accent-300"
                title="Process Kitting / Forward to Job Card"
              >
                <Pencil className="h-3 w-3" />
                Update
              </button>
              <button
                type="button"
                onClick={() => setViewingOrderId(kit.orderId)}
                className="inline-flex items-center gap-1 rounded border border-surface-border px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-surface-subtle dark:text-slate-300"
                title="View Customer & Stage History"
              >
                <Eye className="h-3 w-3" />
                View
              </button>
            </>
          );
        }}
      />

      {/* Unified Kitting Update Modal */}
      <Modal
        open={!!updatingKit}
        onClose={() => setUpdatingKit(null)}
        title={updatingKit ? `Update Kitting — ${updatingKit.kitNo}` : ''}
        subtitle={
          updatingKit
            ? `${updatingKit.orderNo} | ${updatingKit.materialCode} — ${updatingKit.materialName}`
            : ''
        }
        size="lg"
      >
        {updatingKit && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-surface-border bg-surface-subtle p-3 text-xs sm:grid-cols-4">
              <div>
                <p className="text-slate-400">Required</p>
                <p className="font-mono font-semibold">
                  {updatingKit.required} {updatingKit.uom}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Issued</p>
                <p className="font-mono font-semibold">{updatingKit.issued}</p>
              </div>
              <div>
                <p className="text-slate-400">Kit Reserved</p>
                <p className="font-mono font-semibold">{updatingKit.reserved}</p>
              </div>
              <div>
                <p className="text-slate-400">Warehouse Free</p>
                <p className="font-mono font-semibold text-emerald-600">
                  {updatingKit.freeStock}
                </p>
              </div>
            </div>

            {/* Process Mode Switcher */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={!canEditKit || updatingKit.issued >= updatingKit.required}
                onClick={() => selectModeForKit('issue', updatingKit)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                  updateMode === 'issue'
                    ? 'border-accent-600 bg-accent-600 text-white'
                    : 'border-surface-border bg-surface-subtle text-slate-700 dark:text-slate-200'
                }`}
              >
                Issue RM
              </button>
              <button
                type="button"
                disabled={
                  !canEditKit ||
                  updatingKit.kitStatus === 'Full' ||
                  updatingKit.freeStock <= 0
                }
                onClick={() => selectModeForKit('reserve', updatingKit)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                  updateMode === 'reserve'
                    ? 'border-accent-600 bg-accent-600 text-white'
                    : 'border-surface-border bg-surface-subtle text-slate-700 dark:text-slate-200'
                }`}
              >
                Reserve RM
              </button>
              {updatingKit.reserved > 0 && (
                <button
                  type="button"
                  disabled={!canEditKit}
                  onClick={() => selectModeForKit('release', updatingKit)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                    updateMode === 'release'
                      ? 'border-accent-600 bg-accent-600 text-white'
                      : 'border-surface-border bg-surface-subtle text-slate-700 dark:text-slate-200'
                  }`}
                >
                  Release Reserve
                </button>
              )}
              {updatingKit.remainingProducible > 0 && (
                <button
                  type="button"
                  disabled={!canCreateJc}
                  onClick={() => selectModeForKit('jobcard', updatingKit)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                    updateMode === 'jobcard'
                      ? 'border-accent-600 bg-accent-600 text-white'
                      : 'border-surface-border bg-surface-subtle text-slate-700 dark:text-slate-200'
                  }`}
                >
                  Create Job Card ({updatingKit.remainingProducible} units)
                </button>
              )}
            </div>

            {updateMode === 'jobcard' ? (
              <form onSubmit={jcForm.handleSubmit(onSubmitCreateJc)} className="space-y-4">
                <FormErrorBanner message={jcForm.formState.errors.root?.message} />
                {jcOrderKitStatus !== 'Full' && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                    Kit status is <strong>{jcOrderKitStatus}</strong>. Created Job Card will require Admin approval before production.
                  </p>
                )}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    label="Planned SFG Qty"
                    required
                    error={jcForm.formState.errors.plannedQty?.message}
                  >
                    <input
                      type="number"
                      step="any"
                      {...jcForm.register('plannedQty')}
                      className={inputClassName(!!jcForm.formState.errors.plannedQty)}
                    />
                  </FormField>
                  <FormField
                    label="Machine"
                    required
                    error={jcForm.formState.errors.machine?.message}
                  >
                    <input
                      {...jcForm.register('machine')}
                      className={inputClassName(!!jcForm.formState.errors.machine)}
                    />
                  </FormField>
                  <FormField
                    label="Start Date"
                    required
                    error={jcForm.formState.errors.startDate?.message}
                  >
                    <input
                      type="date"
                      {...jcForm.register('startDate')}
                      className={inputClassName(!!jcForm.formState.errors.startDate)}
                    />
                  </FormField>
                  <FormField
                    label="End Date"
                    required
                    error={jcForm.formState.errors.endDate?.message}
                  >
                    <input
                      type="date"
                      {...jcForm.register('endDate')}
                      className={inputClassName(!!jcForm.formState.errors.endDate)}
                    />
                  </FormField>
                  <FormField label="Shift" required>
                    <select {...jcForm.register('shift')} className={inputClassName(false)}>
                      {SHIFTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField
                    label="Operator"
                    required
                    error={jcForm.formState.errors.operator?.message}
                  >
                    <input
                      {...jcForm.register('operator')}
                      className={inputClassName(!!jcForm.formState.errors.operator)}
                    />
                  </FormField>
                  <FormField label="Remarks" className="sm:col-span-2">
                    <input {...jcForm.register('remarks')} className={inputClassName(false)} />
                  </FormField>
                </div>
                <ModalFooter
                  onCancel={() => setUpdatingKit(null)}
                  submitLabel="Create Job Card"
                  isSubmitting={jcForm.formState.isSubmitting}
                />
              </form>
            ) : (
              <form onSubmit={qtyForm.handleSubmit(onSubmitQtyAction)} className="space-y-4">
                <FormErrorBanner message={qtyForm.formState.errors.root?.message} />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    label={`Quantity (${updatingKit.uom})`}
                    required
                    error={qtyForm.formState.errors.qty?.message}
                  >
                    <input
                      type="number"
                      step="any"
                      {...qtyForm.register('qty')}
                      className={inputClassName(!!qtyForm.formState.errors.qty)}
                    />
                  </FormField>
                  <FormField label="Batch" required error={qtyForm.formState.errors.batch?.message}>
                    <input
                      {...qtyForm.register('batch')}
                      className={inputClassName(!!qtyForm.formState.errors.batch)}
                    />
                  </FormField>
                  <FormField
                    label="Warehouse"
                    required
                    error={qtyForm.formState.errors.warehouse?.message}
                  >
                    <input
                      {...qtyForm.register('warehouse')}
                      className={inputClassName(!!qtyForm.formState.errors.warehouse)}
                    />
                  </FormField>
                  {updateMode === 'issue' && (
                    <FormField label="Issue Date">
                      <input
                        type="date"
                        {...qtyForm.register('issueDate')}
                        className={inputClassName(false)}
                      />
                    </FormField>
                  )}
                </div>
                <ModalFooter
                  onCancel={() => setUpdatingKit(null)}
                  submitLabel={
                    updateMode === 'reserve'
                      ? 'Confirm Reserve'
                      : updateMode === 'release'
                        ? 'Release Stock'
                        : 'Issue Material'
                  }
                  isSubmitting={qtyForm.formState.isSubmitting}
                />
              </form>
            )}
          </div>
        )}
      </Modal>

      <OrderJourneyModal
        orderId={viewingOrderId}
        onClose={() => setViewingOrderId(null)}
        focusLabel="Material Kitting"
      />
    </div>
  );
};
