import React, { useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowRight,
  Building2,
  GitBranch,
  Package,
  Pencil,
  Plus,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import { useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';
import { DataTable } from '../components/ui/DataTable';
import {
  FormErrorBanner,
  FormField,
  ModalFooter,
  inputClassName,
} from '../components/ui/FormField';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { canEditModule } from '../services/permissions';
import { erpService, useErpStore } from '../store/useErpStore';
import {
  BomMaster,
  CustomerMaster,
  ItemMaster,
  ItemType,
  TransporterMaster,
  VendorMaster,
} from '../types/erp';

type MasterTab = 'bom' | 'items' | 'customers' | 'suppliers' | 'transporters';

const bomSchema = z.object({
  sfgItemId: z.string().min(1, 'Select Semi Finish (SFG) item'),
  fgItemId: z.string().min(1, 'Select Finish Good (FG) item'),
  version: z.string().min(1, 'Version is required'),
  effectiveDate: z.string().min(1, 'Effective date is required'),
  status: z.enum(['Active', 'Draft', 'Obsolete']),
  remarks: z.string().default(''),
  lines: z
    .array(
      z.object({
        rmItemId: z.string().min(1, 'Select Raw Material'),
        qtyPerUnit: z.coerce.number().positive('Qty must be > 0'),
        scrapPercent: z.coerce.number().min(0, 'Scrap cannot be negative').default(0),
      })
    )
    .min(1, 'Add at least one Raw Material line'),
});

const itemSchema = z.object({
  code: z.string().min(2, 'Item code is required'),
  name: z.string().min(2, 'Item name is required'),
  type: z.enum(['RM', 'SFG', 'FG']),
  sku: z.string().min(2, 'SKU is required'),
  category: z.string().min(2, 'Category is required'),
  uom: z.string().min(1, 'UOM is required'),
  standardCost: z.coerce.number().min(0, 'Cost cannot be negative'),
  reorderLevel: z.coerce.number().min(0, 'Reorder level cannot be negative'),
  warehouse: z.string().min(2, 'Warehouse is required'),
  openingStock: z.coerce.number().min(0).optional(),
  hsnCode: z.string().default(''),
  specs: z.string().default(''),
  active: z.boolean().default(true),
});

const customerSchema = z.object({
  name: z.string().min(2, 'Customer name is required'),
  contactPerson: z.string().default(''),
  phone: z.string().default(''),
  email: z.string().default(''),
  gstin: z.string().default(''),
  address: z.string().default(''),
  status: z.enum(['Active', 'Inactive']),
});

const supplierSchema = z.object({
  name: z.string().min(2, 'Supplier name is required'),
  contactPerson: z.string().min(2, 'Contact person is required'),
  phone: z.string().min(6, 'Phone is required'),
  email: z.string().default(''),
  address: z.string().default(''),
  gstin: z.string().default(''),
  specialization: z.string().min(2, 'Specialization is required'),
  leadTimeDays: z.coerce.number().min(1, 'Lead time >= 1 day'),
  ratePerUnit: z.coerce.number().min(0, 'Rate cannot be negative'),
  rating: z.coerce.number().min(1).max(5).default(4.5),
  status: z.enum(['Active', 'Inactive']),
});

const transporterSchema = z.object({
  name: z.string().min(2, 'Transporter name is required'),
  contactPerson: z.string().default(''),
  phone: z.string().min(6, 'Phone number is required'),
  vehicleTypes: z.string().default(''),
  gstin: z.string().default(''),
  status: z.enum(['Active', 'Inactive']),
});

type BomValues = z.infer<typeof bomSchema>;
type ItemValues = z.infer<typeof itemSchema>;
type CustomerValues = z.infer<typeof customerSchema>;
type SupplierValues = z.infer<typeof supplierSchema>;
type TransporterValues = z.infer<typeof transporterSchema>;

export const MasterPage: React.FC = () => {
  const data = useErpStore((s) => s.data);
  const user = useErpStore((s) => s.getCurrentUser());
  const execute = useErpStore((s) => s.execute);
  const canEdit = canEditModule(user.role, 'master');

  const [activeTab, setActiveTab] = useState<MasterTab>('bom');
  const [itemTypeFilter, setItemTypeFilter] = useState<string>('ALL');

  const [bomModalOpen, setBomModalOpen] = useState(false);
  const [editingBom, setEditingBom] = useState<BomMaster | null>(null);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ItemMaster | null>(null);

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerMaster | null>(null);

  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<VendorMaster | null>(null);

  const [transporterModalOpen, setTransporterModalOpen] = useState(false);
  const [editingTransporter, setEditingTransporter] = useState<TransporterMaster | null>(null);

  const rmItems = useMemo(() => data.items.filter((i) => i.type === 'RM' && i.active), [data.items]);
  const sfgItems = useMemo(() => data.items.filter((i) => i.type === 'SFG' && i.active), [data.items]);
  const fgItems = useMemo(() => data.items.filter((i) => i.type === 'FG' && i.active), [data.items]);
  const customers = data.customers ?? [];
  const transporters = data.transporters ?? [];

  // Forms
  const bomForm = useForm<BomValues>({
    resolver: zodResolver(bomSchema),
    defaultValues: {
      sfgItemId: sfgItems[0]?.id ?? '',
      fgItemId: fgItems[0]?.id ?? '',
      version: 'Rev 1.0',
      effectiveDate: new Date().toISOString().slice(0, 10),
      status: 'Active',
      remarks: '',
      lines: [{ rmItemId: rmItems[0]?.id ?? '', qtyPerUnit: 1, scrapPercent: 0 }],
    },
  });
  const bomLinesField = useFieldArray({ control: bomForm.control, name: 'lines' });

  const itemForm = useForm<ItemValues>({ resolver: zodResolver(itemSchema) });
  const customerForm = useForm<CustomerValues>({ resolver: zodResolver(customerSchema) });
  const supplierForm = useForm<SupplierValues>({ resolver: zodResolver(supplierSchema) });
  const transporterForm = useForm<TransporterValues>({
    resolver: zodResolver(transporterSchema),
  });

  // Modal openers
  const openCreateBom = () => {
    setEditingBom(null);
    bomForm.reset({
      sfgItemId: sfgItems[0]?.id ?? '',
      fgItemId: fgItems[0]?.id ?? '',
      version: 'Rev 1.0',
      effectiveDate: new Date().toISOString().slice(0, 10),
      status: 'Active',
      remarks: '',
      lines: [{ rmItemId: rmItems[0]?.id ?? '', qtyPerUnit: 1, scrapPercent: 0 }],
    });
    setBomModalOpen(true);
  };

  const openEditBom = (bom: BomMaster) => {
    setEditingBom(bom);
    bomForm.reset({
      sfgItemId: bom.sfgItemId,
      fgItemId: bom.fgItemId,
      version: bom.version,
      effectiveDate: bom.effectiveDate,
      status: bom.status,
      remarks: bom.remarks,
      lines: bom.lines.map((l) => ({
        rmItemId: l.rmItemId,
        qtyPerUnit: l.qtyPerUnit,
        scrapPercent: l.scrapPercent,
      })),
    });
    setBomModalOpen(true);
  };

  const openCreateItem = (defaultType: ItemType = 'RM') => {
    setEditingItem(null);
    itemForm.reset({
      code: '',
      name: '',
      type: defaultType,
      sku: '',
      category: '',
      uom: defaultType === 'RM' ? 'KG' : 'NOS',
      standardCost: 0,
      reorderLevel: 50,
      warehouse: defaultType === 'RM' ? 'RM-Bay-A' : defaultType === 'SFG' ? 'SFG-Floor-1' : 'FG-Approved-WH',
      openingStock: defaultType === 'RM' ? 500 : 0,
      hsnCode: '',
      specs: '',
      active: true,
    });
    setItemModalOpen(true);
  };

  const openEditItem = (item: ItemMaster) => {
    setEditingItem(item);
    itemForm.reset({
      code: item.code,
      name: item.name,
      type: item.type,
      sku: item.sku,
      category: item.category,
      uom: item.uom,
      standardCost: item.standardCost,
      reorderLevel: item.reorderLevel,
      warehouse: item.warehouse,
      hsnCode: item.hsnCode,
      specs: item.specs,
      active: item.active,
    });
    setItemModalOpen(true);
  };

  const openCreateCustomer = () => {
    setEditingCustomer(null);
    customerForm.reset({
      name: '',
      contactPerson: '',
      phone: '',
      email: '',
      gstin: '',
      address: '',
      status: 'Active',
    });
    setCustomerModalOpen(true);
  };

  const openEditCustomer = (c: CustomerMaster) => {
    setEditingCustomer(c);
    customerForm.reset({
      name: c.name,
      contactPerson: c.contactPerson,
      phone: c.phone,
      email: c.email,
      gstin: c.gstin,
      address: c.address,
      status: c.status,
    });
    setCustomerModalOpen(true);
  };

  const openCreateSupplier = () => {
    setEditingSupplier(null);
    supplierForm.reset({
      name: '',
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      gstin: '',
      specialization: '',
      leadTimeDays: 5,
      ratePerUnit: 250,
      rating: 4.5,
      status: 'Active',
    });
    setSupplierModalOpen(true);
  };

  const openEditSupplier = (v: VendorMaster) => {
    setEditingSupplier(v);
    supplierForm.reset({
      name: v.name,
      contactPerson: v.contactPerson,
      phone: v.phone,
      email: v.email,
      address: v.address,
      gstin: v.gstin,
      specialization: v.specialization,
      leadTimeDays: v.leadTimeDays,
      ratePerUnit: v.ratePerUnit,
      rating: v.rating,
      status: v.status,
    });
    setSupplierModalOpen(true);
  };

  const openCreateTransporter = () => {
    setEditingTransporter(null);
    transporterForm.reset({
      name: '',
      contactPerson: '',
      phone: '',
      vehicleTypes: '',
      gstin: '',
      status: 'Active',
    });
    setTransporterModalOpen(true);
  };

  const openEditTransporter = (t: TransporterMaster) => {
    setEditingTransporter(t);
    transporterForm.reset({
      name: t.name,
      contactPerson: t.contactPerson,
      phone: t.phone,
      vehicleTypes: t.vehicleTypes,
      gstin: t.gstin,
      status: t.status,
    });
    setTransporterModalOpen(true);
  };

  // Submit handlers
  const onSubmitBom = (values: BomValues) => {
    const res = execute(
      (state) => erpService.upsertBom(state, { id: editingBom?.id, ...values }),
      editingBom ? 'BOM Updated' : 'BOM Created',
      'BOM conversion mapping saved to Master.'
    );
    if (res.ok) setBomModalOpen(false);
    else if (res.error) bomForm.setError('root', { message: res.error });
  };

  const onSubmitItem = (values: ItemValues) => {
    const res = execute(
      (state) => erpService.upsertItem(state, { id: editingItem?.id, ...values }),
      editingItem ? 'Item Updated' : 'Item Added',
      `${values.code} — ${values.name} saved to Item Master.`
    );
    if (res.ok) setItemModalOpen(false);
    else if (res.error) itemForm.setError('root', { message: res.error });
  };

  const onSubmitCustomer = (values: CustomerValues) => {
    const res = execute(
      (state) => erpService.upsertCustomer(state, { id: editingCustomer?.id, ...values }),
      editingCustomer ? 'Customer Updated' : 'Customer Added',
      `${values.name} saved to Customer Master.`
    );
    if (res.ok) setCustomerModalOpen(false);
    else if (res.error) customerForm.setError('root', { message: res.error });
  };

  const onSubmitSupplier = (values: SupplierValues) => {
    const res = execute(
      (state) => erpService.upsertVendor(state, { id: editingSupplier?.id, ...values }),
      editingSupplier ? 'Supplier Updated' : 'Supplier Added',
      `${values.name} saved to Supplier Master.`
    );
    if (res.ok) setSupplierModalOpen(false);
    else if (res.error) supplierForm.setError('root', { message: res.error });
  };

  const onSubmitTransporter = (values: TransporterValues) => {
    const res = execute(
      (state) =>
        erpService.upsertTransporter(state, { id: editingTransporter?.id, ...values }),
      editingTransporter ? 'Transporter Updated' : 'Transporter Added',
      `${values.name} saved to Transporter Master.`
    );
    if (res.ok) setTransporterModalOpen(false);
    else if (res.error) transporterForm.setError('root', { message: res.error });
  };

  // Columns
  const bomColumns = useMemo<ColumnDef<BomMaster, unknown>[]>(
    () => [
      {
        accessorKey: 'bomCode',
        header: 'BOM Code',
        cell: ({ row }) => (
          <div className="whitespace-nowrap">
            <span className="font-mono font-semibold text-accent-700 dark:text-accent-300">
              {row.original.bomCode}
            </span>
            <div className="text-[11px] text-slate-400">{row.original.version}</div>
          </div>
        ),
      },
      {
        id: 'rmLines',
        header: '1. Raw Material(s)',
        cell: ({ row }) => (
          <div className="min-w-[210px] space-y-1 text-xs">
            {row.original.lines.map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                  {l.rmCode} — {l.rmName}
                </span>
                <span className="shrink-0 rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-semibold">
                  {l.qtyPerUnit} {l.uom}
                </span>
              </div>
            ))}
          </div>
        ),
      },
      {
        id: 'sfgOutput',
        header: '2. Semi Finish (SFG)',
        cell: ({ row }) => (
          <div className="min-w-[180px] text-xs">
            <div className="font-mono font-semibold text-accent-700 dark:text-accent-300">
              {row.original.sfgCode}
            </div>
            <div className="text-slate-600 dark:text-slate-300">{row.original.sfgName}</div>
          </div>
        ),
      },
      {
        id: 'fgOutput',
        header: '3. Finish Good (FG)',
        cell: ({ row }) => (
          <div className="min-w-[190px] text-xs">
            <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
              {row.original.fgCode}
            </div>
            <div className="text-slate-600 dark:text-slate-300">{row.original.fgName}</div>
          </div>
        ),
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
          <span className="block max-w-[200px] truncate text-slate-500">
            {row.original.remarks || '-'}
          </span>
        ),
      },
    ],
    []
  );

  const filteredItems = useMemo(() => {
    if (itemTypeFilter === 'ALL') return data.items;
    return data.items.filter((i) => i.type === itemTypeFilter);
  }, [data.items, itemTypeFilter]);

  const itemColumns = useMemo<ColumnDef<ItemMaster, unknown>[]>(
    () => [
      {
        accessorKey: 'code',
        header: 'Code',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono font-semibold text-accent-700 dark:text-accent-300">
            {row.original.code}
          </span>
        ),
      },
      {
        accessorKey: 'name',
        header: 'Item Name',
        cell: ({ row }) => <span className="block min-w-[190px] font-medium">{row.original.name}</span>,
      },
      {
        accessorKey: 'type',
        header: 'Item Type',
        cell: ({ row }) => (
          <StatusBadge
            value={
              row.original.type === 'RM'
                ? 'Raw Material'
                : row.original.type === 'SFG'
                  ? 'Semi Finish'
                  : 'Finish Good'
            }
          />
        ),
      },
      {
        accessorKey: 'sku',
        header: 'SKU',
        cell: ({ row }) => <span className="whitespace-nowrap font-mono text-xs">{row.original.sku}</span>,
      },
      { accessorKey: 'category', header: 'Category' },
      { accessorKey: 'uom', header: 'UOM' },
      {
        accessorKey: 'standardCost',
        header: 'Rate (INR)',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">
            {row.original.standardCost.toLocaleString('en-IN')}
          </span>
        ),
      },
      { accessorKey: 'warehouse', header: 'Warehouse' },
      {
        accessorKey: 'active',
        header: 'Status',
        cell: ({ row }) => <StatusBadge value={row.original.active ? 'Active' : 'Inactive'} />,
      },
    ],
    []
  );

  const customerColumns = useMemo<ColumnDef<CustomerMaster, unknown>[]>(
    () => [
      {
        accessorKey: 'code',
        header: 'Code',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono font-semibold text-accent-700 dark:text-accent-300">
            {row.original.code}
          </span>
        ),
      },
      {
        accessorKey: 'name',
        header: 'Customer Name',
        cell: ({ row }) => <span className="block min-w-[175px] font-medium">{row.original.name}</span>,
      },
      { accessorKey: 'contactPerson', header: 'Contact Person' },
      {
        accessorKey: 'phone',
        header: 'Phone',
        cell: ({ row }) => <span className="whitespace-nowrap font-mono text-xs">{row.original.phone || '-'}</span>,
      },
      { accessorKey: 'email', header: 'Email' },
      {
        accessorKey: 'gstin',
        header: 'GSTIN',
        cell: ({ row }) => <span className="whitespace-nowrap font-mono text-xs">{row.original.gstin || '-'}</span>,
      },
      {
        accessorKey: 'address',
        header: 'Address',
        cell: ({ row }) => (
          <span className="block max-w-[210px] truncate">{row.original.address || '-'}</span>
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

  const supplierColumns = useMemo<ColumnDef<VendorMaster, unknown>[]>(
    () => [
      {
        accessorKey: 'code',
        header: 'Code',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono font-semibold text-accent-700 dark:text-accent-300">
            {row.original.code}
          </span>
        ),
      },
      {
        accessorKey: 'name',
        header: 'Supplier Name',
        cell: ({ row }) => <span className="block min-w-[185px] font-medium">{row.original.name}</span>,
      },
      { accessorKey: 'contactPerson', header: 'Contact Person' },
      {
        accessorKey: 'phone',
        header: 'Phone',
        cell: ({ row }) => <span className="whitespace-nowrap font-mono text-xs">{row.original.phone}</span>,
      },
      { accessorKey: 'specialization', header: 'Job Work Specialization' },
      {
        accessorKey: 'ratePerUnit',
        header: 'Rate / Unit',
        cell: ({ row }) => <span className="font-mono">INR {row.original.ratePerUnit}</span>,
      },
      {
        accessorKey: 'leadTimeDays',
        header: 'Lead Time',
        cell: ({ row }) => <span className="font-mono">{row.original.leadTimeDays} d</span>,
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge value={row.original.status} />,
      },
    ],
    []
  );

  const transporterColumns = useMemo<ColumnDef<TransporterMaster, unknown>[]>(
    () => [
      {
        accessorKey: 'code',
        header: 'Code',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono font-semibold text-accent-700 dark:text-accent-300">
            {row.original.code}
          </span>
        ),
      },
      {
        accessorKey: 'name',
        header: 'Transporter Name',
        cell: ({ row }) => <span className="block min-w-[180px] font-medium">{row.original.name}</span>,
      },
      { accessorKey: 'contactPerson', header: 'Contact Person' },
      {
        accessorKey: 'phone',
        header: 'Phone',
        cell: ({ row }) => <span className="whitespace-nowrap font-mono text-xs">{row.original.phone}</span>,
      },
      { accessorKey: 'vehicleTypes', header: 'Vehicle Types' },
      {
        accessorKey: 'gstin',
        header: 'GSTIN',
        cell: ({ row }) => <span className="whitespace-nowrap font-mono text-xs">{row.original.gstin || '-'}</span>,
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge value={row.original.status} />,
      },
    ],
    []
  );

  const primaryActionLabel =
    activeTab === 'bom'
      ? 'Add BOM (RM -> SFG -> FG)'
      : activeTab === 'items'
        ? 'Add Item Name'
        : activeTab === 'customers'
          ? 'Add Customer'
          : activeTab === 'suppliers'
            ? 'Add Supplier'
            : 'Add Transporter';

  const handlePrimaryAdd = () => {
    if (activeTab === 'bom') openCreateBom();
    else if (activeTab === 'items') openCreateItem('RM');
    else if (activeTab === 'customers') openCreateCustomer();
    else if (activeTab === 'suppliers') openCreateSupplier();
    else openCreateTransporter();
  };

  const watchItemType = itemForm.watch('type');
  const watchSfgId = bomForm.watch('sfgItemId');
  const selectedSfgItem = sfgItems.find((s) => s.id === watchSfgId);

  return (
    <div className="space-y-4">
      <PageHeader
        module="master"
        title="Manufacturing & Party Masters"
        description="Central Master setup for BOM conversions (RM -> SFG -> FG), Item Names, Customers, Suppliers, and Transporters. Downstream orders & dispatches pull directly from here."
        actions={
          <button
            type="button"
            disabled={!canEdit}
            onClick={handlePrimaryAdd}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-accent-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {primaryActionLabel}
          </button>
        }
      />

      {/* Master Category Tabs */}
      <div className="border-b border-surface-border pb-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-surface-border bg-surface-subtle p-1">
          {[
            { key: 'bom' as const, label: 'BOM Setup', count: data.boms.length, icon: <GitBranch className="h-3.5 w-3.5" /> },
            { key: 'items' as const, label: 'Item Names', count: data.items.length, icon: <Package className="h-3.5 w-3.5" /> },
            { key: 'customers' as const, label: 'Customers', count: customers.length, icon: <Users className="h-3.5 w-3.5" /> },
            { key: 'suppliers' as const, label: 'Suppliers', count: data.vendors.length, icon: <Building2 className="h-3.5 w-3.5" /> },
            { key: 'transporters' as const, label: 'Transporters', count: transporters.length, icon: <Truck className="h-3.5 w-3.5" /> },
          ].map((t) => {
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${active
                    ? 'bg-surface-panel text-accent-700 shadow-sm ring-1 ring-surface-border dark:text-accent-300'
                    : 'text-slate-500 hover:bg-surface-panel/60 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
              >
                {t.icon}
                <span>{t.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums ${active
                      ? 'bg-accent-100 text-accent-800 dark:bg-accent-900/60 dark:text-accent-200'
                      : 'bg-surface-panel text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content Tables */}
      {activeTab === 'bom' && (
        <DataTable
          data={data.boms}
          columns={bomColumns}
          searchPlaceholder="Search BOM code, RM, SFG, FG..."
          renderActions={(bom) => (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => openEditBom(bom)}
              className="inline-flex items-center gap-1 rounded-md border border-accent-200 bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700 transition hover:bg-accent-100 disabled:opacity-40 dark:border-accent-800 dark:bg-accent-900/50 dark:text-accent-300"
            >
              <Pencil className="h-3 w-3" />
              Edit
            </button>
          )}
        />
      )}

      {activeTab === 'items' && (
        <DataTable
          data={filteredItems}
          columns={itemColumns}
          searchPlaceholder="Search item code, name, SKU, category..."
          filters={[
            {
              label: 'Item Type',
              value: itemTypeFilter,
              onChange: setItemTypeFilter,
              options: [
                { label: 'All Types', value: 'ALL' },
                { label: 'Raw Material (RM)', value: 'RM' },
                { label: 'Semi Finish (SFG)', value: 'SFG' },
                { label: 'Finish Good (FG)', value: 'FG' },
              ],
            },
          ]}
          renderActions={(item) => (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => openEditItem(item)}
              className="inline-flex items-center gap-1 rounded-md border border-accent-200 bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700 transition hover:bg-accent-100 disabled:opacity-40 dark:border-accent-800 dark:bg-accent-900/50 dark:text-accent-300"
            >
              <Pencil className="h-3 w-3" />
              Edit
            </button>
          )}
        />
      )}

      {activeTab === 'customers' && (
        <DataTable
          data={customers}
          columns={customerColumns}
          searchPlaceholder="Search customer code, name, GSTIN, city..."
          renderActions={(c) => (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => openEditCustomer(c)}
              className="inline-flex items-center gap-1 rounded-md border border-accent-200 bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700 transition hover:bg-accent-100 disabled:opacity-40 dark:border-accent-800 dark:bg-accent-900/50 dark:text-accent-300"
            >
              <Pencil className="h-3 w-3" />
              Edit
            </button>
          )}
        />
      )}

      {activeTab === 'suppliers' && (
        <DataTable
          data={data.vendors}
          columns={supplierColumns}
          searchPlaceholder="Search supplier code, name, specialization..."
          renderActions={(v) => (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => openEditSupplier(v)}
              className="inline-flex items-center gap-1 rounded-md border border-accent-200 bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700 transition hover:bg-accent-100 disabled:opacity-40 dark:border-accent-800 dark:bg-accent-900/50 dark:text-accent-300"
            >
              <Pencil className="h-3 w-3" />
              Edit
            </button>
          )}
        />
      )}

      {activeTab === 'transporters' && (
        <DataTable
          data={transporters}
          columns={transporterColumns}
          searchPlaceholder="Search transporter code, name, vehicles..."
          renderActions={(t) => (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => openEditTransporter(t)}
              className="inline-flex items-center gap-1 rounded-md border border-accent-200 bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700 transition hover:bg-accent-100 disabled:opacity-40 dark:border-accent-800 dark:bg-accent-900/50 dark:text-accent-300"
            >
              <Pencil className="h-3 w-3" />
              Edit
            </button>
          )}
        />
      )}

      {/* BOM Modal: [Raw Material] -> [Semi Finish] -> [Finish Good] */}
      <Modal
        open={bomModalOpen}
        onClose={() => setBomModalOpen(false)}
        title={editingBom ? `Edit BOM ${editingBom.bomCode}` : 'Configure Conversion BOM'}
        subtitle="Set Step 1: [Raw Material(s) -> Semi Finish] and Step 2: [Semi Finish -> Finish Good]."
        size="xl"
      >
        <form onSubmit={bomForm.handleSubmit(onSubmitBom)} className="space-y-4">
          <FormErrorBanner message={bomForm.formState.errors.root?.message} />

          {/* Visual 2-Stage Conversion Banner */}
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-accent-200/80 bg-accent-50/70 px-4 py-2.5 text-xs font-semibold text-accent-800 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-200">
            <span className="rounded-md bg-surface-panel px-2.5 py-1 shadow-sm">
              1. Raw Material(s)
            </span>
            <ArrowRight className="h-4 w-4" />
            <span className="rounded-md bg-surface-panel px-2.5 py-1 shadow-sm">
              2. Semi Finish (SFG)
            </span>
            <ArrowRight className="h-4 w-4" />
            <span className="rounded-md bg-surface-panel px-2.5 py-1 shadow-sm text-emerald-700 dark:text-emerald-300">
              3. Finish Good (FG)
            </span>
          </div>

          {/* Step 1: RM -> SFG */}
          <div className="space-y-3 rounded-xl border border-surface-border bg-surface-subtle p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Stage 1: Raw Material &rarr; Semi Finish
              </p>
              <button
                type="button"
                onClick={() =>
                  bomLinesField.append({
                    rmItemId: rmItems[0]?.id ?? '',
                    qtyPerUnit: 1,
                    scrapPercent: 0,
                  })
                }
                className="inline-flex items-center gap-1 rounded-md bg-accent-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-accent-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add RM Line
              </button>
            </div>

            <div className="space-y-2">
              {bomLinesField.fields.map((field, idx) => (
                <div
                  key={field.id}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-surface-border bg-surface-panel p-2.5 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-6">
                    <FormField label="Raw Material (RM)" required>
                      <select
                        {...bomForm.register(`lines.${idx}.rmItemId`)}
                        className={inputClassName(false)}
                      >
                        <option value="">Select Raw Material...</option>
                        {rmItems.map((rm) => (
                          <option key={rm.id} value={rm.id}>
                            {rm.code} — {rm.name} ({rm.uom})
                          </option>
                        ))}
                      </select>
                    </FormField>
                  </div>
                  <div className="sm:col-span-3">
                    <FormField label="Qty / Unit" required>
                      <input
                        type="number"
                        step="any"
                        {...bomForm.register(`lines.${idx}.qtyPerUnit`)}
                        className={inputClassName(false)}
                      />
                    </FormField>
                  </div>
                  <div className="sm:col-span-2">
                    <FormField label="Scrap %">
                      <input
                        type="number"
                        step="any"
                        {...bomForm.register(`lines.${idx}.scrapPercent`)}
                        className={inputClassName(false)}
                      />
                    </FormField>
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={bomLinesField.fields.length <= 1}
                      onClick={() => bomLinesField.remove(idx)}
                      className="rounded-md p-2 text-rose-500 hover:bg-rose-50 disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <FormField
              label="Produces Semi Finish Item (SFG)"
              required
              error={bomForm.formState.errors.sfgItemId?.message}
            >
              <select
                {...bomForm.register('sfgItemId')}
                className={inputClassName(!!bomForm.formState.errors.sfgItemId)}
              >
                <option value="">Select Semi Finish (SFG)...</option>
                {sfgItems.map((sfg) => (
                  <option key={sfg.id} value={sfg.id}>
                    {sfg.code} — {sfg.name} ({sfg.sku})
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          {/* Step 2: SFG -> FG */}
          <div className="space-y-3 rounded-xl border border-surface-border bg-surface-subtle p-3.5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Stage 2: Semi Finish &rarr; Finish Good
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="From Semi Finish (Selected Above)">
                <input
                  readOnly
                  value={
                    selectedSfgItem
                      ? `${selectedSfgItem.code} — ${selectedSfgItem.name}`
                      : 'Select SFG in Stage 1'
                  }
                  className={`${inputClassName(false)} bg-surface-panel font-medium`}
                />
              </FormField>
              <FormField
                label="Converts To Finish Good (FG)"
                required
                error={bomForm.formState.errors.fgItemId?.message}
              >
                <select
                  {...bomForm.register('fgItemId')}
                  className={inputClassName(!!bomForm.formState.errors.fgItemId)}
                >
                  <option value="">Select Finish Good (FG)...</option>
                  {fgItems.map((fg) => (
                    <option key={fg.id} value={fg.id}>
                      {fg.code} — {fg.name} ({fg.sku})
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <FormField label="BOM Version" required error={bomForm.formState.errors.version?.message}>
              <input {...bomForm.register('version')} className={inputClassName(!!bomForm.formState.errors.version)} />
            </FormField>
            <FormField label="Effective Date" required error={bomForm.formState.errors.effectiveDate?.message}>
              <input type="date" {...bomForm.register('effectiveDate')} className={inputClassName(!!bomForm.formState.errors.effectiveDate)} />
            </FormField>
            <FormField label="Status" required>
              <select {...bomForm.register('status')} className={inputClassName(false)}>
                <option value="Active">Active</option>
                <option value="Draft">Draft</option>
                <option value="Obsolete">Obsolete</option>
              </select>
            </FormField>
            <FormField label="Remarks" className="sm:col-span-3">
              <input {...bomForm.register('remarks')} className={inputClassName(false)} />
            </FormField>
          </div>

          <ModalFooter
            onCancel={() => setBomModalOpen(false)}
            submitLabel={editingBom ? 'Update BOM' : 'Save BOM'}
            isSubmitting={bomForm.formState.isSubmitting}
          />
        </form>
      </Modal>

      {/* Item Master Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? `Edit Item — ${editingItem.code}` : 'Add Item to Master'}
        subtitle="Create Raw Material (RM), Semi Finish (SFG), or Finish Good (FG) names."
        size="lg"
      >
        <form onSubmit={itemForm.handleSubmit(onSubmitItem)} className="space-y-3.5">
          <FormErrorBanner message={itemForm.formState.errors.root?.message} />
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <FormField label="Item Type" required error={itemForm.formState.errors.type?.message}>
              <select {...itemForm.register('type')} className={inputClassName(!!itemForm.formState.errors.type)}>
                <option value="RM">Raw Material (RM)</option>
                <option value="SFG">Semi Finish (SFG)</option>
                <option value="FG">Finish Good (FG)</option>
              </select>
            </FormField>
            <FormField label="Item Code" required error={itemForm.formState.errors.code?.message}>
              <input {...itemForm.register('code')} placeholder="e.g. RM-SS304-BAR" className={inputClassName(!!itemForm.formState.errors.code)} />
            </FormField>
            <FormField label="Item Name" required error={itemForm.formState.errors.name?.message} className="sm:col-span-2">
              <input {...itemForm.register('name')} placeholder="Full descriptive item name" className={inputClassName(!!itemForm.formState.errors.name)} />
            </FormField>
            <FormField label="SKU" required error={itemForm.formState.errors.sku?.message}>
              <input {...itemForm.register('sku')} placeholder="e.g. SKU-RM-110" className={inputClassName(!!itemForm.formState.errors.sku)} />
            </FormField>
            <FormField label="Category" required error={itemForm.formState.errors.category?.message}>
              <input {...itemForm.register('category')} placeholder="e.g. Alloy Steel Bar" className={inputClassName(!!itemForm.formState.errors.category)} />
            </FormField>
            <FormField label="UOM" required error={itemForm.formState.errors.uom?.message}>
              <input {...itemForm.register('uom')} placeholder="KG / NOS / MTR" className={inputClassName(!!itemForm.formState.errors.uom)} />
            </FormField>
            <FormField label="Standard Cost / Rate (INR)" required error={itemForm.formState.errors.standardCost?.message}>
              <input type="number" step="any" {...itemForm.register('standardCost')} className={inputClassName(!!itemForm.formState.errors.standardCost)} />
            </FormField>
            <FormField label="Warehouse" required error={itemForm.formState.errors.warehouse?.message}>
              <input {...itemForm.register('warehouse')} className={inputClassName(!!itemForm.formState.errors.warehouse)} />
            </FormField>
            <FormField label="Reorder Level" required error={itemForm.formState.errors.reorderLevel?.message}>
              <input type="number" step="any" {...itemForm.register('reorderLevel')} className={inputClassName(!!itemForm.formState.errors.reorderLevel)} />
            </FormField>
            {!editingItem && watchItemType === 'RM' && (
              <FormField label="Opening RM Stock" hint="Initial available stock for immediate kitting">
                <input type="number" step="any" {...itemForm.register('openingStock')} className={inputClassName(false)} />
              </FormField>
            )}
            <FormField label="HSN Code">
              <input {...itemForm.register('hsnCode')} className={inputClassName(false)} />
            </FormField>
            <FormField label="Specifications" className="sm:col-span-2">
              <input {...itemForm.register('specs')} className={inputClassName(false)} />
            </FormField>
            <div className="flex items-center gap-2 sm:col-span-2">
              <input type="checkbox" id="item-active" {...itemForm.register('active')} />
              <label htmlFor="item-active" className="text-xs font-medium">
                Active in Master dropdowns
              </label>
            </div>
          </div>
          <ModalFooter
            onCancel={() => setItemModalOpen(false)}
            submitLabel={editingItem ? 'Update Item' : 'Save Item'}
            isSubmitting={itemForm.formState.isSubmitting}
          />
        </form>
      </Modal>

      {/* Customer Master Modal */}
      <Modal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        title={editingCustomer ? `Edit Customer — ${editingCustomer.code}` : 'Add Customer'}
        subtitle="Customers created here appear directly in Orders and Sales Dispatch dropdowns."
        size="md"
      >
        <form onSubmit={customerForm.handleSubmit(onSubmitCustomer)} className="space-y-3.5">
          <FormErrorBanner message={customerForm.formState.errors.root?.message} />
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <FormField label="Customer Name" required error={customerForm.formState.errors.name?.message} className="sm:col-span-2">
              <input {...customerForm.register('name')} placeholder="e.g. Bharat Forge Ltd." className={inputClassName(!!customerForm.formState.errors.name)} />
            </FormField>
            <FormField label="Contact Person">
              <input {...customerForm.register('contactPerson')} className={inputClassName(false)} />
            </FormField>
            <FormField label="Phone">
              <input {...customerForm.register('phone')} className={inputClassName(false)} />
            </FormField>
            <FormField label="Email">
              <input {...customerForm.register('email')} className={inputClassName(false)} />
            </FormField>
            <FormField label="GSTIN">
              <input {...customerForm.register('gstin')} className={inputClassName(false)} />
            </FormField>
            <FormField label="Address" className="sm:col-span-2">
              <input {...customerForm.register('address')} className={inputClassName(false)} />
            </FormField>
            <FormField label="Status" required>
              <select {...customerForm.register('status')} className={inputClassName(false)}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </FormField>
          </div>
          <ModalFooter
            onCancel={() => setCustomerModalOpen(false)}
            submitLabel={editingCustomer ? 'Update Customer' : 'Save Customer'}
            isSubmitting={customerForm.formState.isSubmitting}
          />
        </form>
      </Modal>

      {/* Supplier Master Modal */}
      <Modal
        open={supplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        title={editingSupplier ? `Edit Supplier — ${editingSupplier.code}` : 'Add Job Work Supplier'}
        subtitle="Suppliers created here populate Outside Job Work Dispatch."
        size="lg"
      >
        <form onSubmit={supplierForm.handleSubmit(onSubmitSupplier)} className="space-y-3.5">
          <FormErrorBanner message={supplierForm.formState.errors.root?.message} />
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <FormField label="Supplier Name" required error={supplierForm.formState.errors.name?.message} className="sm:col-span-2">
              <input {...supplierForm.register('name')} className={inputClassName(!!supplierForm.formState.errors.name)} />
            </FormField>
            <FormField label="Contact Person" required error={supplierForm.formState.errors.contactPerson?.message}>
              <input {...supplierForm.register('contactPerson')} className={inputClassName(!!supplierForm.formState.errors.contactPerson)} />
            </FormField>
            <FormField label="Phone" required error={supplierForm.formState.errors.phone?.message}>
              <input {...supplierForm.register('phone')} className={inputClassName(!!supplierForm.formState.errors.phone)} />
            </FormField>
            <FormField label="Specialization" required error={supplierForm.formState.errors.specialization?.message}>
              <input {...supplierForm.register('specialization')} placeholder="e.g. Hard Chrome Plating" className={inputClassName(!!supplierForm.formState.errors.specialization)} />
            </FormField>
            <FormField label="Processing Rate / Unit (INR)" required error={supplierForm.formState.errors.ratePerUnit?.message}>
              <input type="number" step="any" {...supplierForm.register('ratePerUnit')} className={inputClassName(!!supplierForm.formState.errors.ratePerUnit)} />
            </FormField>
            <FormField label="Lead Time (Days)" required error={supplierForm.formState.errors.leadTimeDays?.message}>
              <input type="number" {...supplierForm.register('leadTimeDays')} className={inputClassName(!!supplierForm.formState.errors.leadTimeDays)} />
            </FormField>
            <FormField label="Email">
              <input {...supplierForm.register('email')} className={inputClassName(false)} />
            </FormField>
            <FormField label="GSTIN">
              <input {...supplierForm.register('gstin')} className={inputClassName(false)} />
            </FormField>
            <FormField label="Status" required>
              <select {...supplierForm.register('status')} className={inputClassName(false)}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </FormField>
            <FormField label="Address" className="sm:col-span-2">
              <input {...supplierForm.register('address')} className={inputClassName(false)} />
            </FormField>
          </div>
          <ModalFooter
            onCancel={() => setSupplierModalOpen(false)}
            submitLabel={editingSupplier ? 'Update Supplier' : 'Save Supplier'}
            isSubmitting={supplierForm.formState.isSubmitting}
          />
        </form>
      </Modal>

      {/* Transporter Master Modal */}
      <Modal
        open={transporterModalOpen}
        onClose={() => setTransporterModalOpen(false)}
        title={
          editingTransporter
            ? `Edit Transporter — ${editingTransporter.code}`
            : 'Add Transporter'
        }
        subtitle="Transporters added here populate Job Work Dispatch transport dropdown."
        size="md"
      >
        <form onSubmit={transporterForm.handleSubmit(onSubmitTransporter)} className="space-y-3.5">
          <FormErrorBanner message={transporterForm.formState.errors.root?.message} />
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <FormField label="Transporter Name" required error={transporterForm.formState.errors.name?.message} className="sm:col-span-2">
              <input {...transporterForm.register('name')} placeholder="e.g. Shree Sai Logistics" className={inputClassName(!!transporterForm.formState.errors.name)} />
            </FormField>
            <FormField label="Contact Person">
              <input {...transporterForm.register('contactPerson')} className={inputClassName(false)} />
            </FormField>
            <FormField label="Phone" required error={transporterForm.formState.errors.phone?.message}>
              <input {...transporterForm.register('phone')} className={inputClassName(!!transporterForm.formState.errors.phone)} />
            </FormField>
            <FormField label="Vehicle Types">
              <input {...transporterForm.register('vehicleTypes')} placeholder="e.g. Eicher 14ft, Tempo" className={inputClassName(false)} />
            </FormField>
            <FormField label="GSTIN">
              <input {...transporterForm.register('gstin')} className={inputClassName(false)} />
            </FormField>
            <FormField label="Status" required className="sm:col-span-2">
              <select {...transporterForm.register('status')} className={inputClassName(false)}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </FormField>
          </div>
          <ModalFooter
            onCancel={() => setTransporterModalOpen(false)}
            submitLabel={editingTransporter ? 'Update Transporter' : 'Save Transporter'}
            isSubmitting={transporterForm.formState.isSubmitting}
          />
        </form>
      </Modal>
    </div>
  );
};
