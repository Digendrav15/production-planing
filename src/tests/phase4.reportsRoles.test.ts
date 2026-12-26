import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { createSeedData } from '../data/seedData';
import { erpService } from '../services/erpService';
import { REPORT_DEFINITIONS } from '../services/reportBuilders';

describe('Phase 4: 15 Reports, Excel Workbook Generation, and Strict Role Isolation', () => {
  it('builds all 15 required ERP reports with valid rows and generates XLSX workbooks', () => {
    const seed = createSeedData();
    expect(REPORT_DEFINITIONS).toHaveLength(15);

    const expectedReportTitles = [
      'Production Order',
      'BOM & Material Requirement',
      'RM Consumption',
      'Full Kitting',
      'Job Card',
      'SFG Production',
      'SFG Stock',
      'Vendor Material Ledger',
      'Job Work',
      'FG Receipt',
      'Lab Test',
      'Rejection & Scrap',
      'Production Variance',
      'FG Inventory',
      'Order Completion',
    ];
    expect(REPORT_DEFINITIONS.map((r) => r.title)).toEqual(expectedReportTitles);

    for (const rep of REPORT_DEFINITIONS) {
      const built = rep.buildRows(seed);
      expect(built.length).toBeGreaterThan(0);

      // Verify SheetJS workbook construction for every report
      const jsonRows = built.map((b) => {
        const obj: Record<string, string | number> = {};
        for (const c of rep.columns) obj[c.header] = c.accessor(b.row);
        return obj;
      });
      const ws = XLSX.utils.json_to_sheet(jsonRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Report');
      const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
      expect(out.byteLength).toBeGreaterThan(100);
    }
  });

  it('strictly blocks each role from editing outside its assigned modules', () => {
    let state = createSeedData();

    // Planner cannot issue kitting, create job cards, or approve lab tests
    state = erpService.switchUser(state, 'usr_planner');
    expect(() =>
      erpService.issueKittingMaterial(state, {
        kitId: 'kit_12',
        qty: 10,
        batch: 'B1',
        warehouse: 'RM-Bay-B',
        issueDate: '2026-12-26',
      })
    ).toThrow(/Permission denied/);

    // Store cannot create orders or approve lab tests
    state = erpService.switchUser(state, 'usr_store');
    expect(() =>
      erpService.createOrder(state, {
        customer: 'X',
        poNo: 'PO-X',
        fgItemId: 'itm_fg_shaft',
        bomId: 'bom_1',
        orderQty: 10,
        planningQty: 10,
        orderDate: '2026-12-26',
        deliveryDate: '2027-01-01',
        priority: 'Low',
        status: 'Planned',
        remarks: '',
      })
    ).toThrow(/Permission denied/);
    expect(() => erpService.rejectLabTest(state, 'lab_2', 'No')).toThrow(
      /Permission denied/
    );

    // Production cannot dispatch Job Work or manage Users
    state = erpService.switchUser(state, 'usr_prod');
    expect(() =>
      erpService.createJobWorkDispatch(state, {
        sfgStockId: 'sfgs_4',
        jobCardId: 'jc_5',
        vendorId: 'vnd_1',
        dispatchQty: 5,
        date: '2026-12-26',
        challan: 'CH-TEST',
        expectedReturn: '2026-12-30',
        processingCharges: 1000,
      })
    ).toThrow(/Permission denied/);

    expect(() =>
      erpService.upsertUser(state, {
        name: 'Rogue',
        email: 'r@x.com',
        role: 'Admin',
        department: 'IT',
        active: true,
      })
    ).toThrow(/Permission denied/);

    // QC cannot adjust RM stock or record SFG production
    state = erpService.switchUser(state, 'usr_qc');
    expect(() =>
      erpService.adjustRmStock(state, {
        rmStockId: 'rms_1',
        qtyDelta: 50,
        batch: 'B',
        warehouse: 'RM-Bay-A',
        movementType: 'RM_GRN_IN',
        referenceNo: 'GRN-1',
        remarks: 'Test',
      })
    ).toThrow(/Permission denied/);
  });

  it('manages unified Master records (Items, RM->SFG->FG BOM, Customers, Suppliers, Transporters) and blocks unauthorized roles', () => {
    let state = createSeedData();
    state = erpService.switchUser(state, 'usr_planner');

    // Add RM, SFG, FG items
    state = erpService.upsertItem(state, {
      code: 'RM-TI-01',
      name: 'Titanium Rod 20mm',
      type: 'RM',
      sku: 'SKU-RM-901',
      category: 'Titanium',
      uom: 'KG',
      standardCost: 1200,
      reorderLevel: 50,
      warehouse: 'RM-Bay-A',
      openingStock: 300,
      hsnCode: '8108',
      specs: 'Grade 5',
      active: true,
    });
    const rmId = state.items[0].id;
    expect(state.rmStock.find((r) => r.rmItemId === rmId)?.stock).toBe(300);

    state = erpService.upsertItem(state, {
      code: 'SFG-TI-01',
      name: 'Titanium Shaft Rough',
      type: 'SFG',
      sku: 'SKU-SFG-901',
      category: 'Machined SFG',
      uom: 'NOS',
      standardCost: 1800,
      reorderLevel: 20,
      warehouse: 'SFG-Floor-1',
      hsnCode: '8483',
      specs: 'Turned',
      active: true,
    });
    const sfgId = state.items[0].id;

    state = erpService.upsertItem(state, {
      code: 'FG-TI-01',
      name: 'Titanium Shaft Ground',
      type: 'FG',
      sku: 'VRY-TI-901',
      category: 'Drives',
      uom: 'NOS',
      standardCost: 2600,
      reorderLevel: 10,
      warehouse: 'FG-Approved-WH',
      hsnCode: '8483',
      specs: 'Finished',
      active: true,
    });
    const fgId = state.items[0].id;

    // Link [RM -> SFG -> FG] in BOM Master
    state = erpService.upsertBom(state, {
      sfgItemId: sfgId,
      fgItemId: fgId,
      version: 'Rev 1.0',
      effectiveDate: '2026-12-26',
      status: 'Active',
      remarks: 'Titanium route',
      lines: [{ rmItemId: rmId, qtyPerUnit: 1.5, scrapPercent: 2 }],
    });
    expect(state.boms[0].bomCode).toBe('BOM-2026-0005');
    expect(state.boms[0].sfgItemId).toBe(sfgId);
    expect(state.boms[0].fgItemId).toBe(fgId);

    // Add Customer & Transporter Masters
    state = erpService.upsertCustomer(state, {
      name: 'Bharat Aerospace Ltd.',
      contactPerson: 'S. Nair',
      phone: '+91-98220-12345',
      email: 'ops@bharataero.in',
      gstin: '27AAACB9999A1Z1',
      address: 'Pune MIDC',
      status: 'Active',
    });
    expect(state.customers[0].code).toBe('CUS-2026-0007');

    state = erpService.upsertTransporter(state, {
      name: 'Sahyadri Heavy Transport',
      contactPerson: 'M. Shinde',
      phone: '+91-98900-55555',
      vehicleTypes: 'Eicher 17ft',
      gstin: '27AAACS4444K1Z3',
      status: 'Active',
    });
    expect(state.transporters[0].code).toBe('TRN-2026-0004');

    // Store role blocked from Master edits
    state = erpService.switchUser(state, 'usr_store');
    expect(() =>
      erpService.upsertCustomer(state, {
        name: 'Blocked Customer',
        contactPerson: '',
        phone: '',
        email: '',
        gstin: '',
        address: '',
        status: 'Active',
      })
    ).toThrow(/Permission denied/);
  });
});
