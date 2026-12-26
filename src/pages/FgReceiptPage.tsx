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
import { Modal } from '../components/ui/Modal';
import { OrderJourneyModal } from '../components/ui/OrderJourneyModal';
import { PageHeader } from '../components/ui/PageHeader';
import { StageTabs } from '../components/ui/StageTabs';
import { StatusBadge } from '../components/ui/StatusBadge';
import { calcReceiptVariance } from '../services/calculations';
import { canEditModule } from '../services/permissions';
import { erpService, useErpStore } from '../store/useErpStore';
import { FgReceiptRecord, JobWorkRecord, LabParameter } from '../types/erp';

interface AwaitingReceiptRow {
  rowType: 'awaiting';
  id: string;
  receiptNo: string;
  jobWorkId: string;
  jobWorkNo: string;
  orderId: string;
  orderNo: string;
  vendorName: string;
  sfgCode: string;
  sfgName: string;
  fgItemId: string;
  fgCode: string;
  fgName: string;
  expected: number;
  received: number;
  accepted: number;
  rejected: number;
  short: number;
  excess: number;
  batch: string;
  vendorChallan: string;
  date: string;
  location: string;
  qcStatus: 'Awaiting Receipt';
  jobWork: JobWorkRecord;
}

type FgReceiptTableRow = (FgReceiptRecord & { rowType: 'receipt' }) | AwaitingReceiptRow;

const receiptSchema = z.object({
  fgItemId: z.string().min(1, 'Select the Finished Good received'),
  expected: z.coerce.number().min(0, 'Expected cannot be negative'),
  received: z.coerce.number().positive('Received qty must be > 0'),
  vendorScrap: z.coerce.number().min(0, 'Vendor scrap cannot be negative'),
  vendorChallan: z.string().min(2, 'Unique vendor challan is required'),
  date: z.string().min(1, 'Receipt date is required'),
  location: z.string().min(2, 'QC Hold location is required'),
  remarks: z.string().default(''),
});

type ReceiptValues = z.infer<typeof receiptSchema>;

