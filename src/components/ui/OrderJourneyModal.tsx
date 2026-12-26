import React, { useMemo } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Factory,
  FlaskConical,
  Hammer,
  PackageCheck,
  PackageOpen,
  Truck,
  User,
} from 'lucide-react';
import {
  buildRmStockLookup,
  calcFreeStock,
  calcKittingShortage,
  calcOrderCost,
  calcOrderProgressPercent,
  isOrderDelayed,
} from '../../services/calculations';
import { useErpStore } from '../../store/useErpStore';
import { Modal } from './Modal';
import { StatusBadge } from './StatusBadge';

interface OrderJourneyModalProps {
  orderId: string | null;
  onClose: () => void;
  focusLabel?: string;
}

export const OrderJourneyModal: React.FC<OrderJourneyModalProps> = ({
  orderId,
  onClose,
  focusLabel,
}) => {
  const data = useErpStore((s) => s.data);
  const todayStr = new Date().toISOString().slice(0, 10);

  const journey = useMemo(() => {
    if (!orderId) return null;
    const order = data.orders.find((o) => o.id === orderId);
    if (!order) return null;

    const bom = data.boms.find((b) => b.id === order.bomId);
    const rmById = buildRmStockLookup(data.rmStock);
    const kits = data.kitting.filter((k) => k.orderId === order.id);
    const jobCards = data.jobCards.filter((jc) => jc.orderId === order.id);
    const sfgProds = data.sfgProduction.filter((p) => p.orderId === order.id);
    const actualSfgs = (data.actualSfg ?? []).filter((a) => a.orderId === order.id);
    const sfgStocks = data.sfgStock.filter((s) => s.orderId === order.id);
    const jobWorks = data.jobWorks.filter((jw) => jw.orderId === order.id);
    const fgReceipts = data.fgReceipts.filter((r) => r.orderId === order.id);
    const labTests = data.labTests.filter((t) => t.orderId === order.id);
    const fgStocks = data.fgStock.filter((f) => f.orderId === order.id);
    const dispatches = data.salesDispatches.filter((d) => d.orderId === order.id);
    const ledger = data.stockLedger.filter((l) => l.orderNo === order.orderNo);

    const vendorIds = new Set(jobWorks.map((jw) => jw.vendorId));
    const vendors = data.vendors.filter((v) => vendorIds.has(v.id));

    const progress = calcOrderProgressPercent(order, data);
    const cost = calcOrderCost(order, data);
    const delayed = isOrderDelayed(order, todayStr);

    return {
      order,
      bom,
      rmById,
      kits,
      jobCards,
      sfgProds,
      actualSfgs,
      sfgStocks,
      jobWorks,
      vendors,
      fgReceipts,
      labTests,
      fgStocks,
      dispatches,
      ledger,
      progress,
      cost,
      delayed,
    };
  }, [orderId, data, todayStr]);

  return (
    <Modal
      open={!!orderId && !!journey}
      onClose={onClose}
      title={journey ? `Order & Stage History — ${journey.order.orderNo}` : ''}
      subtitle={
        journey
          ? `${journey.order.customer} | PO: ${journey.order.poNo}${
              focusLabel ? ` | Viewing from: ${focusLabel}` : ''
            }`
          : ''
      }
      size="xl"
    >
      {journey && (
        <div className="space-y-5 text-xs">
          {/* Customer & Order Header Card */}
          <section className="rounded-xl border border-surface-border bg-surface-subtle p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="rounded-lg bg-accent-100 p-2 text-accent-700 dark:bg-accent-950 dark:text-accent-300">
                  <User className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Customer &amp; Order Details
                  </p>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {journey.order.customer}
                  </h3>
                  <p className="font-mono text-[11px] text-slate-500">
                    PO No: {journey.order.poNo} &bull; Order Date: {journey.order.orderDate} &bull;
                    Delivery Due: {journey.order.deliveryDate}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {journey.delayed && <StatusBadge value="Delayed" size="sm" />}
                <StatusBadge value={journey.order.priority} size="sm" />
                <StatusBadge value={journey.order.status} size="sm" />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-surface-border pt-3 sm:grid-cols-6">
              <div>
                <p className="text-slate-400">Product Type</p>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {journey.order.productType ?? 'Semi Finish'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Product</p>
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  {journey.order.product}
                </p>
              </div>
              <div>
                <p className="text-slate-400">SKU / BOM</p>
                <p className="font-mono">
                  {journey.order.sku} / {journey.order.bomRef}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Order / Planning Qty</p>
                <p className="font-mono font-semibold">
                  {journey.order.orderQty} / {journey.order.planningQty}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Total Cost (RM + JW)</p>
                <p className="font-mono font-semibold text-accent-700 dark:text-accent-300">
                  INR {journey.cost.totalOrderCost.toLocaleString('en-IN')}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Created By</p>
                <p>{journey.order.createdBy}</p>
              </div>
            </div>

            {journey.order.remarks && (
              <p className="mt-2 rounded bg-surface-panel px-2.5 py-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <strong>Order Remarks:</strong> {journey.order.remarks}
              </p>
            )}

            <div className="mt-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  Current Stage: {journey.progress.stage}
                </span>
                <span className="font-mono font-semibold text-accent-600">
                  {journey.progress.percent}%
                </span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-accent-600"
                  style={{ width: `${journey.progress.percent}%` }}
                />
              </div>
            </div>
          </section>

          {/* Stage 1: BOM & Kitting */}
          <StageSection
            icon={<PackageOpen className="h-4 w-4 text-cyan-600" />}
            title={`1. Material Kitting (${journey.kits.length} RM Lines)`}
            emptyText="No kitting lines generated yet."
            hasData={journey.kits.length > 0}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-subtle text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-2.5 py-1.5">Kit No</th>
                    <th className="px-2.5 py-1.5">Material</th>
                    <th className="px-2.5 py-1.5">Req</th>
                    <th className="px-2.5 py-1.5">Reserved</th>
                    <th className="px-2.5 py-1.5">Issued</th>
                    <th className="px-2.5 py-1.5">Consumed</th>
                    <th className="px-2.5 py-1.5">Shortage</th>
                    <th className="px-2.5 py-1.5">Issue Date</th>
                    <th className="px-2.5 py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {journey.kits.map((k) => {
                    const rm = journey.rmById[k.rmItemId];
                    const free = rm ? calcFreeStock(rm.stock, rm.reserved) : 0;
                    const shortage = calcKittingShortage(k.required, k.issued, k.reserved, free);
                    return (
                      <tr key={k.id}>
                        <td className="px-2.5 py-1.5 font-mono">{k.kitNo}</td>
                        <td className="px-2.5 py-1.5">
                          {k.materialCode} — {k.materialName}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono">
                          {k.required} {k.uom}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono">{k.reserved}</td>
                        <td className="px-2.5 py-1.5 font-mono font-semibold">{k.issued}</td>
                        <td className="px-2.5 py-1.5 font-mono">{k.consumed}</td>
                        <td className="px-2.5 py-1.5 font-mono text-rose-600">{shortage}</td>
                        <td className="px-2.5 py-1.5 font-mono">{k.issueDate || '-'}</td>
                        <td className="px-2.5 py-1.5">
                          <StatusBadge value={k.kitStatus} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </StageSection>

          {/* Stage 2: Job Cards */}
          <StageSection
            icon={<Hammer className="h-4 w-4 text-sky-600" />}
            title={`2. Job Cards (${journey.jobCards.length})`}
            emptyText="No Job Cards created yet."
            hasData={journey.jobCards.length > 0}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-subtle text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-2.5 py-1.5">Job Card No</th>
                    <th className="px-2.5 py-1.5">SFG Code</th>
                    <th className="px-2.5 py-1.5">Planned</th>
                    <th className="px-2.5 py-1.5">Machine / Shift</th>
                    <th className="px-2.5 py-1.5">Operator</th>
                    <th className="px-2.5 py-1.5">Dates</th>
                    <th className="px-2.5 py-1.5">Partial Approval</th>
                    <th className="px-2.5 py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {journey.jobCards.map((jc) => (
                    <tr key={jc.id}>
                      <td className="px-2.5 py-1.5 font-mono font-semibold">{jc.jobCardNo}</td>
                      <td className="px-2.5 py-1.5 font-mono">{jc.sfgCode}</td>
                      <td className="px-2.5 py-1.5 font-mono font-semibold">{jc.plannedQty}</td>
                      <td className="px-2.5 py-1.5">
                        {jc.machine} ({jc.shift})
                      </td>
                      <td className="px-2.5 py-1.5">{jc.operator}</td>
                      <td className="px-2.5 py-1.5 font-mono">
                        {jc.startDate} to {jc.endDate}
                      </td>
                      <td className="px-2.5 py-1.5">
                        {jc.isPartialKit
                          ? jc.adminApprovedBy
                            ? `Approved by ${jc.adminApprovedBy}`
                            : 'Needs Admin Approval'
                          : 'Full Kit'}
                      </td>
                      <td className="px-2.5 py-1.5">
                        <StatusBadge value={jc.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </StageSection>

          {/* Stage 3: SFG Production */}
          <StageSection
            icon={<Factory className="h-4 w-4 text-emerald-600" />}
            title={`3. SFG Production (${journey.sfgProds.length} Entries)`}
            emptyText="No SFG production recorded yet."
            hasData={journey.sfgProds.length > 0}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-subtle text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-2.5 py-1.5">Entry No</th>
                    <th className="px-2.5 py-1.5">Job Card</th>
                    <th className="px-2.5 py-1.5">Batch</th>
                    <th className="px-2.5 py-1.5">Actual</th>
                    <th className="px-2.5 py-1.5">Accepted</th>
                    <th className="px-2.5 py-1.5">Rejected / Scrap</th>
                    <th className="px-2.5 py-1.5">Date</th>
                    <th className="px-2.5 py-1.5">QC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {journey.sfgProds.map((p) => (
                    <tr key={p.id}>
                      <td className="px-2.5 py-1.5 font-mono font-semibold">{p.entryNo}</td>
                      <td className="px-2.5 py-1.5 font-mono">{p.jobCardNo}</td>
                      <td className="px-2.5 py-1.5 font-mono">{p.batch}</td>
                      <td className="px-2.5 py-1.5 font-mono">{p.actual}</td>
                      <td className="px-2.5 py-1.5 font-mono font-semibold text-emerald-600">
                        {p.accepted}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono">
                        {p.rejected} / {p.scrap}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono">{p.date}</td>
                      <td className="px-2.5 py-1.5">
                        <StatusBadge value={p.qcStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </StageSection>

          {/* Stage 3b: Actual SFG & Exact RM Consumption */}
          <StageSection
            icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
            title={`3b. Actual SFG & RM Used (${journey.actualSfgs.length} Confirmed)`}
            emptyText="Actual SFG & RM consumption not confirmed yet."
            hasData={journey.actualSfgs.length > 0}
          >
            <div className="space-y-2 p-2.5">
              {journey.actualSfgs.map((a) => (
                <div
                  key={a.id}
                  className="rounded-lg border border-surface-border bg-surface-subtle/50 p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono font-semibold">
                      {a.actualNo} &bull; Batch {a.batch} &bull; Actual SFG: {a.actualSfgQty} (Accepted:{' '}
                      <span className="text-emerald-600">{a.acceptedSfgQty}</span>)
                    </div>
                    <span className="font-mono text-[11px] font-semibold">
                      Actual RM Cost: INR {a.totalRmCost.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {a.rmLines.map((rl) => (
                      <span
                        key={rl.rmItemId}
                        className="rounded border border-surface-border bg-surface-panel px-2 py-0.5 font-mono text-[11px]"
                      >
                        {rl.rmCode}: <strong>{rl.actualQtyUsed}</strong> {rl.uom} (Std: {rl.bomStdQty})
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </StageSection>

          {/* Stage 4: Outside Job Work & Vendor Details */}
          <StageSection
            icon={<Truck className="h-4 w-4 text-indigo-600" />}
            title={`4. Outside Job Work (${journey.jobWorks.length} Challans)`}
            emptyText="No SFG dispatched to outside vendors yet."
            hasData={journey.jobWorks.length > 0}
          >
            <div className="space-y-2">
              {journey.vendors.length > 0 && (
                <div className="flex flex-wrap gap-2 bg-surface-subtle px-3 py-2">
                  {journey.vendors.map((v) => (
                    <div key={v.id} className="inline-flex items-center gap-1.5 text-[11px]">
                      <Building2 className="h-3.5 w-3.5 text-indigo-500" />
                      <span className="font-semibold">{v.name}</span>
                      <span className="text-slate-400">
                        ({v.contactPerson} &bull; {v.phone} &bull; {v.specialization})
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-subtle text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="px-2.5 py-1.5">JW No</th>
                      <th className="px-2.5 py-1.5">Challan</th>
                      <th className="px-2.5 py-1.5">Vendor</th>
                      <th className="px-2.5 py-1.5">Dispatched</th>
                      <th className="px-2.5 py-1.5">Received</th>
                      <th className="px-2.5 py-1.5">Scrap</th>
                      <th className="px-2.5 py-1.5">Pending</th>
                      <th className="px-2.5 py-1.5">Vehicle / Transporter</th>
                      <th className="px-2.5 py-1.5">Driver / Contact</th>
                      <th className="px-2.5 py-1.5">Loading Slip</th>
                      <th className="px-2.5 py-1.5">Charges</th>
                      <th className="px-2.5 py-1.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {journey.jobWorks.map((jw) => (
                      <tr key={jw.id}>
                        <td className="px-2.5 py-1.5 font-mono font-semibold">{jw.jobWorkNo}</td>
                        <td className="px-2.5 py-1.5 font-mono">{jw.challan}</td>
                        <td className="px-2.5 py-1.5">{jw.vendorName}</td>
                        <td className="px-2.5 py-1.5 font-mono">{jw.dispatchQty}</td>
                        <td className="px-2.5 py-1.5 font-mono">{jw.receivedQty}</td>
                        <td className="px-2.5 py-1.5 font-mono">{jw.vendorScrapQty}</td>
                        <td className="px-2.5 py-1.5 font-mono font-semibold text-amber-600">
                          {jw.vendorPending}
                        </td>
                        <td className="px-2.5 py-1.5">
                          <div className="font-mono text-[11px]">{jw.vehicleNumber || '-'}</div>
                          <div className="text-[10px] text-slate-400">
                            {jw.transporterName || '-'}
                          </div>
                        </td>
                        <td className="px-2.5 py-1.5">
                          <div className="text-[11px]">{jw.driverName || '-'}</div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {jw.driverContact || '-'}
                          </div>
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px]">
                          {jw.loadingSlipData ? (
                            <a
                              href={jw.loadingSlipData}
                              download={jw.loadingSlip || 'loading-slip'}
                              className="text-accent-600 underline hover:text-accent-700"
                            >
                              {jw.loadingSlip || 'Download'}
                            </a>
                          ) : (
                            jw.loadingSlip || '-'
                          )}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono">
                          INR {jw.processingCharges.toLocaleString('en-IN')}
                        </td>
                        <td className="px-2.5 py-1.5">
                          <StatusBadge value={jw.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </StageSection>

          {/* Stage 5: FG Receipts */}
          <StageSection
            icon={<ClipboardCheck className="h-4 w-4 text-teal-600" />}
            title={`5. FG Receipts (${journey.fgReceipts.length})`}
            emptyText="No FG receipts recorded from vendor yet."
            hasData={journey.fgReceipts.length > 0}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-subtle text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-2.5 py-1.5">Receipt No</th>
                    <th className="px-2.5 py-1.5">Vendor Challan</th>
                    <th className="px-2.5 py-1.5">Expected</th>
                    <th className="px-2.5 py-1.5">Received</th>
                    <th className="px-2.5 py-1.5">Accepted / Rej</th>
                    <th className="px-2.5 py-1.5">Short / Excess</th>
                    <th className="px-2.5 py-1.5">Date</th>
                    <th className="px-2.5 py-1.5">QC Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {journey.fgReceipts.map((r) => (
                    <tr key={r.id}>
                      <td className="px-2.5 py-1.5 font-mono font-semibold">{r.receiptNo}</td>
                      <td className="px-2.5 py-1.5 font-mono">{r.vendorChallan}</td>
                      <td className="px-2.5 py-1.5 font-mono">{r.expected}</td>
                      <td className="px-2.5 py-1.5 font-mono font-semibold">{r.received}</td>
                      <td className="px-2.5 py-1.5 font-mono">
                        {r.accepted} / {r.rejected}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono">
                        {r.short} / {r.excess}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono">{r.date}</td>
                      <td className="px-2.5 py-1.5">
                        <StatusBadge value={r.qcStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </StageSection>

          {/* Stage 6: Lab Testing */}
          <StageSection
            icon={<FlaskConical className="h-4 w-4 text-amber-600" />}
            title={`6. Lab Quality Tests (${journey.labTests.length})`}
            emptyText="No lab tests performed yet."
            hasData={journey.labTests.length > 0}
          >
            <div className="space-y-2 p-2.5">
              {journey.labTests.map((t) => (
                <div
                  key={t.id}
                  className="rounded-lg border border-surface-border bg-surface-subtle/50 p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono font-semibold">
                      {t.testNo} (Attempt #{t.attemptNo}) &bull; Receipt {t.receiptNo} &bull;
                      Technician: {t.technician}
                    </div>
                    <div className="flex items-center gap-2">
                      {t.approvedBy && (
                        <span className="text-[11px] text-emerald-600">
                          Approved by {t.approvedBy} ({t.approvalDate})
                        </span>
                      )}
                      <StatusBadge value={t.status} />
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {t.parameters.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded bg-surface-panel px-2 py-1 text-[11px]"
                      >
                        <div>
                          <div className="font-medium">{p.name}</div>
                          <div className="font-mono text-[10px] text-slate-400">
                            Spec: {p.specification} | Actual: {p.actual || '-'} {p.unit}
                          </div>
                        </div>
                        <StatusBadge value={p.result} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </StageSection>

          {/* Stage 7: Approved FG Stock & Sales Dispatches */}
          <StageSection
            icon={<PackageCheck className="h-4 w-4 text-emerald-600" />}
            title={`7. Approved FG Stock & Sales Dispatches (${journey.dispatches.length} Dispatches)`}
            emptyText="No stock approved into FG Stock yet."
            hasData={journey.fgStocks.length > 0 || journey.dispatches.length > 0}
          >
            <div className="space-y-2 p-2.5">
              {journey.fgStocks.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-surface-border bg-surface-subtle/50 px-3 py-2"
                >
                  <div>
                    <span className="font-mono font-semibold">{f.code}</span> &bull; Batch{' '}
                    <span className="font-mono">{f.batch}</span> &bull; Lab Ref{' '}
                    <span className="font-mono">{f.labRef}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                    <span>Approved: {f.approved}</span>
                    <span>Reserved: {f.reserved}</span>
                    <span>Dispatched: {f.dispatched}</span>
                    <span className="font-bold text-emerald-600">Available: {f.available}</span>
                    <StatusBadge value={f.status} />
                  </div>
                </div>
              ))}
              {journey.dispatches.length > 0 && (
                <div className="overflow-x-auto rounded border border-surface-border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-subtle text-[10px] uppercase text-slate-500">
                      <tr>
                        <th className="px-2.5 py-1.5">Dispatch No</th>
                        <th className="px-2.5 py-1.5">Customer</th>
                        <th className="px-2.5 py-1.5">Qty</th>
                        <th className="px-2.5 py-1.5">Invoice No</th>
                        <th className="px-2.5 py-1.5">Vehicle</th>
                        <th className="px-2.5 py-1.5">Date</th>
                        <th className="px-2.5 py-1.5">By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-border">
                      {journey.dispatches.map((d) => (
                        <tr key={d.id}>
                          <td className="px-2.5 py-1.5 font-mono font-semibold">{d.dispatchNo}</td>
                          <td className="px-2.5 py-1.5">{d.customer}</td>
                          <td className="px-2.5 py-1.5 font-mono font-semibold">{d.qty}</td>
                          <td className="px-2.5 py-1.5 font-mono">{d.invoiceNo}</td>
                          <td className="px-2.5 py-1.5 font-mono">{d.vehicleNo}</td>
                          <td className="px-2.5 py-1.5 font-mono">{d.dispatchDate}</td>
                          <td className="px-2.5 py-1.5">{d.dispatchedBy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </StageSection>

          {/* Ledger Activity Trail */}
          {journey.ledger.length > 0 && (
            <StageSection
              icon={<ClipboardList className="h-4 w-4 text-slate-500" />}
              title={`Stock Movement History (${journey.ledger.length} Ledger Txns)`}
              emptyText=""
              hasData={true}
            >
              <div className="max-h-48 overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-surface-subtle text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="px-2.5 py-1.5">Txn No</th>
                      <th className="px-2.5 py-1.5">Timestamp</th>
                      <th className="px-2.5 py-1.5">User</th>
                      <th className="px-2.5 py-1.5">Movement</th>
                      <th className="px-2.5 py-1.5">Item</th>
                      <th className="px-2.5 py-1.5">Qty</th>
                      <th className="px-2.5 py-1.5">Ref</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {journey.ledger.map((l) => (
                      <tr key={l.id}>
                        <td className="px-2.5 py-1.5 font-mono">{l.transactionNo}</td>
                        <td className="px-2.5 py-1.5 font-mono text-[10px]">
                          {new Date(l.timestamp).toLocaleString()}
                        </td>
                        <td className="px-2.5 py-1.5">
                          {l.userName} ({l.userRole})
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px]">{l.movementType}</td>
                        <td className="px-2.5 py-1.5 font-mono">{l.itemCode}</td>
                        <td className="px-2.5 py-1.5 font-mono font-semibold">{l.qty}</td>
                        <td className="px-2.5 py-1.5 font-mono">{l.referenceNo}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </StageSection>
          )}
        </div>
      )}
    </Modal>
  );
};

const StageSection: React.FC<{
  icon: React.ReactNode;
  title: string;
  emptyText: string;
  hasData: boolean;
  children: React.ReactNode;
}> = ({ icon, title, emptyText, hasData, children }) => (
  <div className="overflow-hidden rounded-xl border border-surface-border bg-surface-panel">
    <div className="flex items-center gap-2 border-b border-surface-border bg-surface-subtle/70 px-3 py-2">
      {icon}
      <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-100">{title}</h4>
      {hasData && <CheckCircle2 className="ml-auto h-3.5 w-3.5 text-emerald-500" />}
    </div>
    {hasData ? (
      children
    ) : (
      <p className="px-3 py-2.5 text-[11px] text-slate-400">{emptyText}</p>
    )}
  </div>
);
