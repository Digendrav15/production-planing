import { describe, expect, it } from 'vitest';
import { createSeedData } from '../data/seedData';
import { erpService } from '../services/erpService';

describe('Phase 3: Job Work -> FG Receipt (QC Hold) -> Lab Test (Hold/Retest/Reject/Approve) -> FG Stock -> Sales Dispatch', () => {
  it('enforces SFG stock cap, no duplicate challans, and vendor pending calculation', () => {
    let state = createSeedData();
    state = erpService.switchUser(state, 'usr_store');

    // SFG stock sfgs_4 has 28 available
    expect(() =>
      erpService.createJobWorkDispatch(state, {
        sfgStockId: 'sfgs_4',
        jobCardId: 'jc_5',
        vendorId: 'vnd_1',
        dispatchQty: 30, // > 28 available!
        date: '2026-12-26',
        challan: 'CH-UNIQUE-01',
        expectedReturn: '2026-12-31',
        processingCharges: 9300,
      })
    ).toThrow(/cannot exceed SFG stock/);

    // Duplicate outward challan blocked
    expect(() =>
      erpService.createJobWorkDispatch(state, {
        sfgStockId: 'sfgs_4',
        jobCardId: 'jc_5',
        vendorId: 'vnd_1',
        dispatchQty: 20,
        date: '2026-12-26',
        challan: 'CH-2026-0001', // duplicate!
        expectedReturn: '2026-12-31',
        processingCharges: 6200,
      })
    ).toThrow(/Duplicate challan/);

    // Valid dispatch of 20 with transport & loading slip details
    state = erpService.createJobWorkDispatch(state, {
      sfgStockId: 'sfgs_4',
      jobCardId: 'jc_5',
      vendorId: 'vnd_1',
      dispatchQty: 20,
      date: '2026-12-26',
      challan: 'CH-2026-0099',
      expectedReturn: '2026-12-31',
      processingCharges: 6200,
      loadingSlip: 'LS-0099.pdf',
      vehicleNumber: 'MH-14-HG-4512',
      transporterName: 'Shree Sai Logistics',
      driverName: 'Rajesh Yadav',
      driverContact: '+91-98231-44510',
    });
    const jw = state.jobWorks[0];
    expect(jw.vendorPending).toBe(20);
    expect(jw.loadingSlip).toBe('LS-0099.pdf');
    expect(jw.vehicleNumber).toBe('MH-14-HG-4512');
    expect(jw.transporterName).toBe('Shree Sai Logistics');
    expect(jw.driverName).toBe('Rajesh Yadav');
    expect(jw.driverContact).toBe('+91-98231-44510');
    expect(state.sfgStock.find((s) => s.id === 'sfgs_4')?.available).toBe(8);

    // Receive FG (18 received, 1 scrap, expected 20 -> short=2, vendorPending = 20 - 18 - 1 = 1)
    state = erpService.createFgReceipt(state, {
      jobWorkId: jw.id,
      fgItemId: 'itm_fg_shaft',
      expected: 20,
      received: 18,
      vendorScrap: 1,
      vendorChallan: 'APX-CH-990',
      date: '2026-12-28',
      location: 'QC-Hold-Bay-1',
    });

    const receipt = state.fgReceipts[0];
    expect(receipt.sfgCode).toBe('SFG-HS-01');
    expect(receipt.fgCode).toBe('FG-HS-100');
    expect(receipt.qcStatus).toBe('QC Hold');
    expect(receipt.accepted).toBe(0);
    expect(receipt.short).toBe(2);
    expect(receipt.excess).toBe(0);
    expect(state.jobWorks.find((j) => j.id === jw.id)?.vendorPending).toBe(1);

    // Duplicate vendor challan blocked
    expect(() =>
      erpService.createFgReceipt(state, {
        jobWorkId: jw.id,
        expected: 1,
        received: 1,
        vendorScrap: 0,
        vendorChallan: 'APX-CH-990',
        date: '2026-12-29',
        location: 'QC-Hold-Bay-1',
      })
    ).toThrow(/Duplicate vendor challan/);
  });

  it('keeps FG in QC Hold until mandatory Lab Test Pass + Approval, handles Quality Hold -> Retest -> Approve & Dispatch', () => {
    let state = createSeedData();
    // lab_2 is currently on Quality Hold (fgr_2, 76 pcs)
    state = erpService.switchUser(state, 'usr_qc');

    const fgStockCountBefore = state.fgStock.length;

    // Cannot approve while mandatory parameter is failing
    expect(() =>
      erpService.approveLabTest(state, { testId: 'lab_2' })
    ).toThrow(/mandatory parameters failed/);

    // Trigger Retest
    state = erpService.retestLabTest(state, 'lab_2', 'Vendor re-carburized lot');
    expect(state.labTests.find((t) => t.id === 'lab_2')?.status).toBe('Retest');
    expect(state.labTests.find((t) => t.id === 'lab_2')?.attemptNo).toBe(2);

    // Submit passing measurements
    const retest = state.labTests.find((t) => t.id === 'lab_2')!;
    const updatedParams = retest.parameters.map((p) => {
      if (p.name === 'Effective Case Depth') return { ...p, actual: '0.95' };
      if (p.name === 'Surface Hardness') return { ...p, actual: '60.0' };
      return p;
    });
    state = erpService.saveLabTest(state, {
      testId: retest.id,
      receiptId: retest.receiptId,
      sampleQty: retest.sampleQty,
      sampleDate: retest.sampleDate,
      testDate: '2026-12-26',
      technician: 'Dr. Kavita Sharma',
      parameters: updatedParams,
      attachment: 'RETEST-PASS.pdf',
      remarks: 'Rework passed',
    });

    // Still not in FG stock until explicit Approval!
    expect(state.fgStock.length).toBe(fgStockCountBefore);

    // Approve -> moves 76 pcs to Approved FG Stock
    state = erpService.approveLabTest(state, {
      testId: retest.id,
      approvedBy: 'Dr. Kavita Sharma',
      approvalDate: '2026-12-26',
      fgLocation: 'FG-Approved-WH',
    });

    expect(state.labTests.find((t) => t.id === 'lab_2')?.status).toBe('Passed');
    expect(state.fgReceipts.find((r) => r.id === 'fgr_2')?.accepted).toBe(76);
    expect(state.fgStock.length).toBe(fgStockCountBefore + 1);
    const newFg = state.fgStock[0];
    expect(newFg.approved).toBe(76);
    expect(newFg.available).toBe(76);

    // Store reserves 16 and dispatches 60 -> available = 0, then tries negative dispatch
    state = erpService.switchUser(state, 'usr_store');
    state = erpService.reserveFgStock(state, newFg.id, 16);
    expect(state.fgStock.find((f) => f.id === newFg.id)?.available).toBe(60);

    // Dispatching 65 from available (60) must fail
    expect(() =>
      erpService.dispatchFgSales(state, {
        fgStockId: newFg.id,
        qty: 65,
        useReserved: false,
        customer: 'Dana Graziano Drives',
        invoiceNo: 'INV-900',
        vehicleNo: 'MH-12-XX-1111',
        dispatchDate: '2026-12-26',
        remarks: '',
      })
    ).toThrow(/No negative stock/);

    state = erpService.dispatchFgSales(state, {
      fgStockId: newFg.id,
      qty: 60,
      useReserved: false,
      customer: 'Dana Graziano Drives',
      invoiceNo: 'INV-900',
      vehicleNo: 'MH-12-XX-1111',
      dispatchDate: '2026-12-26',
      remarks: 'Tranche 1',
    });
    const updatedFg = state.fgStock.find((f) => f.id === newFg.id)!;
    expect(updatedFg.available).toBe(0);
    expect(updatedFg.reserved).toBe(16);
    expect(updatedFg.dispatched).toBe(60);
  });

  it('handles quick Lab Test decision form (Hold -> Pass -> FG Stock, and Fail -> Rejected)', () => {
    let state = createSeedData();
    state = erpService.switchUser(state, 'usr_qc');

    const fgCountBefore = state.fgStock.length;

    // 1. Hold on queued receipt fgr_3
    state = erpService.recordLabResult(state, {
      receiptId: 'fgr_3',
      testDate: '2026-12-26',
      testedBy: 'Dr. Kavita Sharma',
      status: 'Hold',
      remarks: 'Awaiting thickness re-check',
    });
    const createdLab = state.labTests[0];
    expect(createdLab.status).toBe('Quality Hold');
    expect(state.fgReceipts.find((r) => r.id === 'fgr_3')?.qcStatus).toBe('Quality Hold');
    expect(state.fgStock.length).toBe(fgCountBefore);

    // 2. Update same test to Pass -> approves & moves batch to FG Stock
    state = erpService.recordLabResult(state, {
      testId: createdLab.id,
      receiptId: 'fgr_3',
      testDate: '2026-12-26',
      testedBy: 'Dr. Kavita Sharma',
      status: 'Pass',
      remarks: 'Verified and cleared',
    });
    expect(state.labTests.find((t) => t.id === createdLab.id)?.status).toBe('Passed');
    expect(state.fgReceipts.find((r) => r.id === 'fgr_3')?.qcStatus).toBe('Passed');
    expect(state.fgStock.length).toBe(fgCountBefore + 1);

    // 3. Fail on lab_2 -> marks Rejected without moving to FG Stock
    state = erpService.recordLabResult(state, {
      testId: 'lab_2',
      receiptId: 'fgr_2',
      testDate: '2026-12-26',
      testedBy: 'Dr. Kavita Sharma',
      status: 'Fail',
      remarks: 'Batch rejected after hardness failure',
    });
    expect(state.labTests.find((t) => t.id === 'lab_2')?.status).toBe('Rejected');
    expect(state.fgReceipts.find((r) => r.id === 'fgr_2')?.qcStatus).toBe('Rejected');
    expect(state.fgStock.length).toBe(fgCountBefore + 1);
  });
});