export const FgReceiptPage: React.FC = () => {
  const data = useErpStore((s) => s.data);
  const user = useErpStore((s) => s.getCurrentUser());
  const execute = useErpStore((s) => s.execute);
  const canEdit = canEditModule(user.role, 'fgReceipt');
  const canLabTest = canEditModule(user.role, 'labTest');

  const [activeTab, setActiveTab] = useState<'pending' | 'history'>('pending');
  const [qcFilter, setQcFilter] = useState('ALL');
  const [receivingFromJw, setReceivingFromJw] = useState<JobWorkRecord | null>(null);
  const [viewingOrderId, setViewingOrderId] = useState<string | null>(null);
  const [labModalReceipt, setLabModalReceipt] = useState<FgReceiptRecord | null>(null);
  const [labSampleQty, setLabSampleQty] = useState(5);
  const [labTechnician, setLabTechnician] = useState(user.name);
  const [labRemarks, setLabRemarks] = useState('');

  const form = useForm<ReceiptValues>({
    resolver: zodResolver(receiptSchema),
  });

  const fgItems = useMemo(
    () => data.items.filter((i) => i.type === 'FG' && i.active),
    [data.items]
  );

  const watchExpected = Number(form.watch('expected') || 0);
  const watchReceived = Number(form.watch('received') || 0);
  const variance = calcReceiptVariance(watchExpected, watchReceived);

  const tableRows = useMemo<FgReceiptTableRow[]>(() => {
    const itemById = new Map(data.items.map((it) => [it.id, it]));
    const jwById = new Map(data.jobWorks.map((jw) => [jw.id, jw]));

    const awaitingRows: AwaitingReceiptRow[] = data.jobWorks
      .filter((jw) => jw.vendorPending > 0 && jw.status !== 'Closed')
      .map((jw) => {
        const sfgItem = itemById.get(jw.sfgItemId);
        return {
          rowType: 'awaiting',
          id: `await_jw_${jw.id}`,
          receiptNo: 'Awaiting Inward',
          jobWorkId: jw.id,
          jobWorkNo: jw.jobWorkNo,
          orderId: jw.orderId,
          orderNo: jw.orderNo,
          vendorName: jw.vendorName,
          sfgCode: sfgItem?.code ?? jw.sfgCode,
          sfgName: sfgItem?.name ?? jw.sfgCode,
          fgItemId: jw.fgItemId,
          fgCode: jw.fgCode,
          fgName: jw.fgName,
          expected: jw.vendorPending,
          received: 0,
          accepted: 0,
          rejected: 0,
          short: 0,
          excess: 0,
          batch: jw.batch,
          vendorChallan: '-',
          date: jw.expectedReturn,
          location: 'QC-Hold-Bay-1',
          qcStatus: 'Awaiting Receipt',
          jobWork: jw,
        };
      });

    const receiptRows: FgReceiptTableRow[] = data.fgReceipts.map((r) => {
      const linkedJw = jwById.get(r.jobWorkId);
      const sfgItem = linkedJw ? itemById.get(linkedJw.sfgItemId) : undefined;
      return {
        ...r,
        sfgCode: r.sfgCode ?? sfgItem?.code ?? linkedJw?.sfgCode ?? '-',
        sfgName: r.sfgName ?? sfgItem?.name ?? linkedJw?.sfgCode ?? '-',
        rowType: 'receipt',
      };
    });

    return [...awaitingRows, ...receiptRows];
  }, [data.jobWorks, data.fgReceipts, data.items]);

  const pendingRows = useMemo(
    () =>
      tableRows.filter(
        (r) =>
          r.rowType === 'awaiting' ||
          (r.qcStatus !== 'Passed' && r.qcStatus !== 'Rejected')
      ),
    [tableRows]
  );

  const historyRows = useMemo(
    () =>
      tableRows.filter(
        (r) =>
          r.rowType === 'receipt' &&
          (r.qcStatus === 'Passed' || r.qcStatus === 'Rejected')
      ),
    [tableRows]
  );

  const filteredRows = useMemo(() => {
    const base = activeTab === 'pending' ? pendingRows : historyRows;
    if (qcFilter === 'ALL') return base;
    return base.filter((r) => r.qcStatus === qcFilter);
  }, [activeTab, pendingRows, historyRows, qcFilter]);

  const openReceiveModal = (jw: JobWorkRecord) => {
    setReceivingFromJw(jw);
    form.reset({
      fgItemId: jw.fgItemId || fgItems[0]?.id || '',
      expected: jw.vendorPending,
      received: jw.vendorPending,
      vendorScrap: 0,
      vendorChallan: '',
      date: new Date().toISOString().slice(0, 10),
      location: 'QC-Hold-Bay-1',
      remarks: '',
    });
  };

  const onSubmit = (values: ReceiptValues) => {
    if (!receivingFromJw) return;
    const res = execute(
      (state) =>
        erpService.createFgReceipt(state, {
          jobWorkId: receivingFromJw.id,
          ...values,
        }),
      'FG Receipt Created (QC Hold)',
      'Received FG placed in QC Hold until Lab Test passes and is approved.'
    );
    if (res.ok) {
      setReceivingFromJw(null);
    } else if (res.error) {
      form.setError('root', { message: res.error });
    }
  };

  const openInitiateLabModal = (receipt: FgReceiptRecord) => {
    setLabModalReceipt(receipt);
    setLabSampleQty(Math.min(5, receipt.received));
    setLabTechnician(user.name);
    setLabRemarks(`Initiated from ${receipt.receiptNo}`);
  };

  const handleConfirmInitiateLabTest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!labModalReceipt) return;
    const defaultParams: LabParameter[] = [
      {
        id: 'p_1',
        name: 'Dimensional Tolerance',
        specification: '99.95 - 100.05 mm',
        min: 99.95,
        max: 100.05,
        actual: '',
        unit: 'mm',
        mandatory: true,
        result: 'Pending',
      },
      {
        id: 'p_2',
        name: 'Surface Coating / Hardness',
        specification: '50 - 65',
        min: 50,
        max: 65,
        actual: '',
        unit: 'um/HRC',
        mandatory: true,
        result: 'Pending',
      },
    ];
    const res = execute(
      (state) =>
        erpService.saveLabTest(state, {
          receiptId: labModalReceipt.id,
          sampleQty: labSampleQty,
          sampleDate: new Date().toISOString().slice(0, 10),
          testDate: new Date().toISOString().slice(0, 10),
          technician: labTechnician,
          parameters: defaultParams,
          attachment: '',
          remarks: labRemarks,
        }),
      'Lab Test Initiated',
      `Lab Test opened for ${labModalReceipt.receiptNo}. Go to Lab Test to enter readings.`
    );
    if (res.ok) setLabModalReceipt(null);
  };

  const receivingSfgName = useMemo(() => {
    if (!receivingFromJw) return '';
    const item = data.items.find((i) => i.id === receivingFromJw.sfgItemId);
    return item ? `${item.code} — ${item.name}` : receivingFromJw.sfgCode;
  }, [receivingFromJw, data.items]);

  const columns = useMemo<ColumnDef<FgReceiptTableRow, unknown>[]>(
    () => [
      {
        accessorKey: 'receiptNo',
        header: 'Receipt No',
        cell: ({ row }) => (
          <span
            className={`whitespace-nowrap font-mono font-semibold ${
              row.original.rowType === 'awaiting'
                ? 'italic text-slate-500'
                : 'text-accent-700 dark:text-accent-300'
            }`}
          >
            {row.original.receiptNo}
          </span>
        ),
      },
      {
        accessorKey: 'jobWorkNo',
        header: 'Job Work',
        cell: ({ row }) => (
          <div className="whitespace-nowrap">
            <div className="font-mono font-medium">{row.original.jobWorkNo}</div>
            <div className="font-mono text-[11px] text-slate-500">{row.original.orderNo}</div>
          </div>
        ),
      },
      {
        accessorKey: 'vendorName',
        header: 'Vendor',
        cell: ({ row }) => (
          <span className="block min-w-[160px]">{row.original.vendorName}</span>
        ),
      },
      {
        id: 'sfgToFg',
        header: 'SFG Sent -> FG Received',
        cell: ({ row }) => (
          <div className="min-w-[200px] text-xs">
            <div className="text-slate-500 dark:text-slate-400">
              SFG: <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{row.original.sfgCode}</span>
            </div>
            <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
              FG: <span className="font-mono text-accent-700 dark:text-accent-300">{row.original.fgCode}</span> &mdash; {row.original.fgName}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'expected',
        header: 'Expected',
        cell: ({ row }) => <span className="font-mono tabular-nums">{row.original.expected}</span>,
      },
      {
        accessorKey: 'received',
        header: 'Received',
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums">{row.original.received}</span>
        ),
      },
      {
        accessorKey: 'accepted',
        header: 'Accepted',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
            {row.original.accepted}
          </span>
        ),
      },
      {
        accessorKey: 'rejected',
        header: 'Rejected',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
            {row.original.rejected}
          </span>
        ),
      },
      {
        accessorKey: 'short',
        header: 'Short',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-amber-600">{row.original.short}</span>
        ),
      },
      {
        accessorKey: 'excess',
        header: 'Excess',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-sky-600">{row.original.excess}</span>
        ),
      },
      {
        accessorKey: 'batch',
        header: 'Batch',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs">{row.original.batch}</span>
        ),
      },
      {
        accessorKey: 'vendorChallan',
        header: 'Vendor Challan',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs">{row.original.vendorChallan}</span>
        ),
      },
      {
        accessorKey: 'date',
        header: 'Date',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs">{row.original.date}</span>
        ),
      },
      { accessorKey: 'location', header: 'Location' },
      {
        accessorKey: 'qcStatus',
        header: 'QC Status',
        cell: ({ row }) => <StatusBadge value={row.original.qcStatus} />,
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <PageHeader
        module="fgReceipt"
        title="FG Receipt (From Outside Vendors)"
        description="Pending Job Works appear as 'Awaiting Receipt'. Click Update to select Finished Good received against Semi Finish sent and move into QC Hold."
      />

      <StageTabs
        activeTab={activeTab}
        onChange={(tab) => {
          setActiveTab(tab);
          setQcFilter('ALL');
        }}
        tabs={[
          { key: 'pending', label: 'Pending', count: pendingRows.length, icon: 'pending' },
          { key: 'history', label: 'History', count: historyRows.length, icon: 'history' },
        ]}
      />

      <DataTable
        data={filteredRows}
        columns={columns}
        searchPlaceholder="Search receipt no, job work, order, vendor, SFG, FG, challan..."
        filters={[
          {
            label: 'QC Status',
            value: qcFilter,
            onChange: setQcFilter,
            options: [
              { label: 'All QC Statuses', value: 'ALL' },
              { label: 'Awaiting Receipt', value: 'Awaiting Receipt' },
              { label: 'QC Hold', value: 'QC Hold' },
              { label: 'Testing', value: 'Testing' },
              { label: 'Quality Hold', value: 'Quality Hold' },
              { label: 'Retest', value: 'Retest' },
              { label: 'Passed', value: 'Passed' },
              { label: 'Rejected', value: 'Rejected' },
            ],
          },
        ]}
        renderActions={(row) => {
          const hasLabTest =
            row.rowType === 'receipt' &&
            data.labTests.some((t) => t.receiptId === row.id);
          const canUpdateRow =
            row.rowType === 'awaiting'
              ? canEdit
              : !hasLabTest && row.qcStatus === 'QC Hold' && canLabTest;
          return (
            <>
              <button
                type="button"
                disabled={!canUpdateRow}
                onClick={() =>
                  row.rowType === 'awaiting'
                    ? openReceiveModal(row.jobWork)
                    : openInitiateLabModal(row)
                }
                className="inline-flex items-center gap-1 rounded-md border border-accent-200 bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700 transition hover:bg-accent-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-accent-800 dark:bg-accent-900/50 dark:text-accent-300"
              >
                <Pencil className="h-3 w-3" />
                Update
              </button>
              <button
                type="button"
                onClick={() => setViewingOrderId(row.orderId)}
                className="inline-flex items-center gap-1 rounded-md border border-surface-border px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-surface-subtle dark:text-slate-300"
              >
                <Eye className="h-3 w-3" />
                View
              </button>
            </>
          );
        }}
      />

      {/* Create Receipt Modal */}
      <Modal
        open={!!receivingFromJw}
        onClose={() => setReceivingFromJw(null)}
        title={receivingFromJw ? `Record FG Receipt — ${receivingFromJw.jobWorkNo}` : ''}
        subtitle={
          receivingFromJw
            ? `Order ${receivingFromJw.orderNo} | ${receivingFromJw.vendorName} | Pending: ${receivingFromJw.vendorPending}`
            : ''
        }
        size="lg"
      >
        {receivingFromJw && (
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormErrorBanner message={form.formState.errors.root?.message} />

            {/* Semi Finish -> Finished Good Conversion Card */}
            <div className="rounded-xl border border-surface-border bg-surface-subtle p-3.5">
              <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Semi Finish Sent &rarr; Finished Good Received
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label="Semi Finish Sent to Supplier (SFG)">
                  <input
                    readOnly
                    value={receivingSfgName}
                    className={`${inputClassName(false)} bg-surface-panel font-medium`}
                  />
                </FormField>
                <FormField
                  label="Finished Good Received (Against Above SFG)"
                  required
                  error={form.formState.errors.fgItemId?.message}
                >
                  <select
                    {...form.register('fgItemId')}
                    className={inputClassName(!!form.formState.errors.fgItemId)}
                  >
                    <option value="">Select Finished Good...</option>
                    {fgItems.map((fg) => (
                      <option key={fg.id} value={fg.id}>
                        {fg.code} — {fg.name} ({fg.sku})
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-lg border border-surface-border bg-surface-subtle p-3 text-xs sm:grid-cols-3">
              <div>
                <p className="text-slate-400">Calculated Short</p>
                <p className="font-mono font-semibold text-amber-600">{variance.short}</p>
              </div>
              <div>
                <p className="text-slate-400">Calculated Excess</p>
                <p className="font-mono font-semibold text-sky-600">{variance.excess}</p>
              </div>
              <div>
                <p className="text-slate-400">Initial QC Status</p>
                <StatusBadge value="QC Hold" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <FormField label="Expected Qty" required error={form.formState.errors.expected?.message}>
                <input type="number" step="any" {...form.register('expected')} className={inputClassName(!!form.formState.errors.expected)} />
              </FormField>
              <FormField label="Received Qty" required error={form.formState.errors.received?.message}>
                <input type="number" step="any" {...form.register('received')} className={inputClassName(!!form.formState.errors.received)} />
              </FormField>
              <FormField label="Vendor Scrap" required error={form.formState.errors.vendorScrap?.message}>
                <input type="number" step="any" {...form.register('vendorScrap')} className={inputClassName(!!form.formState.errors.vendorScrap)} />
              </FormField>
              <FormField label="Vendor Challan No" required error={form.formState.errors.vendorChallan?.message}>
                <input {...form.register('vendorChallan')} placeholder="e.g. DEC-9002" className={inputClassName(!!form.formState.errors.vendorChallan)} />
              </FormField>
              <FormField label="Receipt Date" required error={form.formState.errors.date?.message}>
                <input type="date" {...form.register('date')} className={inputClassName(!!form.formState.errors.date)} />
              </FormField>
              <FormField label="QC Hold Location" required error={form.formState.errors.location?.message}>
                <input {...form.register('location')} className={inputClassName(!!form.formState.errors.location)} />
              </FormField>
              <FormField label="Remarks" className="sm:col-span-2">
                <input {...form.register('remarks')} className={inputClassName(false)} />
              </FormField>
            </div>
            <ModalFooter
              onCancel={() => setReceivingFromJw(null)}
              submitLabel="Create FG Receipt"
              isSubmitting={form.formState.isSubmitting}
            />
          </form>
        )}
      </Modal>

      {/* Initiate Lab Test Modal */}
      <Modal
        open={!!labModalReceipt}
        onClose={() => setLabModalReceipt(null)}
        title={labModalReceipt ? `Initiate Lab Test — ${labModalReceipt.receiptNo}` : ''}
        subtitle={
          labModalReceipt
            ? `${labModalReceipt.fgCode} | Batch: ${labModalReceipt.batch} | Received: ${labModalReceipt.received}`
            : ''
        }
        size="md"
      >
        {labModalReceipt && (
          <form onSubmit={handleConfirmInitiateLabTest} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="Sample Qty" required>
                <input
                  type="number"
                  min={1}
                  max={labModalReceipt.received}
                  value={labSampleQty}
                  onChange={(e) => setLabSampleQty(Number(e.target.value))}
                  className={inputClassName(false)}
                />
              </FormField>
              <FormField label="Technician" required>
                <input
                  value={labTechnician}
                  onChange={(e) => setLabTechnician(e.target.value)}
                  className={inputClassName(false)}
                />
              </FormField>
              <FormField label="Remarks" className="sm:col-span-2">
                <input
                  value={labRemarks}
                  onChange={(e) => setLabRemarks(e.target.value)}
                  className={inputClassName(false)}
                />
              </FormField>
            </div>
            <ModalFooter
              onCancel={() => setLabModalReceipt(null)}
              submitLabel="Create Lab Test"
            />
          </form>
        )}
      </Modal>

      <OrderJourneyModal
        orderId={viewingOrderId}
        onClose={() => setViewingOrderId(null)}
        focusLabel="FG Receipt"
      />
    </div>
  );
};
