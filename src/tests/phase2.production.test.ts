import { describe, expect, it } from 'vitest';
import { createSeedData } from '../data/seedData';
import { erpService } from '../services/erpService';

describe('Phase 2: Orders -> Kitting -> Job Card -> SFG Production Workflow', () => {
  it('enforces partial-kit job card approval by Admin only and material capacity limit', () => {
    let state = createSeedData();
    // ord_4 has partial kit (max producible = 60, jc_4 already planned 50 -> remaining = 10)
    // Switch to Production user
    state = erpService.switchUser(state, 'usr_prod');

    // Trying to create JC for 15 (> remaining 10) must fail
    expect(() =>
      erpService.createJobCard(state, {
        orderId: 'ord_4',
        plannedQty: 15,
        startDate: '2026-12-26',
        endDate: '2026-12-29',
        machine: 'CNC-Turn-02',
        shift: 'Morning',
        operator: 'A. More',
      })
    ).toThrow(/cannot exceed what the issued material can produce/);

    // Creating JC for 10 succeeds, and enters Pending Approval because kit is Partial
    state = erpService.createJobCard(state, {
      orderId: 'ord_4',
      plannedQty: 10,
      startDate: '2026-12-26',
      endDate: '2026-12-29',
      machine: 'CNC-Turn-02',
      shift: 'Morning',
      operator: 'A. More',
    });
    const newJc = state.jobCards[0];
    expect(newJc.isPartialKit).toBe(true);
    expect(newJc.status).toBe('Pending Approval');

    // Production user cannot approve or produce on Pending Approval JC
    expect(() => erpService.approvePartialKitJobCard(state, newJc.id)).toThrow(
      /Only Admin can approve/
    );
    expect(() =>
      erpService.recordSfgProduction(state, {
        jobCardId: newJc.id,
        actual: 5,
        rejected: 0,
        scrap: 0.2,
        batch: 'B-TEST',
        date: '2026-12-26',
        operator: 'A. More',
        qcStatus: 'Passed',
        warehouse: 'SFG-Floor-1',
        remarks: '',
      })
    ).toThrow(/awaiting Admin approval/);

    // Admin approves JC
    state = erpService.switchUser(state, 'usr_admin');
    state = erpService.approvePartialKitJobCard(state, newJc.id);
    expect(state.jobCards.find((j) => j.id === newJc.id)?.status).toBe('Released');
  });

  it('prevents negative RM stock and records SFG production + RM consumption + ledger transactions', () => {
    let state = createSeedData();
    // Planner creates order
    state = erpService.switchUser(state, 'usr_planner');
    state = erpService.createOrder(state, {
      customer: 'Test Hydraulics Ltd',
      poNo: 'PO-TH-100',
      fgItemId: 'itm_fg_shaft',
      bomId: 'bom_1',
      orderQty: 10,
      planningQty: 10,
      orderDate: '2026-12-26',
      deliveryDate: '2027-01-10',
      priority: 'High',
      status: 'Planned',
      remarks: 'Phase 2 integration test',
    });
    const ord = state.orders[0];
    expect(ord.orderNo).toBe('ORD-2026-0007');

    // Kitting lines are auto-generated upon Order creation!
    state = erpService.switchUser(state, 'usr_store');
    const ordKits = state.kitting.filter((k) => k.orderId === ord.id);
    expect(ordKits).toHaveLength(2); // SS316 (req 25 KG) & Viton (req 20 NOS)

    const ss316Kit = ordKits.find((k) => k.materialCode === 'RM-SS316-BAR')!;
    const sealKit = ordKits.find((k) => k.materialCode === 'RM-VITON-RING')!;

    // Trying to issue more than free+reserved fails (SS316 stock=190, reserved=60 => free=130)
    expect(() =>
      erpService.issueKittingMaterial(state, {
        kitId: ss316Kit.id,
        qty: 999,
        batch: 'SS316-B2611',
        warehouse: 'RM-Bay-A',
        issueDate: '2026-12-26',
      })
    ).toThrow(/No negative stock/);

    // Reserve 25 KG then issue 25 KG & 20 NOS
    state = erpService.reserveKittingMaterial(state, { kitId: ss316Kit.id, qty: 25 });
    state = erpService.issueKittingMaterial(state, {
      kitId: ss316Kit.id,
      qty: 25,
      batch: 'SS316-B2611',
      warehouse: 'RM-Bay-A',
      issueDate: '2026-12-26',
    });
    state = erpService.issueKittingMaterial(state, {
      kitId: sealKit.id,
      qty: 20,
      batch: 'VT-B2611',
      warehouse: 'RM-Store-C',
      issueDate: '2026-12-26',
    });

    // Production creates full-kit Job Card -> immediately Released
    state = erpService.switchUser(state, 'usr_prod');
    state = erpService.createJobCard(state, {
      orderId: ord.id,
      plannedQty: 10,
      startDate: '2026-12-26',
      endDate: '2026-12-28',
      machine: 'CNC-Turn-01',
      shift: 'Morning',
      operator: 'V. Deshmukh',
    });
    const jc = state.jobCards[0];
    expect(jc.isPartialKit).toBe(false);
    expect(jc.status).toBe('Released');

    // Record SFG Production: actual=10, rejected=1 => accepted=9, consumption = 25 KG + 20 NOS
    const ledgerCountBefore = state.stockLedger.length;
    state = erpService.recordSfgProduction(state, {
      jobCardId: jc.id,
      actual: 10,
      rejected: 1,
      scrap: 1.2,
      batch: 'SFG-TEST-01',
      date: '2026-12-26',
      operator: 'V. Deshmukh',
      qcStatus: 'Passed',
      warehouse: 'SFG-Floor-1',
      remarks: 'Clean batch',
    });

    const prod = state.sfgProduction[0];
    expect(prod.accepted).toBe(9);
    expect(prod.consumptionTotal).toBe(45); // 25 + 20
    expect(state.sfgStock[0].available).toBe(9);
    // 2 RM_CONSUME + 1 SFG_PRODUCED = 3 ledger entries added
    expect(state.stockLedger.length).toBe(ledgerCountBefore + 3);
  });

  it('records Actual SFG with custom RM quantities consumed and reconciles SFG stock & costing', () => {
    let state = createSeedData();
    state = erpService.switchUser(state, 'usr_prod');

    // Confirm Actual SFG on sfgp_4 (ORD-2026-0005, jc_5, initial actual=30, accepted=28, RM=75 KG + 60 NOS)
    // Suppose actual RM used was 78 KG SS316 + 62 NOS Viton, and actual SFG produced = 31 (rejected 1 -> accepted 30)
    state = erpService.recordActualSfg(state, {
      sfgProductionId: 'sfgp_4',
      jobCardId: 'jc_5',
      actualSfgQty: 31,
      rejectedSfgQty: 1,
      scrapQty: 3.5,
      batch: 'SFG-HS01-B02',
      date: '2026-12-26',
      operator: 'S. Jadhav',
      warehouse: 'SFG-Floor-1',
      remarks: 'Actual floor reconciliation verified',
      rmLines: [
        { rmItemId: 'itm_rm_ss316', actualQtyUsed: 78 },
        { rmItemId: 'itm_rm_seal', actualQtyUsed: 62 },
      ],
    });

    const act = state.actualSfg[0];
    expect(act.actualNo).toBe('ACT-2026-0004');
    expect(act.acceptedSfgQty).toBe(30);
    expect(act.totalRmQty).toBe(140); // 78 + 62
    expect(act.totalRmCost).toBe(78 * 420 + 62 * 45);
    // SFG stock sfgs_4 reconciled from 28 -> 30
    expect(state.sfgStock.find((s) => s.id === 'sfgs_4')?.available).toBe(30);
    // Kitting consumed reconciled: kit_10 (was 75 -> 78), kit_11 (was 60 -> 62)
    expect(state.kitting.find((k) => k.id === 'kit_10')?.consumed).toBe(78);
    expect(state.kitting.find((k) => k.id === 'kit_11')?.consumed).toBe(62);
  });

  it('supports Semi Finish (default), Finish Good, and Raw Material product types in Order creation', () => {
    let state = createSeedData();
    state = erpService.switchUser(state, 'usr_planner');

    // 1. Semi Finish order (SFG item linked via BOM)
    state = erpService.createOrder(state, {
      customer: 'Semi Finish Client',
      poNo: 'PO-SF-01',
      productType: 'Semi Finish',
      fgItemId: 'itm_sfg_shaft',
      bomId: 'bom_1',
      orderQty: 20,
      planningQty: 20,
      orderDate: '2026-12-26',
      deliveryDate: '2027-01-10',
      priority: 'Medium',
      status: 'Planned',
      remarks: '',
    });
    expect(state.orders[0].productType).toBe('Semi Finish');
    expect(state.orders[0].fgItemId).toBe('itm_fg_shaft');
    expect(state.kitting.filter((k) => k.orderId === state.orders[0].id)).toHaveLength(2);

    // 2. Finish Good order
    state = erpService.createOrder(state, {
      customer: 'Finish Good Client',
      poNo: 'PO-FG-01',
      productType: 'Finish Good',
      fgItemId: 'itm_fg_gear',
      bomId: 'bom_2',
      orderQty: 15,
      planningQty: 15,
      orderDate: '2026-12-26',
      deliveryDate: '2027-01-12',
      priority: 'High',
      status: 'Planned',
      remarks: '',
    });
    expect(state.orders[0].productType).toBe('Finish Good');
    expect(state.orders[0].fgItemId).toBe('itm_fg_gear');

    // 3. Raw Material order (direct 1:1 kitting)
    state = erpService.createOrder(state, {
      customer: 'Raw Material Client',
      poNo: 'PO-RM-01',
      productType: 'Raw Material',
      fgItemId: 'itm_rm_ss316',
      bomId: 'RM_DIRECT',
      orderQty: 40,
      planningQty: 40,
      orderDate: '2026-12-26',
      deliveryDate: '2027-01-15',
      priority: 'Low',
      status: 'Planned',
      remarks: '',
    });
    expect(state.orders[0].productType).toBe('Raw Material');
    expect(state.orders[0].bomRef).toBe('RM-DIRECT');
    const rmKits = state.kitting.filter((k) => k.orderId === state.orders[0].id);
    expect(rmKits).toHaveLength(1);
    expect(rmKits[0].required).toBe(40);
  });
});
