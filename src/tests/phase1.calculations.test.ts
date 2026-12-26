import { describe, expect, it } from 'vitest';
import { createSeedData } from '../data/seedData';
import {
  calcDashboardKpis,
  calcFgAvailable,
  calcFreeStock,
  calcKittingShortage,
  calcMaxProducibleFromKit,
  calcOrderCost,
  calcReceiptVariance,
  calcRmConsumption,
  calcRmRequired,
  calcSfgAccepted,
  calcVendorPending,
  evaluateLabParameter,
  evaluateLabParametersSummary,
} from '../services/calculations';
import { isDuplicateOutwardChallan, nextDocNumber } from '../services/docNumbers';
import { canApprovePartialKit, canEditModule } from '../services/permissions';
import { THEME_PALETTES } from '../styles/themes';

describe('Phase 1: Core Calculations, Seed Integrity, Permissions & Themes', () => {
  it('computes RM required, free stock, and shortage correctly', () => {
    expect(calcRmRequired(120, 1.8)).toBe(216);
    expect(calcFreeStock(190, 60)).toBe(130);
    expect(calcFreeStock(50, 80)).toBe(0);
    // required=216, issued=108, kitReserved=60, freeStock=130 -> 216 - 108 - 60 - 130 = -82 => 0
    expect(calcKittingShortage(216, 108, 60, 130)).toBe(0);
    // required=270, issued=0, kitReserved=0, freeStock=120 => shortage=150
    expect(calcKittingShortage(270, 0, 0, 120)).toBe(150);
  });

  it('computes max producible SFG from issued material across BOM lines', () => {
    const seed = createSeedData();
    const ord4Kits = seed.kitting.filter((k) => k.orderId === 'ord_4');
    const bom4 = seed.boms.find((b) => b.id === 'bom_4')!;
    // SS316 issued=108 (1.8/unit -> 60 units), PTFE issued=120 (1/unit -> 120 units) => bottleneck 60
    expect(calcMaxProducibleFromKit(ord4Kits, bom4.lines)).toBe(60);
  });

  it('computes SFG accepted, RM consumption, vendor pending, short/excess, and FG available', () => {
    expect(calcSfgAccepted(100, 3)).toBe(97);
    expect(calcVendorPending(78, 76, 2)).toBe(0);
    expect(calcVendorPending(60, 70, 0)).toBe(0); // never below 0
    expect(calcReceiptVariance(60, 55)).toEqual({ short: 5, excess: 0 });
    expect(calcReceiptVariance(60, 64)).toEqual({ short: 0, excess: 4 });
    expect(calcFgAvailable(98, 8, 70)).toBe(20);

    const seed = createSeedData();
    const bom1 = seed.boms.find((b) => b.id === 'bom_1')!;
    const cons = calcRmConsumption(30, bom1.lines, {
      itm_rm_ss316: 420,
      itm_rm_seal: 45,
    });
    expect(cons.totalQty).toBe(135); // 30*2.5 + 30*2 = 75 + 60
    expect(cons.totalCost).toBe(34200); // 75*420 + 60*45 = 31500 + 2700
  });

  it('evaluates mandatory lab parameters and order costing accurately', () => {
    const p1 = evaluateLabParameter({
      id: '1',
      name: 'Hardness',
      specification: '58-62 HRC',
      min: 58,
      max: 62,
      actual: '56.5',
      unit: 'HRC',
      mandatory: true,
      result: 'Pending',
    });
    expect(p1.result).toBe('Fail');
    const summary = evaluateLabParametersSummary([p1]);
    expect(summary.hasMandatoryFailure).toBe(true);
    expect(summary.allMandatoryPassed).toBe(false);

    const seed = createSeedData();
    const ord1Cost = calcOrderCost(seed.orders[0], seed);
    expect(ord1Cost.materialConsumedCost).toBe(114000);
    expect(ord1Cost.jobWorkCharges).toBe(30380);
    expect(ord1Cost.totalOrderCost).toBe(144380);
  });

  it('computes all 15 dashboard KPIs and seed data invariants cleanly', () => {
    const seed = createSeedData();
    const kpis = calcDashboardKpis(seed, '2026-12-26');
    expect(kpis.totalOrders).toBe(6);
    expect(kpis.pendingOrders).toBe(5);
    expect(kpis.kittingPending).toBe(2); // ord_4 partial + ord_6 pending
    expect(kpis.rmShortageLines).toBeGreaterThan(0);
    expect(kpis.jobCardsInProgress).toBe(1);
    expect(kpis.sfgProduced).toBe(264); // 98 + 78 + 60 + 28
    expect(kpis.sfgStock).toBe(28);
    expect(kpis.sentToVendors).toBe(236); // 98 + 78 + 60
    expect(kpis.vendorPending).toBe(20);
    expect(kpis.fgReceived).toBe(214); // 98 + 76 + 40
    expect(kpis.labPending).toBe(1); // fgr_3 waiting in QC Hold
    expect(kpis.labPassed).toBe(1);
    expect(kpis.labFailed).toBe(1); // lab_2 Quality Hold
    expect(kpis.approvedFgStock).toBe(20); // 98 - 8 - 70
    expect(kpis.delayedOrders).toBe(1); // ord_6
    expect(isDuplicateOutwardChallan(seed, 'CH-2026-0001')).toBe(true);
  });

  it('validates role permission boundaries and 5 theme palettes', () => {
    expect(canEditModule('Planner', 'orders')).toBe(true);
    expect(canEditModule('Planner', 'kitting')).toBe(false);
    expect(canEditModule('Store', 'kitting')).toBe(true);
    expect(canEditModule('Store', 'jobCards')).toBe(false);
    expect(canEditModule('Production', 'jobCards')).toBe(true);
    expect(canEditModule('QC', 'labTest')).toBe(true);
    expect(canApprovePartialKit('Admin')).toBe(true);
    expect(canApprovePartialKit('Production')).toBe(false);

    expect(Object.keys(THEME_PALETTES)).toEqual([
      'Teal',
      'Indigo',
      'Plum',
      'Forest',
      'Graphite',
    ]);
  });

  it('generates sequential document numbers', () => {
    const seq = { 'ORD-2026': 6 };
    const r = nextDocNumber(seq, 'ORD', 2026);
    expect(r.docNo).toBe('ORD-2026-0007');
    expect(r.nextSequences['ORD-2026']).toBe(7);
  });
});
