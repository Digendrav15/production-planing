import React, { useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, Pencil, Plus } from 'lucide-react';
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
import { isOrderDelayed } from '../services/calculations';
import { canEditModule } from '../services/permissions';
import { erpService, useErpStore } from '../store/useErpStore';
import {
  ItemType,
  OrderPriority,
  OrderProductType,
  OrderStatus,
  ProductionOrder,
} from '../types/erp';

const PRODUCT_TYPES: OrderProductType[] = ['Semi Finish', 'Finish Good', 'Raw Material'];

const PRODUCT_TYPE_TO_ITEM_TYPE: Record<OrderProductType, ItemType> = {
  'Semi Finish': 'SFG',
  'Finish Good': 'FG',
  'Raw Material': 'RM',
};

const orderSchema = z.object({
  customer: z.string().min(2, 'Customer name is required'),
  poNo: z.string().min(2, 'PO number is required'),
  productType: z.enum(['Semi Finish', 'Finish Good', 'Raw Material']),
  fgItemId: z.string().min(1, 'Select a product'),
  bomId: z.string().default(''),
  orderQty: z.coerce.number().positive('Order qty must be > 0'),
  planningQty: z.coerce.number().positive('Planning qty must be > 0'),
  orderDate: z.string().min(1, 'Order date is required'),
  deliveryDate: z.string().min(1, 'Delivery date is required'),
  priority: z.enum(['Low', 'Medium', 'High', 'Urgent']),
  status: z.enum([
    'Draft',
    'Planned',
    'Kitting',
    'In Production',
    'Outside Job Work',
    'FG Received',
    'QC Pending',
    'Completed',
    'Delayed',
    'Cancelled',
  ]),
  remarks: z.string().max(500).default(''),
});

type OrderFormValues = z.infer<typeof orderSchema>;

const ORDER_STATUSES: OrderStatus[] = [
  'Draft',
  'Planned',
  'Kitting',
  'In Production',
  'Outside Job Work',
  'FG Received',
  'QC Pending',
  'Completed',
  'Delayed',
  'Cancelled',
];

const PRIORITIES: OrderPriority[] = ['Low', 'Medium', 'High', 'Urgent'];

