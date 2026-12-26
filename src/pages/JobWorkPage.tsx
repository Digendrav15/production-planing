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
import { readUploadFile } from '../services/fileUpload';
import { canEditModule } from '../services/permissions';
import { erpService, useErpStore } from '../store/useErpStore';
import { JobWorkRecord, SfgStockRecord } from '../types/erp';

interface ReadyDispatchRow {
  rowType: 'ready';
  id: string;
  jobWorkNo: string;
  orderId: string;
  orderNo: string;
  jobCardNo: string;
  vendorName: string;
  sfgCode: string;
  fgCode: string;
  dispatchQty: number;
  date: string;
  challan: string;
  batch: string;
  expectedReturn: string;
  vendorPending: number;
  processingCharges: number;
  loadingSlip?: string;
  loadingSlipData?: string;
  vehicleNumber?: string;
  transporterName?: string;
  driverName?: string;
  driverContact?: string;
  status: 'Ready for Dispatch';
  sfgStock: SfgStockRecord;
}

type JobWorkTableRow = (JobWorkRecord & { rowType: 'jw' }) | ReadyDispatchRow;

const dispatchJwSchema = z.object({
  vendorId: z.string().min(1, 'Select a Job Work vendor'),
  dispatchQty: z.coerce.number().positive('Dispatch qty must be > 0'),
  date: z.string().min(1, 'Dispatch date is required'),
  challan: z.string().min(2, 'Unique challan number is required'),
  expectedReturn: z.string().min(1, 'Expected return date is required'),
  processingCharges: z.coerce.number().min(0, 'Charges cannot be negative'),
  loadingSlip: z.string().min(1, 'Upload Loading Slip is required'),
  loadingSlipData: z.string().optional(),
  vehicleNumber: z.string().min(2, 'Vehicle number is required'),
  transporterName: z.string().min(2, 'Transporter name is required'),
  driverName: z.string().min(2, 'Driver name is required'),
  driverContact: z.string().min(6, 'Driver contact number is required'),
  remarks: z.string().default(''),
});

const quickReceiptSchema = z.object({
  expected: z.coerce.number().min(0),
  received: z.coerce.number().positive('Received qty must be > 0'),
  vendorScrap: z.coerce.number().min(0),
  vendorChallan: z.string().min(2, 'Vendor challan is required'),
  date: z.string().min(1, 'Receipt date is required'),
  location: z.string().min(2, 'QC Hold location is required'),
  remarks: z.string().default(''),
});

type DispatchJwValues = z.infer<typeof dispatchJwSchema>;
type QuickReceiptValues = z.infer<typeof quickReceiptSchema>;

