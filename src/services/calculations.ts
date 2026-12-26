import {
  BomLine,
  BomMaster,
  ErpDataState,
  FgStockStatus,
  JobCard,
  KittingRecord,
  KitStatus,
  LabParameter,
  ProductionOrder,
  RmConsumptionLine,
  RmStockRecord,
} from '../types/erp';

export function roundQty(value: number, decimals = 4): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function calcRmRequired(planningQty: number, bomQtyPerUnit: number): number {
  if (planningQty < 0 || bomQtyPerUnit < 0) return 0;
  return roundQty(planningQty * bomQtyPerUnit);
}

export function calcFreeStock(stock: number, reserved: number): number {
  return roundQty(Math.max(0, stock - reserved));
}

/**
 * Shortage = max(0, required - issued - reserved - freeStock)
 * Where `reserved` is qty reserved specifically for this kit line,
 * and `freeStock` is RM warehouse free stock (`rm.stock - rm.reserved`).
 */
export function calcKittingShortage(
  required: number,
  issued: number,
  kitReserved: number,
  freeStock: number
): number {
  return roundQty(Math.max(0, required - issued - kitReserved - freeStock));
}

export function calcKitLineStatus(required: number, reserved: number, issued: number): KitStatus {
  if (required > 0 && issued >= required) return 'Full';
  if (issued > 0 || reserved > 0) return 'Partial';
  return 'Pending';
}

export function calcOrderKitStatus(kitLines: KittingRecord[]): KitStatus {
  if (kitLines.length === 0) return 'Pending';
  if (kitLines.every((k) => k.kitStatus === 'Closed')) return 'Closed';
  const allFull = kitLines.every((k) => k.required > 0 && k.issued >= k.required);
  if (allFull) return 'Full';
  const anyStarted = kitLines.some((k) => k.issued > 0 || k.reserved > 0);
  return anyStarted ? 'Partial' : 'Pending';
}

/**
 * Job card qty cannot exceed what the issued material can produce.
 * Computes the bottleneck SFG unit capacity across all BOM lines.
 */
export function calcMaxProducibleFromKit(
  kitLines: KittingRecord[],
  bomLines: BomLine[]
): number {
  if (bomLines.length === 0 || kitLines.length === 0) return 0;

  let minUnits = Infinity;
  for (const bomLine of bomLines) {
    if (bomLine.qtyPerUnit <= 0) continue;
    const totalIssuedForRm = kitLines
      .filter((k) => k.rmItemId === bomLine.rmItemId)
      .reduce((sum, k) => sum + k.issued, 0);

    const unitsFromThisRm = Math.floor((totalIssuedForRm + 1e-9) / bomLine.qtyPerUnit);
    if (unitsFromThisRm < minUnits) {
      minUnits = unitsFromThisRm;
    }
  }

  return Number.isFinite(minUnits) ? Math.max(0, minUnits) : 0;
}

export function calcRemainingProducibleForOrder(
  orderId: string,
  kitLines: KittingRecord[],
  bom: BomMaster | undefined,
  jobCards: JobCard[],
  excludeJobCardId?: string
): { maxFromIssued: number; alreadyAllocated: number; remainingProducible: number } {
  if (!bom) return { maxFromIssued: 0, alreadyAllocated: 0, remainingProducible: 0 };
  const orderKits = kitLines.filter((k) => k.orderId === orderId);
  const maxFromIssued = calcMaxProducibleFromKit(orderKits, bom.lines);
  const alreadyAllocated = jobCards
    .filter(
      (jc) =>
        jc.orderId === orderId &&
        jc.status !== 'Cancelled' &&
        jc.id !== excludeJobCardId
    )
    .reduce((sum, jc) => sum + jc.plannedQty, 0);

  return {
    maxFromIssued,
    alreadyAllocated: roundQty(alreadyAllocated),
    remainingProducible: roundQty(Math.max(0, maxFromIssued - alreadyAllocated)),
  };
}

export function calcSfgAccepted(actual: number, rejected: number): number {
  return roundQty(Math.max(0, actual - rejected));
}