export const OrdersPage: React.FC = () => {
  const data = useErpStore((s) => s.data);
  const user = useErpStore((s) => s.getCurrentUser());
  const execute = useErpStore((s) => s.execute);

  const canEditOrder = canEditModule(user.role, 'orders');

  const [activeTab, setActiveTab] = useState<'pending' | 'history'>('pending');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<ProductionOrder | null>(null);
  const [viewingOrderId, setViewingOrderId] = useState<string | null>(null);

  const activeItems = useMemo(() => data.items.filter((i) => i.active), [data.items]);
  const activeCustomers = useMemo(
    () => (data.customers ?? []).filter((c) => c.status === 'Active'),
    [data.customers]
  );

  const findDefaultBomForItem = (itemId: string, pType: OrderProductType) => {
    if (pType === 'Raw Material') {
      return 'RM_DIRECT';
    }
    const found = data.boms.find(
      (b) =>
        b.status === 'Active' &&
        (pType === 'Semi Finish' ? b.sfgItemId === itemId : b.fgItemId === itemId)
    );
    return found?.id ?? '';
  };

  const defaultSfgItem = activeItems.find((i) => i.type === 'SFG') ?? activeItems[0];

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<OrderFormValues>({
    resolver: zodResolver(orderSchema),
    defaultValues: {
      customer: activeCustomers[0]?.name ?? '',
      poNo: '',
      productType: 'Semi Finish',
      fgItemId: defaultSfgItem?.id ?? '',
      bomId: defaultSfgItem ? findDefaultBomForItem(defaultSfgItem.id, 'Semi Finish') : '',
      orderQty: 50,
      planningQty: 50,
      orderDate: new Date().toISOString().slice(0, 10),
      deliveryDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      priority: 'Medium',
      status: 'Planned',
      remarks: '',
    },
  });

  const selectedProductType = watch('productType');
  const selectedItemId = watch('fgItemId');

  const itemsForType = useMemo(() => {
    const targetItemType = PRODUCT_TYPE_TO_ITEM_TYPE[selectedProductType];
    return activeItems.filter((i) => i.type === targetItemType);
  }, [activeItems, selectedProductType]);

  const matchingBoms = useMemo(() => {
    if (selectedProductType === 'Raw Material') {
      return data.boms.filter(
        (b) => b.status === 'Active' && b.lines.some((l) => l.rmItemId === selectedItemId)
      );
    }
    return data.boms.filter(
      (b) =>
        b.status === 'Active' &&
        (selectedProductType === 'Semi Finish'
          ? b.sfgItemId === selectedItemId || b.fgItemId === selectedItemId
          : b.fgItemId === selectedItemId)
    );
  }, [data.boms, selectedItemId, selectedProductType]);

  const openCreateModal = () => {
    const defaultType: OrderProductType = 'Semi Finish';
    const firstItem =
      activeItems.find((i) => i.type === PRODUCT_TYPE_TO_ITEM_TYPE[defaultType]) ?? activeItems[0];
    const defaultBom = firstItem ? findDefaultBomForItem(firstItem.id, defaultType) : '';
    setEditingOrder(null);
    reset({
      customer: activeCustomers[0]?.name ?? '',
      poNo: '',
      productType: defaultType,
      fgItemId: firstItem?.id ?? '',
      bomId: defaultBom,
      orderQty: 50,
      planningQty: 50,
      orderDate: new Date().toISOString().slice(0, 10),
      deliveryDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      priority: 'Medium',
      status: 'Planned',
      remarks: '',
    });
    setFormModalOpen(true);
  };

  const openEditModal = (order: ProductionOrder) => {
    const orderType: OrderProductType = order.productType ?? 'Semi Finish';
    const orderBom = data.boms.find((b) => b.id === order.bomId);
    const resolvedItemId =
      orderType === 'Semi Finish' && orderBom
        ? orderBom.sfgItemId
        : order.fgItemId;
    setEditingOrder(order);
    reset({
      customer: order.customer,
      poNo: order.poNo,
      productType: orderType,
      fgItemId: resolvedItemId,
      bomId: order.bomId || 'RM_DIRECT',
      orderQty: order.orderQty,
      planningQty: order.planningQty,
      orderDate: order.orderDate,
      deliveryDate: order.deliveryDate,
      priority: order.priority,
      status: order.status,
      remarks: order.remarks,
    });
    setFormModalOpen(true);
  };

  const onSubmit = (values: OrderFormValues) => {
    if (!editingOrder && values.productType !== 'Raw Material' && !values.bomId) {
      setError('bomId', { message: 'Select an active BOM reference' });
      return;
    }

    const res = editingOrder
      ? execute(
          (state) =>
            erpService.updateOrder(state, editingOrder.id, {
              customer: values.customer,
              poNo: values.poNo,
              productType: values.productType,
              orderQty: values.orderQty,
              planningQty: values.planningQty,
              orderDate: values.orderDate,
              deliveryDate: values.deliveryDate,
              priority: values.priority,
              status: values.status,
              remarks: values.remarks,
            }),
          'Order Updated',
          `${editingOrder.orderNo} has been updated.`
        )
      : execute(
          (state) => erpService.createOrder(state, values),
          'Production Order Created',
          `New ${values.productType} order created for ${values.customer}.`
        );

    if (res.ok) {
      setFormModalOpen(false);
    } else if (res.error) {
      setError('root', { message: res.error });
    }
  };

  const pendingOrders = useMemo(
    () =>
      data.orders.filter(
        (o) => o.status !== 'Completed' && o.status !== 'Cancelled'
      ),
    [data.orders]
  );

  const historyOrders = useMemo(
    () =>
      data.orders.filter(
        (o) => o.status === 'Completed' || o.status === 'Cancelled'
      ),
    [data.orders]
  );

  const filteredOrders = useMemo(() => {
    const base = activeTab === 'pending' ? pendingOrders : historyOrders;
    return base.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (priorityFilter !== 'ALL' && o.priority !== priorityFilter) return false;
      return true;
    });
  }, [activeTab, pendingOrders, historyOrders, statusFilter, priorityFilter]);

  const todayStr = new Date().toISOString().slice(0, 10);

  const columns = useMemo<ColumnDef<ProductionOrder, unknown>[]>(
    () => [
      {
        accessorKey: 'orderNo',
        header: 'Order No',
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="font-mono font-semibold text-accent-700 dark:text-accent-300">
              {row.original.orderNo}
            </span>
            {isOrderDelayed(row.original, todayStr) && (
              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                Overdue
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'customer',
        header: 'Customer',
        cell: ({ row }) => (
          <span className="block min-w-[165px] font-medium text-slate-900 dark:text-slate-100">
            {row.original.customer}
          </span>
        ),
      },
      {
        accessorKey: 'poNo',
        header: 'PO No',
        cell: ({ row }) => <span className="whitespace-nowrap font-mono">{row.original.poNo}</span>,
      },
      {
        accessorKey: 'productType',
        header: 'Product Type',
        cell: ({ row }) => (
          <StatusBadge value={row.original.productType ?? 'Semi Finish'} />
        ),
      },
      {
        accessorKey: 'product',
        header: 'Product',
        cell: ({ row }) => (
          <span className="block min-w-[190px]">{row.original.product}</span>
        ),
      },
      {
        accessorKey: 'sku',
        header: 'SKU',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs">{row.original.sku}</span>
        ),
      },
      {
        accessorKey: 'bomRef',
        header: 'BOM Ref',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs">{row.original.bomRef}</span>
        ),
      },
      {
        accessorKey: 'orderQty',
        header: 'Order Qty',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono tabular-nums">{row.original.orderQty}</span>
        ),
      },
      {
        accessorKey: 'planningQty',
        header: 'Planning Qty',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono font-semibold tabular-nums">
            {row.original.planningQty}
          </span>
        ),
      },
      {
        accessorKey: 'orderDate',
        header: 'Order Date',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs">{row.original.orderDate}</span>
        ),
      },
      {
        accessorKey: 'deliveryDate',
        header: 'Delivery Date',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs">{row.original.deliveryDate}</span>
        ),
      },
      {
        accessorKey: 'priority',
        header: 'Priority',
        cell: ({ row }) => <StatusBadge value={row.original.priority} />,
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge value={row.original.status} />,
      },
      {
        accessorKey: 'remarks',
        header: 'Remarks',
        cell: ({ row }) => (
          <span className="block max-w-[220px] truncate text-slate-500 dark:text-slate-400">
            {row.original.remarks || '-'}
          </span>
        ),
      },
    ],
    [todayStr]
  );

  return (
    <div className="space-y-4">
      <PageHeader
        module="orders"
        title="Production Orders"
        description="Plan customer demand, assign BOM references, track delivery schedules, and initiate material kitting."
        actions={
          <button
            type="button"
            disabled={!canEditOrder}
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-accent-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            New Production Order
          </button>
        }
      />

      <StageTabs
        activeTab={activeTab}
        onChange={(tab) => {
          setActiveTab(tab);
          setStatusFilter('ALL');
        }}
        tabs={[
          { key: 'pending', label: 'Pending', count: pendingOrders.length, icon: 'pending' },
          { key: 'history', label: 'History', count: historyOrders.length, icon: 'history' },
        ]}
      />

      <DataTable
        data={filteredOrders}
        columns={columns}
        searchPlaceholder="Search order no, customer, PO, product, SKU..."
        filters={[
          {
            label: 'Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { label: 'All Statuses', value: 'ALL' },
              ...ORDER_STATUSES.map((s) => ({ label: s, value: s })),
            ],
          },
          {
            label: 'Priority',
            value: priorityFilter,
            onChange: setPriorityFilter,
            options: [
              { label: 'All Priorities', value: 'ALL' },
              ...PRIORITIES.map((p) => ({ label: p, value: p })),
            ],
          },
        ]}
        renderActions={(order) => (
          <>
            <button
              type="button"
              disabled={!canEditOrder}
              onClick={() => openEditModal(order)}
              className="inline-flex items-center gap-1 rounded-md border border-accent-200 bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700 transition hover:bg-accent-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-accent-800 dark:bg-accent-900/50 dark:text-accent-300"
              title="Update Order"
            >
              <Pencil className="h-3 w-3" />
              Update
            </button>
            <button
              type="button"
              onClick={() => setViewingOrderId(order.id)}
              className="inline-flex items-center gap-1 rounded-md border border-surface-border px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-surface-subtle dark:text-slate-300"
              title="View Customer & Stage History"
            >
              <Eye className="h-3 w-3" />
              View
            </button>
          </>
        )}
      />

      {/* Create / Edit Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingOrder ? `Edit Order ${editingOrder.orderNo}` : 'Create Production Order'}
        subtitle="Planning qty drives RM requirements (Planning Qty x BOM Qty per Unit)."
        size="lg"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <FormErrorBanner message={errors.root?.message} />
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <FormField label="Customer" required error={errors.customer?.message}>
              <select
                {...register('customer')}
                className={inputClassName(!!errors.customer)}
              >
                <option value="">Select Customer from Master...</option>
                {editingOrder &&
                  editingOrder.customer &&
                  !activeCustomers.some((c) => c.name === editingOrder.customer) && (
                    <option value={editingOrder.customer}>{editingOrder.customer}</option>
                  )}
                {activeCustomers.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Customer PO No" required error={errors.poNo?.message}>
              <input
                {...register('poNo')}
                placeholder="e.g. PO-BR-9012"
                className={inputClassName(!!errors.poNo)}
              />
            </FormField>

            <FormField
              label="Product Type"
              required
              error={errors.productType?.message}
              className="sm:col-span-2"
            >
              <select
                {...register('productType', {
                  onChange: (e) => {
                    const nextType = e.target.value as OrderProductType;
                    const nextItems = activeItems.filter(
                      (i) => i.type === PRODUCT_TYPE_TO_ITEM_TYPE[nextType]
                    );
                    const firstItem = nextItems[0];
                    setValue('fgItemId', firstItem?.id ?? '');
                    setValue(
                      'bomId',
                      firstItem ? findDefaultBomForItem(firstItem.id, nextType) : ''
                    );
                  },
                })}
                disabled={!!editingOrder}
                className={inputClassName(!!errors.productType)}
              >
                {PRODUCT_TYPES.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label={`Product (${selectedProductType})`}
              required
              error={errors.fgItemId?.message}
            >
              <select
                {...register('fgItemId', {
                  onChange: (e) => {
                    const nextItemId = e.target.value;
                    setValue('bomId', findDefaultBomForItem(nextItemId, selectedProductType));
                  },
                })}
                disabled={!!editingOrder}
                className={inputClassName(!!errors.fgItemId)}
              >
                <option value="">Select {selectedProductType}...</option>
                {itemsForType.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code} — {item.name} ({item.sku})
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="BOM Reference"
              required={selectedProductType !== 'Raw Material'}
              error={errors.bomId?.message}
            >
              <select
                {...register('bomId')}
                disabled={!!editingOrder}
                className={inputClassName(!!errors.bomId)}
              >
                {selectedProductType === 'Raw Material' ? (
                  <option value="RM_DIRECT">Direct Raw Material Requirement (1:1)</option>
                ) : (
                  <option value="">Select Active BOM...</option>
                )}
                {matchingBoms.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bomCode} ({b.version}) — SFG: {b.sfgCode}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Order Qty" required error={errors.orderQty?.message}>
              <input
                type="number"
                step="any"
                {...register('orderQty')}
                className={inputClassName(!!errors.orderQty)}
              />
            </FormField>

            <FormField label="Planning Qty" required error={errors.planningQty?.message}>
              <input
                type="number"
                step="any"
                {...register('planningQty')}
                className={inputClassName(!!errors.planningQty)}
              />
            </FormField>

            <FormField label="Order Date" required error={errors.orderDate?.message}>
              <input
                type="date"
                {...register('orderDate')}
                className={inputClassName(!!errors.orderDate)}
              />
            </FormField>

            <FormField label="Delivery Date" required error={errors.deliveryDate?.message}>
              <input
                type="date"
                {...register('deliveryDate')}
                className={inputClassName(!!errors.deliveryDate)}
              />
            </FormField>

            <FormField label="Priority" required error={errors.priority?.message}>
              <select {...register('priority')} className={inputClassName(!!errors.priority)}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Status" required error={errors.status?.message}>
              <select {...register('status')} className={inputClassName(!!errors.status)}>
                {ORDER_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="Remarks"
              error={errors.remarks?.message}
              className="sm:col-span-2"
            >
              <textarea
                rows={2}
                {...register('remarks')}
                placeholder="Planning instructions, customer specs, or target batch notes..."
                className={inputClassName(!!errors.remarks)}
              />
            </FormField>
          </div>
          <ModalFooter
            onCancel={() => setFormModalOpen(false)}
            submitLabel={editingOrder ? 'Update Order' : 'Create Order'}
            isSubmitting={isSubmitting}
          />
        </form>
      </Modal>

      <OrderJourneyModal
        orderId={viewingOrderId}
        onClose={() => setViewingOrderId(null)}
        focusLabel="Orders"
      />
    </div>
  );
};