export const JobWorkPage: React.FC = () => {
  const data = useErpStore((s) => s.data);
  const user = useErpStore((s) => s.getCurrentUser());
  const execute = useErpStore((s) => s.execute);
  const canEdit = canEditModule(user.role, 'jobWork');
  const canReceive = canEditModule(user.role, 'fgReceipt');

  const [activeTab, setActiveTab] = useState<'pending' | 'history'>('pending');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dispatchingSfg, setDispatchingSfg] = useState<SfgStockRecord | null>(null);
  const [receivingJw, setReceivingJw] = useState<JobWorkRecord | null>(null);
  const [viewingOrderId, setViewingOrderId] = useState<string | null>(null);

  const activeVendors = useMemo(
    () => data.vendors.filter((v) => v.status === 'Active'),
    [data.vendors]
  );
  const activeTransporters = useMemo(
    () => (data.transporters ?? []).filter((t) => t.status === 'Active'),
    [data.transporters]
  );

  const dispatchForm = useForm<DispatchJwValues>({
    resolver: zodResolver(dispatchJwSchema),
  });

  const receiptForm = useForm<QuickReceiptValues>({
    resolver: zodResolver(quickReceiptSchema),
  });

  const watchVendorId = dispatchForm.watch('vendorId');
  const watchDispatchQty = Number(dispatchForm.watch('dispatchQty') || 0);
  const selectedVendor = activeVendors.find((v) => v.id === watchVendorId);

  const tableRows = useMemo<JobWorkTableRow[]>(() => {
    const readyRows: ReadyDispatchRow[] = data.sfgStock
      .filter((s) => s.available > 0)
      .map((s) => {
        const order = data.orders.find((o) => o.id === s.orderId);
        const bom = order ? data.boms.find((b) => b.id === order.bomId) : undefined;
        const jc = data.jobCards.find(
          (j) => j.orderId === s.orderId && j.sfgItemId === s.sfgItemId
        );
        return {
          rowType: 'ready',
          id: `ready_sfg_${s.id}`,
          jobWorkNo: 'Pending Dispatch',
          orderId: s.orderId,
          orderNo: s.orderNo,
          jobCardNo: jc?.jobCardNo ?? '-',
          vendorName: 'Select Vendor',
          sfgCode: s.code,
          fgCode: bom?.fgCode ?? '-',
          dispatchQty: s.available,
          date: '-',
          challan: '-',
          batch: s.batch,
          expectedReturn: '-',
          vendorPending: 0,
          processingCharges: 0,
          status: 'Ready for Dispatch',
          sfgStock: s,
        };
      });

    const jwRows: JobWorkTableRow[] = data.jobWorks.map((jw) => ({
      ...jw,
      rowType: 'jw',
    }));

    return [...readyRows, ...jwRows];
  }, [data.sfgStock, data.orders, data.boms, data.jobCards, data.jobWorks]);

  const pendingRows = useMemo(
    () =>
      tableRows.filter(
        (r) =>
          r.rowType === 'ready' ||
          r.status === 'Dispatched' ||
          r.status === 'Partially Received'
      ),
    [tableRows]
  );

  const historyRows = useMemo(
    () =>
      tableRows.filter(
        (r) =>
          r.rowType === 'jw' &&
          (r.status === 'Completed' || r.status === 'Closed')
      ),
    [tableRows]
  );

  const filteredRows = useMemo(() => {
    const base = activeTab === 'pending' ? pendingRows : historyRows;
    if (statusFilter === 'ALL') return base;
    return base.filter((r) => r.status === statusFilter);
  }, [activeTab, pendingRows, historyRows, statusFilter]);

  const openDispatchModal = (sfg: SfgStockRecord) => {
    const firstVendor = activeVendors[0];
    const nextChallanNum = (data.docSequences['CH-2026'] ?? data.jobWorks.length) + 1;
    const lead = firstVendor?.leadTimeDays ?? 5;

    setDispatchingSfg(sfg);
    dispatchForm.reset({
      vendorId: firstVendor?.id ?? '',
      dispatchQty: sfg.available,
      date: new Date().toISOString().slice(0, 10),
      challan: `CH-2026-${String(nextChallanNum).padStart(4, '0')}`,
      expectedReturn: new Date(Date.now() + lead * 86400000).toISOString().slice(0, 10),
      processingCharges: Number((sfg.available * (firstVendor?.ratePerUnit ?? 0)).toFixed(2)),
      loadingSlip: '',
      loadingSlipData: undefined,
      vehicleNumber: '',
      transporterName: activeTransporters[0]?.name ?? '',
      driverName: '',
      driverContact: '',
      remarks: '',
    });
  };

  const onDispatchSubmit = (values: DispatchJwValues) => {
    if (!dispatchingSfg) return;
    const matchingJc = data.jobCards.find(
      (jc) => jc.orderId === dispatchingSfg.orderId && jc.sfgItemId === dispatchingSfg.sfgItemId
    );
    const res = execute(
      (state) =>
        erpService.createJobWorkDispatch(state, {
          sfgStockId: dispatchingSfg.id,
          jobCardId: matchingJc?.id ?? '',
          ...values,
        }),
      'Job Work Dispatched',
      `SFG dispatched on Challan ${values.challan}.`
    );
    if (res.ok) {
      setDispatchingSfg(null);
    } else if (res.error) {
      dispatchForm.setError('root', { message: res.error });
    }
  };

  const openReceiveModal = (jw: JobWorkRecord) => {
    setReceivingJw(jw);
    receiptForm.reset({
      expected: jw.vendorPending,
      received: jw.vendorPending,
      vendorScrap: 0,
      vendorChallan: '',
      date: new Date().toISOString().slice(0, 10),
      location: 'QC-Hold-Bay-1',
      remarks: '',
    });
  };

  const onReceiveSubmit = (values: QuickReceiptValues) => {
    if (!receivingJw) return;
    const res = execute(
      (state) =>
        erpService.createFgReceipt(state, {
          jobWorkId: receivingJw.id,
          ...values,
        }),
      'FG Received into QC Hold',
      `FG Receipt created for ${receivingJw.jobWorkNo}. Awaiting Lab Test approval.`
    );
    if (res.ok) {
      setReceivingJw(null);
    } else if (res.error) {
      receiptForm.setError('root', { message: res.error });
    }
  };

  const watchExpected = Number(receiptForm.watch('expected') || 0);
  const watchReceived = Number(receiptForm.watch('received') || 0);
  const variancePreview = calcReceiptVariance(watchExpected, watchReceived);

  const columns = useMemo<ColumnDef<JobWorkTableRow, unknown>[]>(
    () => [
      {
        accessorKey: 'jobWorkNo',
        header: 'Job Work No',
        cell: ({ row }) => (
          <span
            className={`font-mono font-semibold ${
              row.original.rowType === 'ready'
                ? 'text-slate-500 italic'
                : 'text-accent-700 dark:text-accent-300'
            }`}
          >
            {row.original.jobWorkNo}
          </span>
        ),
      },
      {
        accessorKey: 'orderNo',
        header: 'Order',
        cell: ({ row }) => <span className="font-mono font-medium">{row.original.orderNo}</span>,
      },
      {
        accessorKey: 'jobCardNo',
        header: 'Job Card',
        cell: ({ row }) => <span className="font-mono">{row.original.jobCardNo}</span>,
      },
      { accessorKey: 'vendorName', header: 'Vendor' },
      {
        id: 'codes',
        header: 'SFG -> FG Codes',
        cell: ({ row }) => (
          <div className="font-mono text-[11px]">
            <span>{row.original.sfgCode}</span>
            <span className="mx-1 text-slate-400">&rarr;</span>
            <span className="font-semibold">{row.original.fgCode}</span>
          </div>
        ),
      },
      {
        accessorKey: 'dispatchQty',
        header: 'Dispatch / Avail Qty',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">{row.original.dispatchQty}</span>
        ),
      },
      {
        accessorKey: 'date',
        header: 'Dispatch Date',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.date}</span>,
      },
      {
        accessorKey: 'challan',
        header: 'Challan',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.challan}</span>,
      },
      {
        accessorKey: 'batch',
        header: 'Batch',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.batch}</span>,
      },
      {
        accessorKey: 'expectedReturn',
        header: 'Expected Return',
        cell: ({ row }) => (
          <span className="font-mono text-[11px]">{row.original.expectedReturn}</span>
        ),
      },
      {
        accessorKey: 'vendorPending',
        header: 'Vendor Pending',
        cell: ({ row }) => (
          <span
            className={`font-mono font-semibold tabular-nums ${
              row.original.vendorPending > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {row.original.vendorPending}
          </span>
        ),
      },
      {
        accessorKey: 'processingCharges',
        header: 'Charges (INR)',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">
            {row.original.processingCharges.toLocaleString('en-IN')}
          </span>
        ),
      },
      {
        id: 'vehicleTransporter',
        header: 'Vehicle / Transporter',
        cell: ({ row }) => (
          <div>
            <div className="font-mono text-[11px]">{row.original.vehicleNumber || '-'}</div>
            <div className="text-[10px] text-slate-500">
              {row.original.transporterName || '-'}
            </div>
          </div>
        ),
      },
      {
        id: 'driverInfo',
        header: 'Driver / Contact',
        cell: ({ row }) => (
          <div>
            <div className="text-[11px]">{row.original.driverName || '-'}</div>
            <div className="font-mono text-[10px] text-slate-500">
              {row.original.driverContact || '-'}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'loadingSlip',
        header: 'Loading Slip',
        cell: ({ row }) =>
          row.original.loadingSlipData ? (
            <a
              href={row.original.loadingSlipData}
              download={row.original.loadingSlip || 'loading-slip'}
              className="font-mono text-[11px] text-accent-600 underline hover:text-accent-700"
            >
              {row.original.loadingSlip || 'View Slip'}
            </a>
          ) : (
            <span className="font-mono text-[11px] text-slate-500">
              {row.original.loadingSlip || '-'}
            </span>
          ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge value={row.original.status} />,
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <PageHeader
        module="jobWork"
        title="Outside Job Work Dispatch"
        description="Available SFG stock appears as 'Ready for Dispatch'. Click Update to dispatch to vendor or receive FG; click View for full history."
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
        searchPlaceholder="Search JW no, order, vendor, challan, batch..."
        filters={[
          {
            label: 'Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { label: 'All Statuses', value: 'ALL' },
              { label: 'Ready for Dispatch', value: 'Ready for Dispatch' },
              { label: 'Dispatched', value: 'Dispatched' },
              { label: 'Partially Received', value: 'Partially Received' },
              { label: 'Completed', value: 'Completed' },
              { label: 'Closed', value: 'Closed' },
            ],
          },
        ]}
        renderActions={(row) => {
          const canUpdateRow =
            row.rowType === 'ready' ? canEdit : canReceive && row.vendorPending > 0;
          return (
            <>
              <button
                type="button"
                disabled={!canUpdateRow}
                onClick={() =>
                  row.rowType === 'ready'
                    ? openDispatchModal(row.sfgStock)
                    : openReceiveModal(row)
                }
                className="inline-flex items-center gap-1 rounded border border-accent-200 bg-accent-50 px-2 py-1 text-[11px] font-medium text-accent-700 hover:bg-accent-100 disabled:opacity-40 dark:border-accent-800 dark:bg-accent-950/60 dark:text-accent-300"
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

      {/* Dispatch Modal */}
      <Modal
        open={!!dispatchingSfg}
        onClose={() => setDispatchingSfg(null)}
        title={dispatchingSfg ? `Dispatch SFG — ${dispatchingSfg.orderNo}` : ''}
        subtitle={
          dispatchingSfg
            ? `${dispatchingSfg.code} | Batch ${dispatchingSfg.batch} | Available: ${dispatchingSfg.available} units`
            : ''
        }
        size="lg"
      >
        {dispatchingSfg && (
          <form onSubmit={dispatchForm.handleSubmit(onDispatchSubmit)} className="space-y-4">
            <FormErrorBanner message={dispatchForm.formState.errors.root?.message} />

            <div className="grid grid-cols-2 gap-3 rounded-lg border border-surface-border bg-surface-subtle p-3 text-xs sm:grid-cols-3">
              <div>
                <p className="text-slate-400">SFG Batch</p>
                <p className="font-mono font-semibold">{dispatchingSfg.batch}</p>
              </div>
              <div>
                <p className="text-slate-400">Available SFG Stock</p>
                <p className="font-mono font-semibold text-emerald-600">
                  {dispatchingSfg.available} units
                </p>
              </div>
              <div>
                <p className="text-slate-400">Suggested Charge</p>
                <p className="font-mono">
                  INR{' '}
                  {(watchDispatchQty * (selectedVendor?.ratePerUnit ?? 0)).toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label="Outside Vendor"
                required
                error={dispatchForm.formState.errors.vendorId?.message}
              >
                <select
                  {...dispatchForm.register('vendorId', {
                    onChange: (e) => {
                      const v = activeVendors.find((x) => x.id === e.target.value);
                      if (v) {
                        dispatchForm.setValue(
                          'processingCharges',
                          Number((watchDispatchQty * v.ratePerUnit).toFixed(2))
                        );
                      }
                    },
                  })}
                  className={inputClassName(!!dispatchForm.formState.errors.vendorId)}
                >
                  {activeVendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} (INR {v.ratePerUnit}/unit)
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField
                label="Dispatch Qty"
                required
                error={dispatchForm.formState.errors.dispatchQty?.message}
              >
                <input
                  type="number"
                  step="any"
                  {...dispatchForm.register('dispatchQty', {
                    onChange: (e) => {
                      const q = Number(e.target.value || 0);
                      dispatchForm.setValue(
                        'processingCharges',
                        Number((q * (selectedVendor?.ratePerUnit ?? 0)).toFixed(2))
                      );
                    },
                  })}
                  className={inputClassName(!!dispatchForm.formState.errors.dispatchQty)}
                />
              </FormField>

              <FormField
                label="Outward Challan No"
                required
                error={dispatchForm.formState.errors.challan?.message}
              >
                <input
                  {...dispatchForm.register('challan')}
                  className={inputClassName(!!dispatchForm.formState.errors.challan)}
                />
              </FormField>

              <FormField
                label="Dispatch Date"
                required
                error={dispatchForm.formState.errors.date?.message}
              >
                <input
                  type="date"
                  {...dispatchForm.register('date')}
                  className={inputClassName(!!dispatchForm.formState.errors.date)}
                />
              </FormField>

              <FormField
                label="Expected Return Date"
                required
                error={dispatchForm.formState.errors.expectedReturn?.message}
              >
                <input
                  type="date"
                  {...dispatchForm.register('expectedReturn')}
                  className={inputClassName(!!dispatchForm.formState.errors.expectedReturn)}
                />
              </FormField>

              <FormField
                label="Processing Charges (INR)"
                required
                error={dispatchForm.formState.errors.processingCharges?.message}
              >
                <input
                  type="number"
                  step="any"
                  {...dispatchForm.register('processingCharges')}
                  className={inputClassName(!!dispatchForm.formState.errors.processingCharges)}
                />
              </FormField>

              <FormField
                label="Vehicle Number"
                required
                error={dispatchForm.formState.errors.vehicleNumber?.message}
              >
                <input
                  {...dispatchForm.register('vehicleNumber')}
                  placeholder="e.g. MH-14-HG-4512"
                  className={inputClassName(!!dispatchForm.formState.errors.vehicleNumber)}
                />
              </FormField>

              <FormField
                label="Transporter Name"
                required
                error={dispatchForm.formState.errors.transporterName?.message}
              >
                <select
                  {...dispatchForm.register('transporterName')}
                  className={inputClassName(!!dispatchForm.formState.errors.transporterName)}
                >
                  <option value="">Select Transporter from Master...</option>
                  {activeTransporters.map((t) => (
                    <option key={t.id} value={t.name}>
                      {t.name} ({t.code})
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField
                label="Driver Name"
                required
                error={dispatchForm.formState.errors.driverName?.message}
              >
                <input
                  {...dispatchForm.register('driverName')}
                  placeholder="e.g. Rajesh Yadav"
                  className={inputClassName(!!dispatchForm.formState.errors.driverName)}
                />
              </FormField>

              <FormField
                label="Driver Contact Number"
                required
                error={dispatchForm.formState.errors.driverContact?.message}
              >
                <input
                  {...dispatchForm.register('driverContact')}
                  placeholder="e.g. +91-98231-44510"
                  className={inputClassName(!!dispatchForm.formState.errors.driverContact)}
                />
              </FormField>

              <FormField
                label="Upload Loading Slip"
                required
                error={dispatchForm.formState.errors.loadingSlip?.message}
                hint={
                  dispatchForm.watch('loadingSlip')
                    ? `Selected: ${dispatchForm.watch('loadingSlip')}`
                    : 'Upload PDF or image loading slip'
                }
                className="sm:col-span-2"
              >
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const payload = await readUploadFile(file);
                    dispatchForm.setValue('loadingSlip', payload.fileName, {
                      shouldValidate: true,
                    });
                    dispatchForm.setValue('loadingSlipData', payload.dataUrl);
                  }}
                  className={inputClassName(!!dispatchForm.formState.errors.loadingSlip)}
                />
              </FormField>

              <FormField label="Remarks" className="sm:col-span-2">
                <input {...dispatchForm.register('remarks')} className={inputClassName(false)} />
              </FormField>
            </div>
            <ModalFooter
              onCancel={() => setDispatchingSfg(null)}
              submitLabel="Create Job Work & Challan"
              isSubmitting={dispatchForm.formState.isSubmitting}
            />
          </form>
        )}
      </Modal>

      {/* Quick Receive FG Modal */}
      <Modal
        open={!!receivingJw}
        onClose={() => setReceivingJw(null)}
        title={receivingJw ? `Receive FG — ${receivingJw.jobWorkNo}` : ''}
        subtitle={
          receivingJw
            ? `${receivingJw.vendorName} | ${receivingJw.fgCode} | Pending: ${receivingJw.vendorPending}`
            : ''
        }
        size="md"
      >
        {receivingJw && (
          <form onSubmit={receiptForm.handleSubmit(onReceiveSubmit)} className="space-y-4">
            <FormErrorBanner message={receiptForm.formState.errors.root?.message} />
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-surface-border bg-surface-subtle p-3 text-xs">
              <div>
                <p className="text-slate-400">Vendor Pending</p>
                <p className="font-mono font-semibold">{receivingJw.vendorPending}</p>
              </div>
              <div>
                <p className="text-slate-400">Calculated Short</p>
                <p className="font-mono font-semibold text-amber-600">{variancePreview.short}</p>
              </div>
              <div>
                <p className="text-slate-400">Calculated Excess</p>
                <p className="font-mono font-semibold text-sky-600">{variancePreview.excess}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="Expected Qty" required error={receiptForm.formState.errors.expected?.message}>
                <input type="number" step="any" {...receiptForm.register('expected')} className={inputClassName(!!receiptForm.formState.errors.expected)} />
              </FormField>
              <FormField label="Received Qty" required error={receiptForm.formState.errors.received?.message}>
                <input type="number" step="any" {...receiptForm.register('received')} className={inputClassName(!!receiptForm.formState.errors.received)} />
              </FormField>
              <FormField label="Vendor Scrap" required error={receiptForm.formState.errors.vendorScrap?.message}>
                <input type="number" step="any" {...receiptForm.register('vendorScrap')} className={inputClassName(!!receiptForm.formState.errors.vendorScrap)} />
              </FormField>
              <FormField label="Vendor Challan No" required error={receiptForm.formState.errors.vendorChallan?.message}>
                <input {...receiptForm.register('vendorChallan')} placeholder="e.g. VND-DC-109" className={inputClassName(!!receiptForm.formState.errors.vendorChallan)} />
              </FormField>
              <FormField label="Receipt Date" required error={receiptForm.formState.errors.date?.message}>
                <input type="date" {...receiptForm.register('date')} className={inputClassName(!!receiptForm.formState.errors.date)} />
              </FormField>
              <FormField label="QC Hold Location" required error={receiptForm.formState.errors.location?.message}>
                <input {...receiptForm.register('location')} className={inputClassName(!!receiptForm.formState.errors.location)} />
              </FormField>
              <FormField label="Remarks" className="sm:col-span-2">
                <input {...receiptForm.register('remarks')} className={inputClassName(false)} />
              </FormField>
            </div>
            <ModalFooter
              onCancel={() => setReceivingJw(null)}
              submitLabel="Receive into QC Hold"
              isSubmitting={receiptForm.formState.isSubmitting}
            />
          </form>
        )}
      </Modal>

      <OrderJourneyModal
        orderId={viewingOrderId}
        onClose={() => setViewingOrderId(null)}
        focusLabel="Outside Job Work"
      />
    </div>
  );
};