export function calcRmConsumption(
  actualSfgQty: number,
  bomLines: BomLine[],
  rmRates: Record<string, number>
): { totalQty: number; totalCost: number; lines: RmConsumptionLine[] } {
  const lines: RmConsumptionLine[] = bomLines.map((line) => {
    const qty = roundQty(Math.max(0, actualSfgQty) * line.qtyPerUnit);
    const rate = rmRates[line.rmItemId] ?? 0;
    const cost = roundQty(qty * rate, 2);
    return {
      rmItemId: line.rmItemId,
      rmCode: line.rmCode,
      rmName: line.rmName,
      uom: line.uom,
      qty,
      rate,
      cost,
    };
  });

  return {
    totalQty: roundQty(lines.reduce((s, l) => s + l.qty, 0)),
    totalCost: roundQty(lines.reduce((s, l) => s + l.cost, 0), 2),
    lines,
  };
}

export function calcVendorPending(
  dispatched: number,
  received: number,
  vendorScrap: number
): number {
  return roundQty(Math.max(0, dispatched - received - vendorScrap));
}

export function calcReceiptVariance(
  expected: number,
  received: number
): { short: number; excess: number } {
  return {
    short: roundQty(Math.max(0, expected - received)),
    excess: roundQty(Math.max(0, received - expected)),
  };
}

export function evaluateLabParameter(param: LabParameter): LabParameter {
  const trimmed = param.actual.trim();
  if (!trimmed) {
    return { ...param, result: 'Pending' };
  }

  if (param.min !== undefined || param.max !== undefined) {
    const num = Number(trimmed);
    if (Number.isNaN(num)) {
      return { ...param, result: 'Fail' };
    }
    const minOk = param.min === undefined || num >= param.min;
    const maxOk = param.max === undefined || num <= param.max;
    return { ...param, result: minOk && maxOk ? 'Pass' : 'Fail' };
  }

  const normalized = trimmed.toLowerCase();
  if (['fail', 'failed', 'ng', 'not ok', 'reject', 'no'].includes(normalized)) {
    return { ...param, result: 'Fail' };
  }
  if (['pass', 'passed', 'ok', 'yes', 'conform', 'conforms'].includes(normalized)) {
    return { ...param, result: 'Pass' };
  }
  return param;
}

export function evaluateLabParametersSummary(parameters: LabParameter[]): {
  hasMandatoryFailure: boolean;
  hasPendingMandatory: boolean;
  allMandatoryPassed: boolean;
  failedCount: number;
  passedCount: number;
} {
  let hasMandatoryFailure = false;
  let hasPendingMandatory = false;
  let failedCount = 0;
  let passedCount = 0;

  for (const p of parameters) {
    if (p.result === 'Fail') {
      failedCount += 1;
      if (p.mandatory) hasMandatoryFailure = true;
    } else if (p.result === 'Pass') {
      passedCount += 1;
    } else if (p.mandatory) {
      hasPendingMandatory = true;
    }
  }

  return {
    hasMandatoryFailure,
    hasPendingMandatory,
    allMandatoryPassed: !hasMandatoryFailure && !hasPendingMandatory && parameters.length > 0,
    failedCount,
    passedCount,
  };
}

export function calcFgAvailable(approved: number, reserved: number, dispatched: number): number {
  return roundQty(Math.max(0, approved - reserved - dispatched));
}

export function calcFgStockStatus(
  approved: number,
  reserved: number,
  dispatched: number,
  reorderLevel = 10
): FgStockStatus {
  const available = calcFgAvailable(approved, reserved, dispatched);
  if (approved > 0 && dispatched >= approved) return 'Dispatched';
  if (available === 0 && reserved > 0) return 'Reserved';
  if (available > 0 && available <= reorderLevel) return 'Low Stock';
  if (reserved > 0) return 'Partially Reserved';
  return 'Available';
}

export interface OrderCostBreakdown {
  orderId: string;
  orderNo: string;
  product: string;
  planningQty: number;
  materialConsumedCost: number;
  jobWorkCharges: number;
  totalOrderCost: number;
  standardBomCost: number;
  costVariance: number;
  acceptedFgQty: number;
  unitCost: number;
}

