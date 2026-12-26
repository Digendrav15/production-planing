import React, { useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, Pencil, Plus, Trash2 } from 'lucide-react';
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
import { OrderJourneyModal } from '../components/ui/OrderJourneyModal';
import { PageHeader } from '../components/ui/PageHeader';
import { StageTabs } from '../components/ui/StageTabs';
import { StatusBadge } from '../components/ui/StatusBadge';
import { calcSfgAccepted, roundQty } from '../services/calculations';
import { canEditModule } from '../services/permissions';
import { erpService, useErpStore } from '../store/useErpStore';
import {
  ActualSfgRecord,
  JobCard,
  SfgProductionRecord,
} from '../types/erp';

interface PendingActualSfgRow {
  rowType: 'pending_sfgp' | 'pending_jc';
  id: string;
  actualNo: string;
  sfgProductionId?: string;
  sfgEntryNo: string;
  jobCardId: string;
  jobCardNo: string;
  orderId: string;
  orderNo: string;
  sfgItemId: string;
  sfgCode: string;
  sfgName: string;
  plannedSfgQty: number;
  actualSfgQty: number;
  rejectedSfgQty: number;
  acceptedSfgQty: number;
  scrapQty: number;
  rmSummary: string;
  totalRmQty: number;
  totalRmCost: number;
  batch: string;
  date: string;
  operator: string;
  warehouse: string;
  status: 'Pending Actuals';
  sfgProd?: SfgProductionRecord;
  jobCard?: JobCard;
}

type HistoryActualSfgRow = ActualSfgRecord & {
  rowType: 'confirmed';
  rmSummary: string;
};

type ActualSfgTableRow = PendingActualSfgRow | HistoryActualSfgRow;

const actualSfgSchema = z
  .object({
    actualSfgQty: z.coerce.number().positive('Actual SFG qty must be > 0'),
    rejectedSfgQty: z.coerce.number().min(0, 'Rejected cannot be negative'),
    scrapQty: z.coerce.number().min(0, 'Scrap cannot be negative'),
    batch: z.string().min(2, 'Batch is required'),
    date: z.string().min(1, 'Date is required'),
    operator: z.string().min(2, 'Operator is required'),
    warehouse: z.string().min(2, 'Warehouse is required'),
    remarks: z.string().default(''),
    rmLines: z
      .array(
        z.object({
          rmItemId: z.string().min(1, 'Select Raw Material'),
          actualQtyUsed: z.coerce.number().min(0, 'Qty cannot be negative'),
        })
      )
      .min(1, 'At least one Raw Material line is required'),
  })
  .refine((v) => v.rejectedSfgQty <= v.actualSfgQty, {
    message: 'Rejected SFG qty cannot exceed Actual SFG produced',
    path: ['rejectedSfgQty'],
  });

type ActualSfgFormValues = z.infer<typeof actualSfgSchema>;

function formatRmSummary(lines: Array<{ rmCode: string; uom: string; qty?: number; actualQtyUsed?: number }>): string {
  return lines
    .map((l) => `${l.rmCode}: ${l.actualQtyUsed ?? l.qty ?? 0} ${l.uom}`)
    .join(' | ');
}

