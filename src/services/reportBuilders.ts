import {
  buildRmStockLookup,
  calcFreeStock,
  calcKittingShortage,
  calcOrderCost,
  calcOrderProgressPercent,
  evaluateLabParametersSummary,
} from './calculations';
import { ExcelColumn } from './excelExport';
import { ErpDataState } from '../types/erp';

export type ReportKey =
  | 'production_order'
  | 'bom_material_req'
  | 'rm_consumption'
  | 'full_kitting'
  | 'job_card'
  | 'sfg_production'
  | 'sfg_stock'
  | 'vendor_material_ledger'
  | 'job_work'
  | 'fg_receipt'
  | 'lab_test'
  | 'rejection_scrap'
  | 'production_variance'
  | 'fg_inventory'
  | 'order_completion';

export interface ReportDefinition {
  key: ReportKey;
  title: string;
  description: string;
  columns: ExcelColumn<Record<string, string | number>>[];
  buildRows: (state: ErpDataState) => Array<{
    date: string;
    status: string;
    row: Record<string, string | number>;
  }>;
}

export const REPORT_DEFINITIONS: ReportDefinition[] = [
  {
    key: 'production_order',
    title: 'Production Order',
    description: 'Customer orders with SKU, BOM reference, planned quantities, and schedule.',
    columns: [
      { header: 'Order No', accessor: (r) => r.orderNo },
      { header: 'Customer', accessor: (r) => r.customer },
      { header: 'PO No', accessor: (r) => r.poNo },
      { header: 'Product', accessor: (r) => r.product },
      { header: 'SKU', accessor: (r) => r.sku },
      { header: 'BOM Ref', accessor: (r) => r.bomRef },
      { header: 'Order Qty', accessor: (r) => r.orderQty },
      { header: 'Planning Qty', accessor: (r) => r.planningQty },
      { header: 'Order Date', accessor: (r) => r.orderDate },
      { header: 'Delivery Date', accessor: (r) => r.deliveryDate },
      { header: 'Priority', accessor: (r) => r.priority },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) =>
      state.orders.map((o) => ({
        date: o.orderDate,
        status: o.status,
        row: {
          orderNo: o.orderNo,
          customer: o.customer,
          poNo: o.poNo,
          product: o.product,
          sku: o.sku,
          bomRef: o.bomRef,
          orderQty: o.orderQty,
          planningQty: o.planningQty,
          orderDate: o.orderDate,
          deliveryDate: o.deliveryDate,
          priority: o.priority,
          status: o.status,
        },
      })),
  },
  {
    key: 'bom_material_req',
    title: 'BOM & Material Requirement',
    description: 'Exploded BOM raw material requirement against active orders and free stock.',
    columns: [
      { header: 'Order No', accessor: (r) => r.orderNo },
      { header: 'BOM Ref', accessor: (r) => r.bomRef },
      { header: 'RM Code', accessor: (r) => r.rmCode },
      { header: 'Material', accessor: (r) => r.rmName },
      { header: 'Plan Qty', accessor: (r) => r.planningQty },
      { header: 'BOM Qty/Unit', accessor: (r) => r.qtyPerUnit },
      { header: 'Total Required', accessor: (r) => r.totalRequired },
      { header: 'Free Stock', accessor: (r) => r.freeStock },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) => {
      const rmById = buildRmStockLookup(state.rmStock);
      const rows: Array<{ date: string; status: string; row: Record<string, string | number> }> = [];
      for (const o of state.orders) {
        const bom = state.boms.find((b) => b.id === o.bomId);
        if (!bom) continue;
        for (const l of bom.lines) {
          const rm = rmById[l.rmItemId];
          const free = rm ? calcFreeStock(rm.stock, rm.reserved) : 0;
          const req = Number((o.planningQty * l.qtyPerUnit).toFixed(4));
          rows.push({
            date: o.orderDate,
            status: free >= req ? 'Sufficient' : 'Shortage',
            row: {
              orderNo: o.orderNo,
              bomRef: bom.bomCode,
              rmCode: l.rmCode,
              rmName: l.rmName,
              planningQty: o.planningQty,
              qtyPerUnit: l.qtyPerUnit,
              totalRequired: req,
              freeStock: free,
              status: free >= req ? 'Sufficient' : 'Shortage',
            },
          });
        }
      }
      return rows;
    },
  },
  {
    key: 'rm_consumption',
    title: 'RM Consumption',
    description: 'Actual raw material consumed in SFG production with cost valuation.',
    columns: [
      { header: 'Entry No', accessor: (r) => r.entryNo },
      { header: 'Date', accessor: (r) => r.date },
      { header: 'Order No', accessor: (r) => r.orderNo },
      { header: 'Job Card', accessor: (r) => r.jobCardNo },
      { header: 'RM Code', accessor: (r) => r.rmCode },
      { header: 'Material', accessor: (r) => r.rmName },
      { header: 'Consumed Qty', accessor: (r) => r.qty },
      { header: 'UOM', accessor: (r) => r.uom },
      { header: 'Rate (INR)', accessor: (r) => r.rate },
      { header: 'Cost (INR)', accessor: (r) => r.cost },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) => {
      const out: Array<{ date: string; status: string; row: Record<string, string | number> }> = [];
      for (const p of state.sfgProduction) {
        for (const l of p.consumptionLines) {
          out.push({
            date: p.date,
            status: p.qcStatus,
            row: {
              entryNo: p.entryNo,
              date: p.date,
              orderNo: p.orderNo,
              jobCardNo: p.jobCardNo,
              rmCode: l.rmCode,
              rmName: l.rmName,
              qty: l.qty,
              uom: l.uom,
              rate: l.rate,
              cost: l.cost,
              status: p.qcStatus,
            },
          });
        }
      }
      return out;
    },
  },
  {
    key: 'full_kitting',
    title: 'Full Kitting',
    description: 'Material kitting status, reservations, issues, and shortages per order.',
    columns: [
      { header: 'Kit No', accessor: (r) => r.kitNo },
      { header: 'Order No', accessor: (r) => r.orderNo },
      { header: 'Material', accessor: (r) => r.materialName },
      { header: 'Required', accessor: (r) => r.required },
      { header: 'Available Free', accessor: (r) => r.available },
      { header: 'Reserved', accessor: (r) => r.reserved },
      { header: 'Shortage', accessor: (r) => r.shortage },
      { header: 'Issued', accessor: (r) => r.issued },
      { header: 'Issue Date', accessor: (r) => r.issueDate },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) => {
      const rmById = buildRmStockLookup(state.rmStock);
      return state.kitting.map((k) => {
        const rm = rmById[k.rmItemId];
        const free = rm ? calcFreeStock(rm.stock, rm.reserved) : 0;
        const shortage = calcKittingShortage(k.required, k.issued, k.reserved, free);
        return {
          date: k.issueDate || state.orders.find((o) => o.id === k.orderId)?.orderDate || '',
          status: k.kitStatus,
          row: {
            kitNo: k.kitNo,
            orderNo: k.orderNo,
            materialName: `${k.materialCode} — ${k.materialName}`,
            required: k.required,
            available: free,
            reserved: k.reserved,
            shortage,
            issued: k.issued,
            issueDate: k.issueDate || '-',
            status: k.kitStatus,
          },
        };
      });
    },
  },
  {
    key: 'job_card',
    title: 'Job Card',
    description: 'SFG floor job cards, machines, operators, partial-kit approvals, and status.',
    columns: [
      { header: 'Job Card No', accessor: (r) => r.jobCardNo },
      { header: 'Order', accessor: (r) => r.orderNo },
      { header: 'Kit', accessor: (r) => r.kitNo },
      { header: 'SFG Code', accessor: (r) => r.sfgCode },
      { header: 'Planned Qty', accessor: (r) => r.plannedQty },
      { header: 'Machine', accessor: (r) => r.machine },
      { header: 'Operator', accessor: (r) => r.operator },
      { header: 'Start Date', accessor: (r) => r.startDate },
      { header: 'End Date', accessor: (r) => r.endDate },
      { header: 'Partial Kit', accessor: (r) => r.partialKit },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) =>
      state.jobCards.map((jc) => ({
        date: jc.startDate,
        status: jc.status,
        row: {
          jobCardNo: jc.jobCardNo,
          orderNo: jc.orderNo,
          kitNo: jc.kitNo,
          sfgCode: jc.sfgCode,
          plannedQty: jc.plannedQty,
          machine: jc.machine,
          operator: jc.operator,
          startDate: jc.startDate,
          endDate: jc.endDate,
          partialKit: jc.isPartialKit ? 'Yes' : 'No',
          status: jc.status,
        },
      })),
  },
  {
    key: 'sfg_production',
    title: 'SFG Production',
    description: 'In-house SFG output, accepted vs rejected quantities, scrap, and batches.',
    columns: [
      { header: 'Entry No', accessor: (r) => r.entryNo },
      { header: 'Date', accessor: (r) => r.date },
      { header: 'Job Card', accessor: (r) => r.jobCardNo },
      { header: 'SFG Code', accessor: (r) => r.sfgCode },
      { header: 'Planned', accessor: (r) => r.planned },
      { header: 'Actual', accessor: (r) => r.actual },
      { header: 'Accepted', accessor: (r) => r.accepted },
      { header: 'Rejected', accessor: (r) => r.rejected },
      { header: 'Scrap', accessor: (r) => r.scrap },
      { header: 'Batch', accessor: (r) => r.batch },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) =>
      state.sfgProduction.map((p) => ({
        date: p.date,
        status: p.qcStatus,
        row: {
          entryNo: p.entryNo,
          date: p.date,
          jobCardNo: p.jobCardNo,
          sfgCode: p.sfgCode,
          planned: p.planned,
          actual: p.actual,
          accepted: p.accepted,
          rejected: p.rejected,
          scrap: p.scrap,
          batch: p.batch,
          status: p.qcStatus,
        },
      })),
  },
  {
    key: 'sfg_stock',
    title: 'SFG Stock',
    description: 'Current semi-finished goods stock per batch ready for outside job work.',
    columns: [
      { header: 'SFG Code', accessor: (r) => r.code },
      { header: 'SFG Name', accessor: (r) => r.name },
      { header: 'Batch', accessor: (r) => r.batch },
      { header: 'Order No', accessor: (r) => r.orderNo },
      { header: 'Warehouse', accessor: (r) => r.warehouse },
      { header: 'Produced', accessor: (r) => r.produced },
      { header: 'Dispatched', accessor: (r) => r.dispatched },
      { header: 'Available', accessor: (r) => r.available },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) =>
      state.sfgStock.map((s) => ({
        date: s.lastUpdated.slice(0, 10),
        status: s.available > 0 ? 'Available' : 'Dispatched',
        row: {
          code: s.code,
          name: s.name,
          batch: s.batch,
          orderNo: s.orderNo,
          warehouse: s.warehouse,
          produced: s.produced,
          dispatched: s.dispatched,
          available: s.available,
          status: s.available > 0 ? 'Available' : 'Dispatched',
        },
      })),
  },
  {
    key: 'vendor_material_ledger',
    title: 'Vendor Material Ledger',
    description: 'Subcontractor accountability: SFG issued vs FG received vs scrap vs pending.',
    columns: [
      { header: 'Vendor', accessor: (r) => r.vendorName },
      { header: 'JW No', accessor: (r) => r.jobWorkNo },
      { header: 'Challan', accessor: (r) => r.challan },
      { header: 'Date', accessor: (r) => r.date },
      { header: 'SFG -> FG', accessor: (r) => r.codes },
      { header: 'Dispatched', accessor: (r) => r.dispatchQty },
      { header: 'Received', accessor: (r) => r.receivedQty },
      { header: 'Vendor Scrap', accessor: (r) => r.vendorScrapQty },
      { header: 'Pending', accessor: (r) => r.vendorPending },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) =>
      state.jobWorks.map((jw) => ({
        date: jw.date,
        status: jw.status,
        row: {
          vendorName: jw.vendorName,
          jobWorkNo: jw.jobWorkNo,
          challan: jw.challan,
          date: jw.date,
          codes: `${jw.sfgCode} -> ${jw.fgCode}`,
          dispatchQty: jw.dispatchQty,
          receivedQty: jw.receivedQty,
          vendorScrapQty: jw.vendorScrapQty,
          vendorPending: jw.vendorPending,
          status: jw.status,
        },
      })),
  },
  {
    key: 'job_work',
    title: 'Job Work',
    description: 'Outside job work dispatches, expected return dates, and processing charges.',
    columns: [
      { header: 'JW No', accessor: (r) => r.jobWorkNo },
      { header: 'Order', accessor: (r) => r.orderNo },
      { header: 'Vendor', accessor: (r) => r.vendorName },
      { header: 'Challan', accessor: (r) => r.challan },
      { header: 'Batch', accessor: (r) => r.batch },
      { header: 'Dispatch Date', accessor: (r) => r.date },
      { header: 'Expected Return', accessor: (r) => r.expectedReturn },
      { header: 'Dispatch Qty', accessor: (r) => r.dispatchQty },
      { header: 'Pending', accessor: (r) => r.vendorPending },
      { header: 'Charges (INR)', accessor: (r) => r.processingCharges },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) =>
      state.jobWorks.map((jw) => ({
        date: jw.date,
        status: jw.status,
        row: {
          jobWorkNo: jw.jobWorkNo,
          orderNo: jw.orderNo,
          vendorName: jw.vendorName,
          challan: jw.challan,
          batch: jw.batch,
          date: jw.date,
          expectedReturn: jw.expectedReturn,
          dispatchQty: jw.dispatchQty,
          vendorPending: jw.vendorPending,
          processingCharges: jw.processingCharges,
          status: jw.status,
        },
      })),
  },
  {
    key: 'fg_receipt',
    title: 'FG Receipt',
    description: 'Vendor FG inward receipts with short/excess variance and QC status.',
    columns: [
      { header: 'Receipt No', accessor: (r) => r.receiptNo },
      { header: 'JW No', accessor: (r) => r.jobWorkNo },
      { header: 'Vendor', accessor: (r) => r.vendorName },
      { header: 'Vendor Challan', accessor: (r) => r.vendorChallan },
      { header: 'Date', accessor: (r) => r.date },
      { header: 'Expected', accessor: (r) => r.expected },
      { header: 'Received', accessor: (r) => r.received },
      { header: 'Accepted', accessor: (r) => r.accepted },
      { header: 'Rejected', accessor: (r) => r.rejected },
      { header: 'Short', accessor: (r) => r.short },
      { header: 'Excess', accessor: (r) => r.excess },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) =>
      state.fgReceipts.map((rec) => ({
        date: rec.date,
        status: rec.qcStatus,
        row: {
          receiptNo: rec.receiptNo,
          jobWorkNo: rec.jobWorkNo,
          vendorName: rec.vendorName,
          vendorChallan: rec.vendorChallan,
          date: rec.date,
          expected: rec.expected,
          received: rec.received,
          accepted: rec.accepted,
          rejected: rec.rejected,
          short: rec.short,
          excess: rec.excess,
          status: rec.qcStatus,
        },
      })),
  },
  {
    key: 'lab_test',
    title: 'Lab Test',
    description: 'Laboratory inspection results, mandatory parameter checks, and approvals.',
    columns: [
      { header: 'Test No', accessor: (r) => r.testNo },
      { header: 'Receipt', accessor: (r) => r.receiptNo },
      { header: 'Order', accessor: (r) => r.orderNo },
      { header: 'Product', accessor: (r) => r.product },
      { header: 'Batch', accessor: (r) => r.batch },
      { header: 'Test Date', accessor: (r) => r.testDate },
      { header: 'Technician', accessor: (r) => r.technician },
      { header: 'Passed Params', accessor: (r) => r.passedCount },
      { header: 'Failed Params', accessor: (r) => r.failedCount },
      { header: 'Approved By', accessor: (r) => r.approvedBy },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) =>
      state.labTests.map((t) => {
        const sum = evaluateLabParametersSummary(t.parameters);
        return {
          date: t.testDate,
          status: t.status,
          row: {
            testNo: t.testNo,
            receiptNo: t.receiptNo,
            orderNo: t.orderNo,
            product: t.product,
            batch: t.batch,
            testDate: t.testDate,
            technician: t.technician,
            passedCount: sum.passedCount,
            failedCount: sum.failedCount,
            approvedBy: t.approvedBy || '-',
            status: t.status,
          },
        };
      }),
  },
  {
    key: 'rejection_scrap',
    title: 'Rejection & Scrap',
    description: 'Consolidated rejections and scrap across SFG floor, outside vendors, and Lab QC.',
    columns: [
      { header: 'Source', accessor: (r) => r.source },
      { header: 'Document No', accessor: (r) => r.docNo },
      { header: 'Date', accessor: (r) => r.date },
      { header: 'Order', accessor: (r) => r.orderNo },
      { header: 'Item / Batch', accessor: (r) => r.itemBatch },
      { header: 'Rejected Qty', accessor: (r) => r.rejectedQty },
      { header: 'Scrap Qty', accessor: (r) => r.scrapQty },
      { header: 'Remarks', accessor: (r) => r.remarks },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) => {
      const rows: Array<{ date: string; status: string; row: Record<string, string | number> }> = [];
      for (const p of state.sfgProduction) {
        if (p.rejected > 0 || p.scrap > 0) {
          rows.push({
            date: p.date,
            status: p.qcStatus,
            row: {
              source: 'SFG Production',
              docNo: p.entryNo,
              date: p.date,
              orderNo: p.orderNo,
              itemBatch: `${p.sfgCode} (${p.batch})`,
              rejectedQty: p.rejected,
              scrapQty: p.scrap,
              remarks: p.remarks || '-',
              status: p.qcStatus,
            },
          });
        }
      }
      for (const r of state.fgReceipts) {
        if (r.rejected > 0 || r.vendorScrap > 0) {
          rows.push({
            date: r.date,
            status: r.qcStatus,
            row: {
              source: 'Vendor / FG Receipt',
              docNo: r.receiptNo,
              date: r.date,
              orderNo: r.orderNo,
              itemBatch: `${r.fgCode} (${r.batch})`,
              rejectedQty: r.rejected,
              scrapQty: r.vendorScrap,
              remarks: r.remarks || '-',
              status: r.qcStatus,
            },
          });
        }
      }
      return rows;
    },
  },
  {
    key: 'production_variance',
    title: 'Production Variance',
    description: 'Order planned qty vs SFG accepted vs FG approved and cost variance vs standard BOM.',
    columns: [
      { header: 'Order No', accessor: (r) => r.orderNo },
      { header: 'Product', accessor: (r) => r.product },
      { header: 'Order Date', accessor: (r) => r.orderDate },
      { header: 'Plan Qty', accessor: (r) => r.planningQty },
      { header: 'SFG Accepted', accessor: (r) => r.sfgAccepted },
      { header: 'FG Approved', accessor: (r) => r.fgApproved },
      { header: 'Qty Variance', accessor: (r) => r.qtyVariance },
      { header: 'Actual Order Cost', accessor: (r) => r.actualCost },
      { header: 'Std RM Cost', accessor: (r) => r.stdCost },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) =>
      state.orders.map((o) => {
        const sfgAccepted = state.sfgProduction
          .filter((p) => p.orderId === o.id)
          .reduce((s, p) => s + p.accepted, 0);
        const cost = calcOrderCost(o, state);
        return {
          date: o.orderDate,
          status: o.status,
          row: {
            orderNo: o.orderNo,
            product: o.product,
            orderDate: o.orderDate,
            planningQty: o.planningQty,
            sfgAccepted,
            fgApproved: cost.acceptedFgQty,
            qtyVariance: cost.acceptedFgQty - o.planningQty,
            actualCost: cost.totalOrderCost,
            stdCost: cost.standardBomCost,
            status: o.status,
          },
        };
      }),
  },
  {
    key: 'fg_inventory',
    title: 'FG Inventory',
    description: 'Approved Finished Goods inventory balances (Approved, Reserved, Dispatched, Available).',
    columns: [
      { header: 'FG Code', accessor: (r) => r.code },
      { header: 'Product Name', accessor: (r) => r.name },
      { header: 'Batch', accessor: (r) => r.batch },
      { header: 'Order No', accessor: (r) => r.orderNo },
      { header: 'Lab Ref', accessor: (r) => r.labRef },
      { header: 'Approved', accessor: (r) => r.approved },
      { header: 'Reserved', accessor: (r) => r.reserved },
      { header: 'Dispatched', accessor: (r) => r.dispatched },
      { header: 'Available', accessor: (r) => r.available },
      { header: 'Location', accessor: (r) => r.location },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) =>
      state.fgStock.map((f) => ({
        date: f.lastUpdated.slice(0, 10),
        status: f.status,
        row: {
          code: f.code,
          name: f.name,
          batch: f.batch,
          orderNo: f.orderNo,
          labRef: f.labRef,
          approved: f.approved,
          reserved: f.reserved,
          dispatched: f.dispatched,
          available: f.available,
          location: f.location,
          status: f.status,
        },
      })),
  },
  {
    key: 'order_completion',
    title: 'Order Completion',
    description: 'End-to-end fulfillment percentage, dispatched quantities, and delivery adherence.',
    columns: [
      { header: 'Order No', accessor: (r) => r.orderNo },
      { header: 'Customer', accessor: (r) => r.customer },
      { header: 'Order Date', accessor: (r) => r.orderDate },
      { header: 'Delivery Date', accessor: (r) => r.deliveryDate },
      { header: 'Plan Qty', accessor: (r) => r.planningQty },
      { header: 'Dispatched Qty', accessor: (r) => r.dispatchedQty },
      { header: 'Stage', accessor: (r) => r.stage },
      { header: 'Completion %', accessor: (r) => r.percent },
      { header: 'Status', accessor: (r) => r.status },
    ],
    buildRows: (state) =>
      state.orders.map((o) => {
        const prog = calcOrderProgressPercent(o, state);
        const dispatchedQty = state.salesDispatches
          .filter((d) => d.orderId === o.id)
          .reduce((s, d) => s + d.qty, 0);
        return {
          date: o.orderDate,
          status: o.status,
          row: {
            orderNo: o.orderNo,
            customer: o.customer,
            orderDate: o.orderDate,
            deliveryDate: o.deliveryDate,
            planningQty: o.planningQty,
            dispatchedQty,
            stage: prog.stage,
            percent: `${prog.percent}%`,
            status: o.status,
          },
        };
      }),
  },
];