export function calcOrderCost(order: ProductionOrder, state: ErpDataState): OrderCostBreakdown {
  const orderSfgEntries = state.sfgProduction.filter((s) => s.orderId === order.id);
  const materialConsumedCost = roundQty(
    orderSfgEntries.reduce(
      (sum, entry) => sum + entry.consumptionLines.reduce((ls, l) => ls + l.cost, 0),
      0
    ),
    2
  );

  const jobWorkCharges = roundQty(
    state.jobWorks
      .filter((jw) => jw.orderId === order.id)
      .reduce((sum, jw) => sum + jw.processingCharges, 0),
    2
  );

  const totalOrderCost = roundQty(materialConsumedCost + jobWorkCharges, 2);

  const bom = state.boms.find((b) => b.id === order.bomId);
  const rmRateMap: Record<string, number> = {};
  state.rmStock.forEach((r) => {
    rmRateMap[r.rmItemId] = r.rate;
  });
  state.items.forEach((it) => {
    if (it.type === 'RM' && rmRateMap[it.id] === undefined) {
      rmRateMap[it.id] = it.standardCost;
    }
  });

  const standardUnitRmCost = bom
    ? bom.lines.reduce((sum, l) => sum + l.qtyPerUnit * (rmRateMap[l.rmItemId] ?? 0), 0)
    : 0;
  const standardBomCost = roundQty(order.planningQty * standardUnitRmCost, 2);

  const acceptedFgQty = state.fgReceipts
    .filter((r) => r.orderId === order.id && r.qcStatus === 'Passed')
    .reduce((sum, r) => sum + r.accepted, 0);

  const unitCost =
    acceptedFgQty > 0
      ? roundQty(totalOrderCost / acceptedFgQty, 2)
      : order.planningQty > 0
        ? roundQty(totalOrderCost / order.planningQty, 2)
        : 0;

  return {
    orderId: order.id,
    orderNo: order.orderNo,
    product: order.product,
    planningQty: order.planningQty,
    materialConsumedCost,
    jobWorkCharges,
    totalOrderCost,
    standardBomCost,
    costVariance: roundQty(totalOrderCost - standardBomCost, 2),
    acceptedFgQty,
    unitCost,
  };
}

export function buildRmStockLookup(rmStock: RmStockRecord[]): Record<string, RmStockRecord> {
  const map: Record<string, RmStockRecord> = {};
  for (const r of rmStock) {
    map[r.rmItemId] = r;
  }
  return map;
}

export interface DashboardKpis {
  totalOrders: number;
  pendingOrders: number;
  kittingPending: number;
  rmShortageLines: number;
  rmShortageQty: number;
  jobCardsInProgress: number;
  sfgProduced: number;
  sfgStock: number;
  sentToVendors: number;
  vendorPending: number;
  fgReceived: number;
  labPending: number;
  labPassed: number;
  labFailed: number;
  approvedFgStock: number;
  delayedOrders: number;
}

export function isOrderDelayed(order: ProductionOrder, todayStr: string): boolean {
  if (order.status === 'Completed' || order.status === 'Cancelled') return false;
  return order.status === 'Delayed' || order.deliveryDate < todayStr;
}

