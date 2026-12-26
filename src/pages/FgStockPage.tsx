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
import { canEditModule } from '../services/permissions';
import { erpService, useErpStore } from '../store/useErpStore';
import { FgStockRecord, SalesDispatchRecord } from '../types/erp';

const reserveSchema = z.object({
  qty: z.coerce.number().positive('Reserve qty must be > 0'),
});

const dispatchSchema = z.object({
  qty: z.coerce.number().positive('Dispatch qty must be > 0'),
  useReserved: z.boolean().default(false),
  customer: z.string().min(2, 'Customer name is required'),
  invoiceNo: z.string().min(2, 'Invoice number is required'),
  vehicleNo: z.string().min(2, 'Vehicle / LR no is required'),
  dispatchDate: z.string().min(1, 'Dispatch date is required'),
  remarks: z.string().default(''),
});

type ReserveValues = z.infer<typeof reserveSchema>;
type DispatchValues = z.infer<typeof dispatchSchema>;

export const FgStockPage: React.FC = () => {
  const data = useErpStore((s) => s.data);
  const user = useErpStore((s) => s.getCurrentUser());
  const execute = useErpStore((s) => s.execute);
  const canEdit = canEditModule(user.role, 'fgStock');
  const activeCustomers = useMemo(
    () => (data.customers ?? []).filter((c) => c.status === 'Active'),
    [data.customers]
  );

  const [tab, setTab] = useState<'pending' | 'history'>('pending');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [updatingFg, setUpdatingFg] = useState<FgStockRecord | null>(null);
  const [updateMode, setUpdateMode] = useState<'dispatch' | 'reserve'>('dispatch');
  const [viewingOrderId, setViewingOrderId] = useState<string | null>(null);

  const reserveForm = useForm<ReserveValues>({ resolver: zodResolver(reserveSchema) });
  const dispatchForm = useForm<DispatchValues>({ resolver: zodResolver(dispatchSchema) });

  const openUpdateModal = (fg: FgStockRecord) => {
    const order = data.orders.find((o) => o.id === fg.orderId);
    setUpdatingFg(fg);
    setUpdateMode('dispatch');
    dispatchForm.reset({
      qty: fg.available > 0 ? fg.available : fg.reserved,
      useReserved: fg.available === 0 && fg.reserved > 0,
      customer: order?.customer ?? '',
      invoiceNo: `INV-VRY-26-${String(data.salesDispatches.length + 1042)}`,
      vehicleNo: 'MH-14-GL-1122',
      dispatchDate: new Date().toISOString().slice(0, 10),
      remarks: '',
    });
    reserveForm.reset({ qty: fg.available > 0 ? fg.available : 1 });
  };

  const onReserveSubmit = (values: ReserveValues) => {
    if (!updatingFg) return;
    const res = execute(
      (state) => erpService.reserveFgStock(state, updatingFg.id, values.qty),
      'FG Stock Reserved',
      `Reserved ${values.qty} units of ${updatingFg.code}.`
    );
    if (res.ok) {
      setUpdatingFg(null);
    } else if (res.error) {
      reserveForm.setError('root', { message: res.error });
    }
  };

  const onDispatchSubmit = (values: DispatchValues) => {
    if (!updatingFg) return;
    const res = execute(
      (state) =>
        erpService.dispatchFgSales(state, {
          fgStockId: updatingFg.id,
          ...values,
        }),
      'Sales Dispatch Recorded',
      `Dispatched ${values.qty} ${updatingFg.code} to ${values.customer}.`
    );
    if (res.ok) {
      setUpdatingFg(null);
    } else if (res.error) {
      dispatchForm.setError('root', { message: res.error });
    }
  };

  const pendingStock = useMemo(
    () => data.fgStock.filter((f) => f.available > 0 || f.reserved > 0),
    [data.fgStock]
  );

  const filteredStock = useMemo(() => {
    if (statusFilter === 'ALL') return pendingStock;
    return pendingStock.filter((f) => f.status === statusFilter);
  }, [pendingStock, statusFilter]);

  const stockColumns = useMemo<ColumnDef<FgStockRecord, unknown>[]>(
    () => [
      {
        accessorKey: 'code',
        header: 'FG Code',
        cell: ({ row }) => (
          <span className="font-mono font-semibold text-accent-700 dark:text-accent-300">
            {row.original.code}
          </span>
        ),
      },
      { accessorKey: 'name', header: 'Product Name' },
      {
        accessorKey: 'batch',
        header: 'Batch',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.batch}</span>,
      },
      {
        accessorKey: 'orderNo',
        header: 'Order',
        cell: ({ row }) => <span className="font-mono">{row.original.orderNo}</span>,
      },
      {
        accessorKey: 'labRef',
        header: 'Lab Ref',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.labRef}</span>,
      },
      {
        accessorKey: 'approved',
        header: 'Approved',
        cell: ({ row }) => <span className="font-mono tabular-nums">{row.original.approved}</span>,
      },
      {
        accessorKey: 'available',
        header: 'Available',
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
            {row.original.available}
          </span>
        ),
      },
      {
        accessorKey: 'reserved',
        header: 'Reserved',
        cell: ({ row }) => <span className="font-mono tabular-nums">{row.original.reserved}</span>,
      },
      {
        accessorKey: 'dispatched',
        header: 'Dispatched',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-slate-500">{row.original.dispatched}</span>
        ),
      },
      { accessorKey: 'location', header: 'Location' },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge value={row.original.status} />,
      },
    ],
    []
  );

  const dispatchColumns = useMemo<ColumnDef<SalesDispatchRecord, unknown>[]>(
    () => [
      {
        accessorKey: 'dispatchNo',
        header: 'Dispatch No',
        cell: ({ row }) => (
          <span className="font-mono font-semibold text-accent-700 dark:text-accent-300">
            {row.original.dispatchNo}
          </span>
        ),
      },
      {
        accessorKey: 'orderNo',
        header: 'Order',
        cell: ({ row }) => <span className="font-mono">{row.original.orderNo}</span>,
      },
      { accessorKey: 'customer', header: 'Customer' },
      {
        accessorKey: 'fgCode',
        header: 'Product',
        cell: ({ row }) => (
          <div>
            <div className="font-mono">{row.original.fgCode}</div>
            <div className="text-[11px] text-slate-500">{row.original.fgName}</div>
          </div>
        ),
      },
      {
        accessorKey: 'batch',
        header: 'Batch',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.batch}</span>,
      },
      {
        accessorKey: 'qty',
        header: 'Qty Dispatched',
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums">{row.original.qty}</span>
        ),
      },
      {
        accessorKey: 'invoiceNo',
        header: 'Invoice No',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.invoiceNo}</span>,
      },
      {
        accessorKey: 'vehicleNo',
        header: 'Vehicle No',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.vehicleNo}</span>,
      },
      {
        accessorKey: 'dispatchDate',
        header: 'Date',
        cell: ({ row }) => (
          <span className="font-mono text-[11px]">{row.original.dispatchDate}</span>
        ),
      },
      { accessorKey: 'dispatchedBy', header: 'Dispatched By' },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <PageHeader
        module="fgStock"
        title="Approved FG Stock & Sales Dispatch"
        description="Only Lab-approved Finished Goods enter this stock. Click Update to reserve or dispatch; click View for customer & full stage history."
      />

      <StageTabs
        activeTab={tab}
        onChange={(nextTab) => {
          setTab(nextTab);
          setStatusFilter('ALL');
        }}
        tabs={[
          { key: 'pending', label: 'Pending', count: pendingStock.length, icon: 'pending' },
          { key: 'history', label: 'History', count: data.salesDispatches.length, icon: 'history' },
        ]}
      />

      {tab === 'pending' ? (
        <DataTable
          data={filteredStock}
          columns={stockColumns}
          searchPlaceholder="Search FG code, product, batch, order, lab ref..."
          filters={[
            {
              label: 'Status',
              value: statusFilter,
              onChange: setStatusFilter,
              options: [
                { label: 'All Statuses', value: 'ALL' },
                { label: 'Available', value: 'Available' },
                { label: 'Partially Reserved', value: 'Partially Reserved' },
                { label: 'Reserved', value: 'Reserved' },
                { label: 'Dispatched', value: 'Dispatched' },
                { label: 'Low Stock', value: 'Low Stock' },
              ],
            },
          ]}
          renderActions={(fg) => (
            <>
              <button
                type="button"
                disabled={!canEdit || (fg.available <= 0 && fg.reserved <= 0)}
                onClick={() => openUpdateModal(fg)}
                className="inline-flex items-center gap-1 rounded border border-accent-200 bg-accent-50 px-2 py-1 text-[11px] font-medium text-accent-700 hover:bg-accent-100 disabled:opacity-40 dark:border-accent-800 dark:bg-accent-950/60 dark:text-accent-300"
              >
                <Pencil className="h-3 w-3" />
                Update
              </button>
              <button
                type="button"
                onClick={() => setViewingOrderId(fg.orderId)}
                className="inline-flex items-center gap-1 rounded border border-surface-border px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-surface-subtle dark:text-slate-300"
              >
                <Eye className="h-3 w-3" />
                View
              </button>
            </>
          )}
        />
      ) : (
        <DataTable
          data={data.salesDispatches}
          columns={dispatchColumns}
          searchPlaceholder="Search dispatch no, customer, invoice, order..."
          renderActions={(dsp) => (
            <>
              <button
                type="button"
                disabled
                title="Sales Dispatch is finalized"
                className="inline-flex items-center gap-1 rounded border border-surface-border px-2 py-1 text-[11px] font-medium text-slate-400 opacity-40"
              >
                <Pencil className="h-3 w-3" />
                Update
              </button>
              <button
                type="button"
                onClick={() => setViewingOrderId(dsp.orderId)}
                className="inline-flex items-center gap-1 rounded border border-surface-border px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-surface-subtle dark:text-slate-300"
              >
                <Eye className="h-3 w-3" />
                View
              </button>
            </>
          )}
        />
      )}

      {/* Unified FG Stock Update Modal */}
      <Modal
        open={!!updatingFg}
        onClose={() => setUpdatingFg(null)}
        title={updatingFg ? `Update FG Stock — ${updatingFg.code}` : ''}
        subtitle={
          updatingFg
            ? `Order ${updatingFg.orderNo} | Batch ${updatingFg.batch} | Avail: ${updatingFg.available} | Reserved: ${updatingFg.reserved}`
            : ''
        }
        size="md"
      >
        {updatingFg && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setUpdateMode('dispatch')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  updateMode === 'dispatch'
                    ? 'border-accent-600 bg-accent-600 text-white'
                    : 'border-surface-border bg-surface-subtle text-slate-700 dark:text-slate-200'
                }`}
              >
                Sales Dispatch
              </button>
              <button
                type="button"
                disabled={updatingFg.available <= 0}
                onClick={() => setUpdateMode('reserve')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                  updateMode === 'reserve'
                    ? 'border-accent-600 bg-accent-600 text-white'
                    : 'border-surface-border bg-surface-subtle text-slate-700 dark:text-slate-200'
                }`}
              >
                Reserve FG Stock
              </button>
            </div>

            {updateMode === 'reserve' ? (
              <form onSubmit={reserveForm.handleSubmit(onReserveSubmit)} className="space-y-4">
                <FormErrorBanner message={reserveForm.formState.errors.root?.message} />
                <FormField
                  label="Reserve Qty"
                  required
                  error={reserveForm.formState.errors.qty?.message}
                >
                  <input
                    type="number"
                    step="any"
                    {...reserveForm.register('qty')}
                    className={inputClassName(!!reserveForm.formState.errors.qty)}
                  />
                </FormField>
                <ModalFooter
                  onCancel={() => setUpdatingFg(null)}
                  submitLabel="Confirm Reserve"
                  isSubmitting={reserveForm.formState.isSubmitting}
                />
              </form>
            ) : (
              <form onSubmit={dispatchForm.handleSubmit(onDispatchSubmit)} className="space-y-4">
                <FormErrorBanner message={dispatchForm.formState.errors.root?.message} />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    label="Dispatch Qty"
                    required
                    error={dispatchForm.formState.errors.qty?.message}
                  >
                    <input
                      type="number"
                      step="any"
                      {...dispatchForm.register('qty')}
                      className={inputClassName(!!dispatchForm.formState.errors.qty)}
                    />
                  </FormField>
                  <FormField
                    label="Customer"
                    required
                    error={dispatchForm.formState.errors.customer?.message}
                  >
                    <select
                      {...dispatchForm.register('customer')}
                      className={inputClassName(!!dispatchForm.formState.errors.customer)}
                    >
                      <option value="">Select Customer from Master...</option>
                      {dispatchForm.watch('customer') &&
                        !activeCustomers.some(
                          (c) => c.name === dispatchForm.watch('customer')
                        ) && (
                          <option value={dispatchForm.watch('customer')}>
                            {dispatchForm.watch('customer')}
                          </option>
                        )}
                      {activeCustomers.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name} ({c.code})
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField
                    label="Invoice No"
                    required
                    error={dispatchForm.formState.errors.invoiceNo?.message}
                  >
                    <input
                      {...dispatchForm.register('invoiceNo')}
                      className={inputClassName(!!dispatchForm.formState.errors.invoiceNo)}
                    />
                  </FormField>
                  <FormField
                    label="Vehicle / LR No"
                    required
                    error={dispatchForm.formState.errors.vehicleNo?.message}
                  >
                    <input
                      {...dispatchForm.register('vehicleNo')}
                      className={inputClassName(!!dispatchForm.formState.errors.vehicleNo)}
                    />
                  </FormField>
                  <FormField
                    label="Dispatch Date"
                    required
                    error={dispatchForm.formState.errors.dispatchDate?.message}
                  >
                    <input
                      type="date"
                      {...dispatchForm.register('dispatchDate')}
                      className={inputClassName(!!dispatchForm.formState.errors.dispatchDate)}
                    />
                  </FormField>
                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                      <input type="checkbox" {...dispatchForm.register('useReserved')} />
                      Consume from Reserved stock
                    </label>
                  </div>
                  <FormField label="Remarks" className="sm:col-span-2">
                    <input {...dispatchForm.register('remarks')} className={inputClassName(false)} />
                  </FormField>
                </div>
                <ModalFooter
                  onCancel={() => setUpdatingFg(null)}
                  submitLabel="Confirm Sales Dispatch"
                  isSubmitting={dispatchForm.formState.isSubmitting}
                />
              </form>
            )}
          </div>
        )}
      </Modal>

      <OrderJourneyModal
        orderId={viewingOrderId}
        onClose={() => setViewingOrderId(null)}
        focusLabel="Approved FG Stock"
      />
    </div>
  );
};