export const ActualSfgPage: React.FC = () => {
  const data = useErpStore((s) => s.data);
  const user = useErpStore((s) => s.getCurrentUser());
  const execute = useErpStore((s) => s.execute);
  const canEdit = canEditModule(user.role, 'actualSfg');

  const [activeTab, setActiveTab] = useState<'pending' | 'history'>('pending');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modalTarget, setModalTarget] = useState<ActualSfgTableRow | null>(null);
  const [viewingOrderId, setViewingOrderId] = useState<string | null>(null);

  const rmItems = useMemo(
    () => data.items.filter((i) => i.type === 'RM' && i.active),
    [data.items]
  );

  const rmRates = useMemo(() => {
    const map: Record<string, number> = {};
    data.rmStock.forEach((r) => (map[r.rmItemId] = r.rate));
    data.items.forEach((it) => {
      if (it.type === 'RM' && map[it.id] === undefined) map[it.id] = it.standardCost;
    });
    return map;
  }, [data.rmStock, data.items]);

  const form = useForm<ActualSfgFormValues>({
    resolver: zodResolver(actualSfgSchema),
    defaultValues: {
      actualSfgQty: 0,
      rejectedSfgQty: 0,
      scrapQty: 0,
      batch: '',
      date: new Date().toISOString().slice(0, 10),
      operator: '',
      warehouse: 'SFG-Floor-1',
      remarks: '',
      rmLines: [],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'rmLines',
  });

  const pendingRows = useMemo<PendingActualSfgRow[]>(() => {
    const actualBySfgpId = new Set(
      data.actualSfg.map((a) => a.sfgProductionId).filter(Boolean)
    );

    const fromSfgp: PendingActualSfgRow[] = data.sfgProduction
      .filter((p) => !actualBySfgpId.has(p.id))
      .map((p) => ({
        rowType: 'pending_sfgp',
        id: `pend_act_${p.id}`,
        actualNo: 'Pending Actuals',
        sfgProductionId: p.id,
        sfgEntryNo: p.entryNo,
        jobCardId: p.jobCardId,
        jobCardNo: p.jobCardNo,
        orderId: p.orderId,
        orderNo: p.orderNo,
        sfgItemId: p.sfgItemId,
        sfgCode: p.sfgCode,
        sfgName: p.sfgName,
        plannedSfgQty: p.planned,
        actualSfgQty: p.actual,
        rejectedSfgQty: p.rejected,
        acceptedSfgQty: p.accepted,
        scrapQty: p.scrap,
        rmSummary: formatRmSummary(p.consumptionLines),
        totalRmQty: p.consumptionTotal,
        totalRmCost: roundQty(
          p.consumptionLines.reduce((s, l) => s + l.cost, 0),
          2
        ),
        batch: p.batch,
        date: p.date,
        operator: p.operator,
        warehouse: p.warehouse,
        status: 'Pending Actuals',
        sfgProd: p,
      }));

    // Also include Released / In Progress Job Cards that have remaining qty & no unconfirmed SFGP yet
    const sfgpJcIds = new Set(
      data.sfgProduction
        .filter((p) => !actualBySfgpId.has(p.id))
        .map((p) => p.jobCardId)
    );

    const fromJc: PendingActualSfgRow[] = [];
    for (const jc of data.jobCards) {
      if (jc.status !== 'Released' && jc.status !== 'In Progress') continue;
      if (sfgpJcIds.has(jc.id)) continue;
      const producedAccepted = data.sfgProduction
        .filter((p) => p.jobCardId === jc.id)
        .reduce((s, p) => s + p.accepted, 0);
      const remaining = Math.max(0, jc.plannedQty - producedAccepted);
      if (remaining <= 0) continue;

      const order = data.orders.find((o) => o.id === jc.orderId);
      const bom = order ? data.boms.find((b) => b.id === order.bomId) : undefined;
      const estRmLines = (bom?.lines ?? []).map((l) => ({
        rmCode: l.rmCode,
        uom: l.uom,
        qty: roundQty(remaining * l.qtyPerUnit),
      }));

      fromJc.push({
        rowType: 'pending_jc',
        id: `pend_jc_act_${jc.id}`,
        actualNo: 'Pending Actuals',
        sfgEntryNo: '-',
        jobCardId: jc.id,
        jobCardNo: jc.jobCardNo,
        orderId: jc.orderId,
        orderNo: jc.orderNo,
        sfgItemId: jc.sfgItemId,
        sfgCode: jc.sfgCode,
        sfgName: jc.sfgName,
        plannedSfgQty: remaining,
        actualSfgQty: 0,
        rejectedSfgQty: 0,
        acceptedSfgQty: 0,
        scrapQty: 0,
        rmSummary: estRmLines.length > 0 ? formatRmSummary(estRmLines) : '-',
        totalRmQty: roundQty(estRmLines.reduce((s, l) => s + l.qty, 0)),
        totalRmCost: 0,
        batch: `${jc.sfgCode}-B${String(data.sfgProduction.length + 1).padStart(2, '0')}`,
        date: new Date().toISOString().slice(0, 10),
        operator: jc.operator,
        warehouse: 'SFG-Floor-1',
        status: 'Pending Actuals',
        jobCard: jc,
      });
    }

    return [...fromSfgp, ...fromJc];
  }, [data.actualSfg, data.sfgProduction, data.jobCards, data.orders, data.boms]);

  const historyRows = useMemo<HistoryActualSfgRow[]>(
    () =>
      data.actualSfg.map((a) => ({
        ...a,
        rowType: 'confirmed',
        rmSummary: formatRmSummary(a.rmLines),
      })),
    [data.actualSfg]
  );

  const filteredRows = useMemo<ActualSfgTableRow[]>(() => {
    const base = activeTab === 'pending' ? pendingRows : historyRows;
    if (statusFilter === 'ALL') return base;
    return base.filter((r) => r.status === statusFilter);
  }, [activeTab, pendingRows, historyRows, statusFilter]);

  const openUpdateModal = (row: ActualSfgTableRow) => {
    setModalTarget(row);
    if (row.rowType === 'confirmed') {
      form.reset({
        actualSfgQty: row.actualSfgQty,
        rejectedSfgQty: row.rejectedSfgQty,
        scrapQty: row.scrapQty,
        batch: row.batch,
        date: row.date,
        operator: row.operator,
        warehouse: row.warehouse,
        remarks: row.remarks,
        rmLines: row.rmLines.map((l) => ({
          rmItemId: l.rmItemId,
          actualQtyUsed: l.actualQtyUsed,
        })),
      });
    } else if (row.rowType === 'pending_sfgp' && row.sfgProd) {
      const p = row.sfgProd;
      form.reset({
        actualSfgQty: p.actual,
        rejectedSfgQty: p.rejected,
        scrapQty: p.scrap,
        batch: p.batch,
        date: p.date,
        operator: p.operator,
        warehouse: p.warehouse,
        remarks: p.remarks,
        rmLines: p.consumptionLines.map((l) => ({
          rmItemId: l.rmItemId,
          actualQtyUsed: l.qty,
        })),
      });
    } else {
      const order = data.orders.find((o) => o.id === row.orderId);
      const bom = order ? data.boms.find((b) => b.id === order.bomId) : undefined;
      form.reset({
        actualSfgQty: row.plannedSfgQty,
        rejectedSfgQty: 0,
        scrapQty: 0,
        batch: row.batch,
        date: row.date,
        operator: row.operator,
        warehouse: row.warehouse,
        remarks: '',
        rmLines: (bom?.lines ?? []).map((bl) => ({
          rmItemId: bl.rmItemId,
          actualQtyUsed: roundQty(row.plannedSfgQty * bl.qtyPerUnit),
        })),
      });
    }
  };

  const watchActualSfg = Number(form.watch('actualSfgQty') || 0);
  const watchRejectedSfg = Number(form.watch('rejectedSfgQty') || 0);
  const watchRmLines = form.watch('rmLines');

  const liveStats = useMemo(() => {
    const accepted = calcSfgAccepted(watchActualSfg, watchRejectedSfg);
    const totalRmQty = roundQty(
      (watchRmLines ?? []).reduce((s, l) => s + Number(l.actualQtyUsed || 0), 0)
    );
    const totalRmCost = roundQty(
      (watchRmLines ?? []).reduce(
        (s, l) => s + Number(l.actualQtyUsed || 0) * (rmRates[l.rmItemId] ?? 0),
        0
      ),
      2
    );
    return { accepted, totalRmQty, totalRmCost };
  }, [watchActualSfg, watchRejectedSfg, watchRmLines, rmRates]);

  const modalOrderMeta = useMemo(() => {
    if (!modalTarget) return { bomLines: [], kitByRm: {} as Record<string, { issued: number; consumed: number }> };
    const order = data.orders.find((o) => o.id === modalTarget.orderId);
    const bom = order ? data.boms.find((b) => b.id === order.bomId) : undefined;
    const kitByRm: Record<string, { issued: number; consumed: number }> = {};
    for (const k of data.kitting.filter((x) => x.orderId === modalTarget.orderId)) {
      if (!kitByRm[k.rmItemId]) kitByRm[k.rmItemId] = { issued: 0, consumed: 0 };
      kitByRm[k.rmItemId].issued = roundQty(kitByRm[k.rmItemId].issued + k.issued);
      kitByRm[k.rmItemId].consumed = roundQty(kitByRm[k.rmItemId].consumed + k.consumed);
    }
    return { bomLines: bom?.lines ?? [], kitByRm };
  }, [modalTarget, data.orders, data.boms, data.kitting]);

  const onSubmit = (values: ActualSfgFormValues) => {
    if (!modalTarget) return;
    const res = execute(
      (state) =>
        erpService.recordActualSfg(state, {
          actualSfgId: modalTarget.rowType === 'confirmed' ? modalTarget.id : undefined,
          sfgProductionId: modalTarget.sfgProductionId,
          jobCardId: modalTarget.jobCardId,
          ...values,
        }),
      'Actual SFG Confirmed',
      `Recorded ${calcSfgAccepted(values.actualSfgQty, values.rejectedSfgQty)} accepted ${
        modalTarget.sfgCode
      } with actual RM consumption.`
    );
    if (res.ok) {
      setModalTarget(null);
    } else if (res.error) {
      form.setError('root', { message: res.error });
    }
  };

  const columns = useMemo<ColumnDef<ActualSfgTableRow, unknown>[]>(
    () => [
      {
        accessorKey: 'actualNo',
        header: 'Actual SFG No',
        cell: ({ row }) => (
          <span
            className={`font-mono font-semibold ${
              row.original.rowType === 'confirmed'
                ? 'text-accent-700 dark:text-accent-300'
                : 'text-slate-500 italic'
            }`}
          >
            {row.original.actualNo}
          </span>
        ),
      },
      {
        accessorKey: 'orderNo',
        header: 'Order / Ref',
        cell: ({ row }) => (
          <div>
            <div className="font-mono font-semibold">{row.original.orderNo}</div>
            <div className="font-mono text-[11px] text-slate-500">
              {row.original.jobCardNo}
              {row.original.sfgEntryNo !== '-' ? ` / ${row.original.sfgEntryNo}` : ''}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'sfgCode',
        header: 'Semi-Finished Good',
        cell: ({ row }) => (
          <div>
            <div className="font-mono font-medium">{row.original.sfgCode}</div>
            <div className="text-[11px] text-slate-500">{row.original.sfgName}</div>
          </div>
        ),
      },
      {
        accessorKey: 'rmSummary',
        header: 'Raw Materials Used (Qty)',
        cell: ({ row }) => (
          <span className="block max-w-[270px] font-mono text-[11px] text-slate-700 dark:text-slate-200">
            {row.original.rmSummary}
          </span>
        ),
      },
      {
        accessorKey: 'totalRmCost',
        header: 'RM Cost (INR)',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">
            {row.original.totalRmCost.toLocaleString('en-IN')}
          </span>
        ),
      },
      {
        accessorKey: 'plannedSfgQty',
        header: 'Planned SFG',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">{row.original.plannedSfgQty}</span>
        ),
      },
      {
        accessorKey: 'actualSfgQty',
        header: 'Actual SFG',
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums">
            {row.original.actualSfgQty}
          </span>
        ),
      },
      {
        accessorKey: 'acceptedSfgQty',
        header: 'Accepted SFG',
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
            {row.original.acceptedSfgQty}
          </span>
        ),
      },
      {
        id: 'rejScrap',
        header: 'Rej / Scrap',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">
            {row.original.rejectedSfgQty} / {row.original.scrapQty}
          </span>
        ),
      },
      {
        accessorKey: 'batch',
        header: 'Batch',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.batch}</span>,
      },
      {
        accessorKey: 'date',
        header: 'Date',
        cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.date}</span>,
      },
      { accessorKey: 'operator', header: 'Operator' },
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
        module="actualSfg"
        title="Actual SFG & Raw Material Consumption"
        description="Enter exact Raw Material quantities consumed and actual Semi-Finished Good quantity produced for each batch."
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
        searchPlaceholder="Search order, job card, SFG code, raw material, batch..."
        filters={[
          {
            label: 'Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { label: 'All Statuses', value: 'ALL' },
              { label: 'Pending Actuals', value: 'Pending Actuals' },
              { label: 'Confirmed', value: 'Confirmed' },
            ],
          },
        ]}
        renderActions={(row) => (
          <>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => openUpdateModal(row)}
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
        )}
      />

      {/* Unified Actual SFG & RM Consumption Modal */}
      <Modal
        open={!!modalTarget}
        onClose={() => setModalTarget(null)}
        title={
          modalTarget
            ? modalTarget.rowType === 'confirmed'
              ? `Update Actual SFG — ${modalTarget.actualNo}`
              : `Enter Actual RM & SFG — ${modalTarget.orderNo}`
            : ''
        }
        subtitle={
          modalTarget
            ? `${modalTarget.jobCardNo} | ${modalTarget.sfgCode} — ${modalTarget.sfgName}`
            : ''
        }
        size="xl"
      >
        {modalTarget && (
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormErrorBanner message={form.formState.errors.root?.message} />

            {/* Live Reconciliation Summary */}
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-surface-border bg-surface-subtle p-3 text-xs sm:grid-cols-4">
              <div>
                <p className="text-slate-400">Planned SFG</p>
                <p className="font-mono font-semibold">{modalTarget.plannedSfgQty}</p>
              </div>
              <div>
                <p className="text-slate-400">Actual Accepted SFG</p>
                <p className="font-mono font-semibold text-emerald-600">
                  {liveStats.accepted}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Total RM Qty Used</p>
                <p className="font-mono font-semibold">{liveStats.totalRmQty}</p>
              </div>
              <div>
                <p className="text-slate-400">Actual RM Cost</p>
                <p className="font-mono font-semibold text-accent-700 dark:text-accent-300">
                  INR {liveStats.totalRmCost.toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            {/* Dynamic Raw Materials Used Section */}
            <div className="space-y-2 rounded-xl border border-surface-border bg-surface-subtle/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Raw Materials Actually Consumed
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Select each Raw Material and enter exact quantity consumed on shop floor.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    append({ rmItemId: rmItems[0]?.id ?? '', actualQtyUsed: 0 })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-accent-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-accent-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Raw Material
                </button>
              </div>

              <div className="space-y-2">
                {fields.map((field, idx) => {
                  const rmId = watchRmLines?.[idx]?.rmItemId ?? '';
                  const qtyUsed = Number(watchRmLines?.[idx]?.actualQtyUsed || 0);
                  const rmItem = rmItems.find((r) => r.id === rmId);
                  const bomLine = modalOrderMeta.bomLines.find((b) => b.rmItemId === rmId);
                  const bomStd = bomLine ? roundQty(watchActualSfg * bomLine.qtyPerUnit) : 0;
                  const kitStats = modalOrderMeta.kitByRm[rmId];
                  const rate = rmRates[rmId] ?? 0;
                  const lineCost = roundQty(qtyUsed * rate, 2);

                  return (
                    <div
                      key={field.id}
                      className="grid grid-cols-1 gap-2 rounded-lg border border-surface-border bg-surface-panel p-2.5 sm:grid-cols-12 sm:items-end"
                    >
                      <div className="sm:col-span-5">
                        <FormField label="Raw Material" required>
                          <select
                            {...form.register(`rmLines.${idx}.rmItemId`)}
                            className={inputClassName(false)}
                          >
                            {rmItems.map((rm) => (
                              <option key={rm.id} value={rm.id}>
                                {rm.code} — {rm.name} ({rm.uom})
                              </option>
                            ))}
                          </select>
                        </FormField>
                      </div>
                      <div className="sm:col-span-3">
                        <FormField
                          label={`Actual Qty Used (${rmItem?.uom ?? 'Unit'})`}
                          required
                          error={form.formState.errors.rmLines?.[idx]?.actualQtyUsed?.message}
                        >
                          <input
                            type="number"
                            step="any"
                            {...form.register(`rmLines.${idx}.actualQtyUsed`)}
                            className={inputClassName(
                              !!form.formState.errors.rmLines?.[idx]?.actualQtyUsed
                            )}
                          />
                        </FormField>
                      </div>
                      <div className="text-[11px] text-slate-500 sm:col-span-3">
                        <div>
                          BOM Std: <span className="font-mono font-medium">{bomStd}</span>
                          {kitStats && (
                            <span className="ml-2">
                              | Issued: <span className="font-mono">{kitStats.issued}</span>
                            </span>
                          )}
                        </div>
                        <div className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                          Cost: INR {lineCost.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="flex justify-end sm:col-span-1">
                        <button
                          type="button"
                          disabled={fields.length <= 1}
                          onClick={() => remove(idx)}
                          className="rounded-lg border border-surface-border p-2 text-rose-500 hover:bg-rose-50 disabled:opacity-40"
                          aria-label="Remove RM line"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Actual SFG Output Section */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormField
                label="Actual SFG Qty Produced"
                required
                error={form.formState.errors.actualSfgQty?.message}
              >
                <input
                  type="number"
                  step="any"
                  {...form.register('actualSfgQty')}
                  className={inputClassName(!!form.formState.errors.actualSfgQty)}
                />
              </FormField>

              <FormField
                label="Rejected SFG Qty"
                required
                error={form.formState.errors.rejectedSfgQty?.message}
              >
                <input
                  type="number"
                  step="any"
                  {...form.register('rejectedSfgQty')}
                  className={inputClassName(!!form.formState.errors.rejectedSfgQty)}
                />
              </FormField>

              <FormField
                label="Process Scrap (KG)"
                required
                error={form.formState.errors.scrapQty?.message}
              >
                <input
                  type="number"
                  step="any"
                  {...form.register('scrapQty')}
                  className={inputClassName(!!form.formState.errors.scrapQty)}
                />
              </FormField>

              <FormField
                label="Batch No"
                required
                error={form.formState.errors.batch?.message}
              >
                <input
                  {...form.register('batch')}
                  className={inputClassName(!!form.formState.errors.batch)}
                />
              </FormField>

              <FormField
                label="Date"
                required
                error={form.formState.errors.date?.message}
              >
                <input
                  type="date"
                  {...form.register('date')}
                  className={inputClassName(!!form.formState.errors.date)}
                />
              </FormField>

              <FormField
                label="Operator"
                required
                error={form.formState.errors.operator?.message}
              >
                <input
                  {...form.register('operator')}
                  className={inputClassName(!!form.formState.errors.operator)}
                />
              </FormField>

              <FormField
                label="SFG Warehouse"
                required
                error={form.formState.errors.warehouse?.message}
              >
                <input
                  {...form.register('warehouse')}
                  className={inputClassName(!!form.formState.errors.warehouse)}
                />
              </FormField>

              <FormField label="Remarks" className="sm:col-span-2">
                <input {...form.register('remarks')} className={inputClassName(false)} />
              </FormField>
            </div>

            <ModalFooter
              onCancel={() => setModalTarget(null)}
              submitLabel="Confirm Actual SFG & RM"
              isSubmitting={form.formState.isSubmitting}
            />
          </form>
        )}
      </Modal>

      <OrderJourneyModal
        orderId={viewingOrderId}
        onClose={() => setViewingOrderId(null)}
        focusLabel="Actual SFG"
      />
    </div>
  );
};