export function calcDashboardKpis(
  state: ErpDataState,
  todayStr = new Date().toISOString().slice(0, 10)
): DashboardKpis {
  const rmById = buildRmStockLookup(state.rmStock);

  const totalOrders = state.orders.length;
  const pendingOrders = state.orders.filter(
    (o) => o.status !== 'Completed' && o.status !== 'Cancelled'
  ).length;

  const activeOrderIds = new Set(
    state.orders
      .filter((o) => o.status !== 'Completed' && o.status !== 'Cancelled')
      .map((o) => o.id)
  );

  // Kitting pending: active orders that don't have a Full kit yet
  let kittingPending = 0;
  for (const orderId of activeOrderIds) {
    const lines = state.kitting.filter((k) => k.orderId === orderId);
    if (lines.length === 0 || calcOrderKitStatus(lines) !== 'Full') {
      kittingPending += 1;
    }
  }

  let rmShortageLines = 0;
  let rmShortageQty = 0;
  for (const kit of state.kitting) {
    if (kit.kitStatus === 'Full' || kit.kitStatus === 'Closed') continue;
    const rm = rmById[kit.rmItemId];
    const free = rm ? calcFreeStock(rm.stock, rm.reserved) : 0;
    const shortage = calcKittingShortage(kit.required, kit.issued, kit.reserved, free);
    if (shortage > 0) {
      rmShortageLines += 1;
      rmShortageQty = roundQty(rmShortageQty + shortage);
    }
  }

  const jobCardsInProgress = state.jobCards.filter(
    (jc) => jc.status === 'In Progress'
  ).length;

  const sfgProduced = roundQty(
    state.sfgProduction.reduce((sum, p) => sum + p.accepted, 0)
  );
  const sfgStock = roundQty(
    state.sfgStock.reduce((sum, s) => sum + s.available, 0)
  );
  const sentToVendors = roundQty(
    state.jobWorks.reduce((sum, jw) => sum + jw.dispatchQty, 0)
  );
  const vendorPending = roundQty(
    state.jobWorks.reduce((sum, jw) => sum + jw.vendorPending, 0)
  );
  const fgReceived = roundQty(
    state.fgReceipts.reduce((sum, r) => sum + r.received, 0)
  );

  const receiptsInLab = new Set(state.labTests.map((t) => t.receiptId));
  const untestedReceipts = state.fgReceipts.filter(
    (r) => r.qcStatus === 'QC Hold' && !receiptsInLab.has(r.id)
  ).length;
  const labPending =
    state.labTests.filter((t) => t.status === 'Pending' || t.status === 'Retest').length +
    untestedReceipts;
  const labPassed = state.labTests.filter((t) => t.status === 'Passed').length;
  const labFailed = state.labTests.filter(
    (t) => t.status === 'Quality Hold' || t.status === 'Rejected'
  ).length;

  const approvedFgStock = roundQty(
    state.fgStock.reduce((sum, f) => sum + f.available, 0)
  );
  const delayedOrders = state.orders.filter((o) => isOrderDelayed(o, todayStr)).length;

  return {
    totalOrders,
    pendingOrders,
    kittingPending,
    rmShortageLines,
    rmShortageQty,
    jobCardsInProgress,
    sfgProduced,
    sfgStock,
    sentToVendors,
    vendorPending,
    fgReceived,
    labPending,
    labPassed,
    labFailed,
    approvedFgStock,
    delayedOrders,
  };
}

export function calcOrderProgressPercent(order: ProductionOrder, state: ErpDataState): {
  percent: number;
  stage: string;
} {
  if (order.status === 'Cancelled') return { percent: 0, stage: 'Cancelled' };
  const kits = state.kitting.filter((k) => k.orderId === order.id);
  const jcs = state.jobCards.filter((j) => j.orderId === order.id && j.status !== 'Cancelled');
  const sfgs = state.sfgProduction.filter((s) => s.orderId === order.id);
  const jws = state.jobWorks.filter((w) => w.orderId === order.id);
  const recs = state.fgReceipts.filter((r) => r.orderId === order.id);
  const labs = state.labTests.filter((l) => l.orderId === order.id);
  const fgStocks = state.fgStock.filter((f) => f.orderId === order.id);
  const dispatches = state.salesDispatches.filter((d) => d.orderId === order.id);

  let score = 10; // Order created
  let stage = 'Order Planned';

  if (kits.length > 0 && kits.some((k) => k.issued > 0)) {
    score = 22;
    stage = calcOrderKitStatus(kits) === 'Full' ? 'Full Kit Issued' : 'Partial Kit Issued';
  }
  if (jcs.length > 0) {
    score = 35;
    stage = 'Job Card Active';
  }
  if (sfgs.length > 0) {
    score = 50;
    stage = 'SFG Produced';
  }
  if (jws.length > 0) {
    score = 62;
    stage = 'Outside Job Work';
  }
  if (recs.length > 0) {
    score = 74;
    stage = 'FG Received (QC Hold)';
  }
  if (labs.some((l) => l.status === 'Passed')) {
    score = 88;
    stage = 'Lab Approved';
  } else if (labs.some((l) => l.status === 'Quality Hold')) {
    score = 76;
    stage = 'Quality Hold';
  }
  if (fgStocks.length > 0 && dispatches.length > 0) {
    const dispatchedTotal = dispatches.reduce((s, d) => s + d.qty, 0);
    if (dispatchedTotal >= order.planningQty) {
      score = 100;
      stage = 'Dispatched & Completed';
    } else {
      score = 94;
      stage = 'Partially Dispatched';
    }
  } else if (order.status === 'Completed') {
    score = 100;
    stage = 'Completed';
  }

  return { percent: score, stage };
}
