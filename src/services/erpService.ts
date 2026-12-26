import {
  ActualRmUsageLine,
  ActualSfgRecord,
  BomLine,
  BomMaster,
  CustomerMaster,
  ErpDataState,
  FgReceiptRecord,
  ItemMaster,
  JobCard,
  JobCardStatus,
  JobWorkRecord,
  KittingRecord,
  LabParameter,
  LabTestRecord,
  ModuleKey,
  OrderPriority,
  OrderProductType,
  OrderStatus,
  ProductionOrder,
  RmStockRecord,
  SalesDispatchRecord,
  SfgProductionRecord,
  SfgQcStatus,
  ShiftType,
  StockLedgerTransaction,
  StockMovementType,
  TransporterMaster,
  UserAccount,
  UserRole,
  VendorMaster,
} from '../types/erp';
import {
  buildRmStockLookup,
  calcFgAvailable,
  calcFgStockStatus,
  calcFreeStock,
  calcKitLineStatus,
  calcOrderKitStatus,
  calcReceiptVariance,
  calcRemainingProducibleForOrder,
  calcRmConsumption,
  calcRmRequired,
  calcSfgAccepted,
  calcVendorPending,
  evaluateLabParameter,
  evaluateLabParametersSummary,
  roundQty,
} from './calculations';
import {
  isDuplicateOutwardChallan,
  isDuplicateVendorChallan,
  nextDocNumber,
} from './docNumbers';
import { assertCanEditModule, canApprovePartialKit } from './permissions';

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getActiveUser(state: ErpDataState): UserAccount {
  const user = state.users.find((u) => u.id === state.currentUserId) ?? state.users[0];
  if (!user) throw new Error('No active user configured in ERP state.');
  return user;
}

function appendAudit(
  state: ErpDataState,
  user: UserAccount,
  module: ModuleKey,
  action: string,
  documentNo: string,
  entityType: string,
  details: string
): ErpDataState {
  return {
    ...state,
    auditTrail: [
      {
        id: uid('aud'),
        timestamp: nowIso(),
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        module,
        action,
        documentNo,
        entityType,
        details,
      },
      ...state.auditTrail,
    ],
  };
}

function appendLedger(
  state: ErpDataState,
  user: UserAccount,
  entry: {
    itemType: 'RM' | 'SFG' | 'FG';
    itemId: string;
    itemCode: string;
    itemName: string;
    batch: string;
    warehouse: string;
    movementType: StockMovementType;
    direction: 'IN' | 'OUT' | 'HOLD' | 'RESERVE' | 'RELEASE';
    qty: number;
    balanceAfter: number;
    referenceType: string;
    referenceNo: string;
    orderNo: string;
    remarks: string;
  }
): ErpDataState {
  const { docNo: txNo, nextSequences } = nextDocNumber(state.docSequences, 'LED');
  const tx: StockLedgerTransaction = {
    id: uid('led'),
    transactionNo: txNo,
    timestamp: nowIso(),
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    ...entry,
  };
  return {
    ...state,
    docSequences: nextSequences,
    stockLedger: [tx, ...state.stockLedger],
  };
}

function cloneRmStock(list: RmStockRecord[]): RmStockRecord[] {
  return list.map((r) => ({ ...r }));
}

function cloneKitting(list: KittingRecord[]): KittingRecord[] {
  return list.map((k) => ({ ...k }));
}

export const erpService = {
  // ---------------- USERS & ROLES ----------------
  switchUser(state: ErpDataState, userId: string): ErpDataState {
    const target = state.users.find((u) => u.id === userId);
    if (!target) throw new Error('User not found.');
    if (!target.active) throw new Error('Cannot switch to an inactive user.');
    let next = {
      ...state,
      currentUserId: target.id,
      users: state.users.map((u) =>
        u.id === target.id ? { ...u, lastLogin: nowIso() } : u
      ),
    };
    next = appendAudit(
      next,
      target,
      'usersRoles',
      'USER_SWITCH',
      target.id,
      'User',
      `Switched active session to ${target.name} (${target.role})`
    );
    return next;
  },

  upsertUser(
    state: ErpDataState,
    input: {
      id?: string;
      name: string;
      email: string;
      role: UserRole;
      department: string;
      active: boolean;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'usersRoles');

    if (input.id) {
      const exists = state.users.find((u) => u.id === input.id);
      if (!exists) throw new Error('User not found.');
      const updated = state.users.map((u) =>
        u.id === input.id ? { ...u, ...input } : u
      );
      return appendAudit(
        { ...state, users: updated },
        actor,
        'usersRoles',
        'UPDATE_USER',
        input.id,
        'UserAccount',
        `Updated user ${input.name} (${input.role})`
      );
    }

    const newUser: UserAccount = {
      id: uid('usr'),
      name: input.name.trim(),
      email: input.email.trim(),
      role: input.role,
      department: input.department.trim(),
      active: input.active,
      lastLogin: nowIso(),
    };
    return appendAudit(
      { ...state, users: [...state.users, newUser] },
      actor,
      'usersRoles',
      'CREATE_USER',
      newUser.id,
      'UserAccount',
      `Created user ${newUser.name} (${newUser.role})`
    );
  },

  // ---------------- ITEM MASTER ----------------
  upsertItem(
    state: ErpDataState,
    input: Omit<ItemMaster, 'id'> & { id?: string; openingStock?: number }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'itemMaster');

    const duplicateCode = state.items.some(
      (i) => i.id !== input.id && i.code.trim().toLowerCase() === input.code.trim().toLowerCase()
    );
    if (duplicateCode) {
      throw new Error(`Item code "${input.code}" already exists.`);
    }

    const { openingStock, ...itemFields } = input;

    if (itemFields.id) {
      const updatedItems = state.items.map((i) =>
        i.id === itemFields.id ? { ...i, ...itemFields, id: itemFields.id } : i
      );
      const updatedRmStock =
        itemFields.type === 'RM'
          ? state.rmStock.map((r) =>
              r.rmItemId === itemFields.id
                ? {
                    ...r,
                    code: itemFields.code,
                    name: itemFields.name,
                    category: itemFields.category,
                    uom: itemFields.uom,
                    rate: itemFields.standardCost,
                    reorderLevel: itemFields.reorderLevel,
                    warehouse: itemFields.warehouse,
                    lastUpdated: nowIso(),
                  }
                : r
            )
          : state.rmStock;
      return appendAudit(
        { ...state, items: updatedItems, rmStock: updatedRmStock },
        actor,
        'itemMaster',
        'UPDATE_ITEM',
        itemFields.code,
        'ItemMaster',
        `Updated ${itemFields.type} item ${itemFields.code} - ${itemFields.name}`
      );
    }

    const item: ItemMaster = { ...itemFields, id: uid('itm') };
    let nextState: ErpDataState = { ...state, items: [item, ...state.items] };

    // Automatically initialize RM Stock row if creating an RM item
    if (item.type === 'RM') {
      const initStock = roundQty(Math.max(0, openingStock ?? 0));
      const rmRow: RmStockRecord = {
        id: uid('rms'),
        rmItemId: item.id,
        code: item.code,
        name: item.name,
        category: item.category,
        uom: item.uom,
        stock: initStock,
        reserved: 0,
        reorderLevel: item.reorderLevel,
        rate: item.standardCost,
        batch: `RM-${new Date().getFullYear()}-INIT`,
        warehouse: item.warehouse,
        lastUpdated: nowIso(),
      };
      nextState = { ...nextState, rmStock: [rmRow, ...nextState.rmStock] };
    }

    return appendAudit(
      nextState,
      actor,
      'itemMaster',
      'CREATE_ITEM',
      item.code,
      'ItemMaster',
      `Created ${item.type} item ${item.code} - ${item.name}`
    );
  },

  // ---------------- BOM MASTER ----------------
  upsertBom(
    state: ErpDataState,
    input: {
      id?: string;
      fgItemId: string;
      sfgItemId: string;
      version: string;
      effectiveDate: string;
      status: 'Active' | 'Draft' | 'Obsolete';
      remarks: string;
      lines: Array<{ rmItemId: string; qtyPerUnit: number; scrapPercent: number }>;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'bomMaster');

    const fg = state.items.find((i) => i.id === input.fgItemId && i.type === 'FG');
    const sfg = state.items.find((i) => i.id === input.sfgItemId && i.type === 'SFG');
    if (!fg) throw new Error('Valid Finished Good (FG) item is required.');
    if (!sfg) throw new Error('Valid Semi-Finished Good (SFG) item is required.');
    if (input.lines.length === 0) throw new Error('BOM must contain at least one Raw Material line.');

    const bomLines: BomLine[] = input.lines.map((l) => {
      const rm = state.items.find((i) => i.id === l.rmItemId && i.type === 'RM');
      if (!rm) throw new Error('Invalid Raw Material in BOM line.');
      if (l.qtyPerUnit <= 0) throw new Error(`Quantity per unit for ${rm.code} must be > 0.`);
      return {
        id: uid('boml'),
        rmItemId: rm.id,
        rmCode: rm.code,
        rmName: rm.name,
        qtyPerUnit: roundQty(l.qtyPerUnit),
        uom: rm.uom,
        scrapPercent: roundQty(Math.max(0, l.scrapPercent), 2),
      };
    });

    if (input.id) {
      const existing = state.boms.find((b) => b.id === input.id);
      if (!existing) throw new Error('BOM record not found.');
      const updated = state.boms.map((b) =>
        b.id === input.id
          ? {
              ...b,
              fgItemId: fg.id,
              fgCode: fg.code,
              fgName: fg.name,
              sfgItemId: sfg.id,
              sfgCode: sfg.code,
              sfgName: sfg.name,
              version: input.version,
              effectiveDate: input.effectiveDate,
              status: input.status,
              remarks: input.remarks,
              lines: bomLines,
            }
          : b
      );
      return appendAudit(
        { ...state, boms: updated },
        actor,
        'bomMaster',
        'UPDATE_BOM',
        existing.bomCode,
        'BomMaster',
        `Updated BOM ${existing.bomCode} for ${fg.code} <- ${sfg.code}`
      );
    }

    const { docNo: bomCode, nextSequences } = nextDocNumber(state.docSequences, 'BOM');
    const bom: BomMaster = {
      id: uid('bom'),
      bomCode,
      fgItemId: fg.id,
      fgCode: fg.code,
      fgName: fg.name,
      sfgItemId: sfg.id,
      sfgCode: sfg.code,
      sfgName: sfg.name,
      version: input.version,
      effectiveDate: input.effectiveDate,
      status: input.status,
      remarks: input.remarks,
      lines: bomLines,
    };
    return appendAudit(
      { ...state, docSequences: nextSequences, boms: [bom, ...state.boms] },
      actor,
      'bomMaster',
      'CREATE_BOM',
      bomCode,
      'BomMaster',
      `Created BOM ${bomCode} for ${fg.code} (${bomLines.length} RM lines)`
    );
  },

  // ---------------- VENDOR MASTER ----------------
  upsertVendor(
    state: ErpDataState,
    input: Omit<VendorMaster, 'id' | 'code'> & { id?: string; code?: string }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'vendorMaster');

    if (input.id) {
      const existing = state.vendors.find((v) => v.id === input.id);
      if (!existing) throw new Error('Vendor not found.');
      const updated = state.vendors.map((v) =>
        v.id === input.id ? { ...v, ...input, id: existing.id, code: existing.code } : v
      );
      return appendAudit(
        { ...state, vendors: updated },
        actor,
        'vendorMaster',
        'UPDATE_VENDOR',
        existing.code,
        'VendorMaster',
        `Updated vendor ${existing.code} - ${input.name}`
      );
    }

    const { docNo: vendorCode, nextSequences } = nextDocNumber(state.docSequences, 'VND');
    const vendor: VendorMaster = {
      ...input,
      id: uid('vnd'),
      code: vendorCode,
    };
    return appendAudit(
      { ...state, docSequences: nextSequences, vendors: [vendor, ...state.vendors] },
      actor,
      'vendorMaster',
      'CREATE_VENDOR',
      vendorCode,
      'VendorMaster',
      `Created vendor ${vendorCode} - ${vendor.name}`
    );
  },

  // ---------------- CUSTOMER MASTER ----------------
  upsertCustomer(
    state: ErpDataState,
    input: Omit<CustomerMaster, 'id' | 'code'> & { id?: string; code?: string }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'master');

    const customers = state.customers ?? [];
    const duplicate = customers.some(
      (c) => c.id !== input.id && c.name.trim().toLowerCase() === input.name.trim().toLowerCase()
    );
    if (duplicate) {
      throw new Error(`Customer "${input.name.trim()}" already exists in Master.`);
    }

    if (input.id) {
      const existing = customers.find((c) => c.id === input.id);
      if (!existing) throw new Error('Customer not found.');
      const updated = customers.map((c) =>
        c.id === input.id
          ? { ...c, ...input, name: input.name.trim(), id: existing.id, code: existing.code }
          : c
      );
      return appendAudit(
        { ...state, customers: updated },
        actor,
        'master',
        'UPDATE_CUSTOMER',
        existing.code,
        'CustomerMaster',
        `Updated customer ${existing.code} - ${input.name.trim()}`
      );
    }

    const { docNo: customerCode, nextSequences } = nextDocNumber(state.docSequences, 'CUS');
    const customer: CustomerMaster = {
      ...input,
      name: input.name.trim(),
      id: uid('cus'),
      code: customerCode,
    };
    return appendAudit(
      { ...state, docSequences: nextSequences, customers: [customer, ...customers] },
      actor,
      'master',
      'CREATE_CUSTOMER',
      customerCode,
      'CustomerMaster',
      `Created customer ${customerCode} - ${customer.name}`
    );
  },

  // ---------------- TRANSPORTER MASTER ----------------
  upsertTransporter(
    state: ErpDataState,
    input: Omit<TransporterMaster, 'id' | 'code'> & { id?: string; code?: string }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'master');

    const transporters = state.transporters ?? [];
    const duplicate = transporters.some(
      (t) => t.id !== input.id && t.name.trim().toLowerCase() === input.name.trim().toLowerCase()
    );
    if (duplicate) {
      throw new Error(`Transporter "${input.name.trim()}" already exists in Master.`);
    }

    if (input.id) {
      const existing = transporters.find((t) => t.id === input.id);
      if (!existing) throw new Error('Transporter not found.');
      const updated = transporters.map((t) =>
        t.id === input.id
          ? { ...t, ...input, name: input.name.trim(), id: existing.id, code: existing.code }
          : t
      );
      return appendAudit(
        { ...state, transporters: updated },
        actor,
        'master',
        'UPDATE_TRANSPORTER',
        existing.code,
        'TransporterMaster',
        `Updated transporter ${existing.code} - ${input.name.trim()}`
      );
    }

    const { docNo: transporterCode, nextSequences } = nextDocNumber(state.docSequences, 'TRN');
    const transporter: TransporterMaster = {
      ...input,
      name: input.name.trim(),
      id: uid('trn'),
      code: transporterCode,
    };
    return appendAudit(
      {
        ...state,
        docSequences: nextSequences,
        transporters: [transporter, ...transporters],
      },
      actor,
      'master',
      'CREATE_TRANSPORTER',
      transporterCode,
      'TransporterMaster',
      `Created transporter ${transporterCode} - ${transporter.name}`
    );
  },

  // ---------------- ORDERS ----------------
  createOrder(
    state: ErpDataState,
    input: {
      customer: string;
      poNo: string;
      productType?: OrderProductType;
      fgItemId: string;
      bomId: string;
      orderQty: number;
      planningQty: number;
      orderDate: string;
      deliveryDate: string;
      priority: OrderPriority;
      status: OrderStatus;
      remarks: string;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'orders');

    const selectedItem = state.items.find((i) => i.id === input.fgItemId);
    if (!selectedItem) throw new Error('Selected product item is invalid.');

    const productType: OrderProductType =
      input.productType ??
      (selectedItem.type === 'RM'
        ? 'Raw Material'
        : selectedItem.type === 'FG'
        ? 'Finish Good'
        : 'Semi Finish');

    const isDirectRm =
      selectedItem.type === 'RM' && (!input.bomId || input.bomId === 'RM_DIRECT');
    const bom = isDirectRm
      ? undefined
      : state.boms.find((b) => b.id === input.bomId) ??
        state.boms.find(
          (b) =>
            b.status === 'Active' &&
            (b.fgItemId === selectedItem.id || b.sfgItemId === selectedItem.id)
        );

    if (!isDirectRm && !bom) {
      throw new Error('Selected BOM reference is invalid.');
    }
    if (
      bom &&
      selectedItem.type === 'FG' &&
      bom.fgItemId !== selectedItem.id
    ) {
      throw new Error(`BOM ${bom.bomCode} does not match product ${selectedItem.code}.`);
    }
    if (
      bom &&
      selectedItem.type === 'SFG' &&
      bom.sfgItemId !== selectedItem.id
    ) {
      throw new Error(`BOM ${bom.bomCode} does not match Semi Finish item ${selectedItem.code}.`);
    }
    if (input.orderQty <= 0 || input.planningQty <= 0) {
      throw new Error('Order Qty and Planning Qty must be greater than zero.');
    }

    const { docNo: orderNo, nextSequences } = nextDocNumber(state.docSequences, 'ORD');
    const resolvedFgItemId =
      bom && selectedItem.type === 'SFG' ? bom.fgItemId : selectedItem.id;
    const order: ProductionOrder = {
      id: uid('ord'),
      orderNo,
      customer: input.customer.trim(),
      poNo: input.poNo.trim(),
      productType,
      fgItemId: resolvedFgItemId,
      product: selectedItem.name,
      sku: selectedItem.sku,
      bomId: bom?.id ?? '',
      bomRef: bom?.bomCode ?? 'RM-DIRECT',
      orderQty: roundQty(input.orderQty),
      planningQty: roundQty(input.planningQty),
      orderDate: input.orderDate,
      deliveryDate: input.deliveryDate,
      priority: input.priority,
      status: input.status,
      remarks: input.remarks.trim(),
      createdBy: actor.name,
      createdAt: nowIso(),
    };

    let nextState: ErpDataState = {
      ...state,
      docSequences: nextSequences,
      orders: [order, ...state.orders],
    };

    nextState = appendAudit(
      nextState,
      actor,
      'orders',
      'CREATE_ORDER',
      orderNo,
      'ProductionOrder',
      `Created order ${orderNo} [${productType}] for ${order.customer} (${order.planningQty} ${selectedItem.uom} ${selectedItem.name})`
    );

    // Automatically flow every new order into Kitting based on its BOM or direct RM item
    if (order.status !== 'Cancelled') {
      const kitGen = nextDocNumber(nextState.docSequences, 'KIT');
      const kitNo = kitGen.docNo;
      const rmById = buildRmStockLookup(nextState.rmStock);
      const kitLines: KittingRecord[] = bom
        ? bom.lines.map((line) => {
            const rm = rmById[line.rmItemId];
            return {
              id: uid('kit'),
              kitNo,
              orderId: order.id,
              orderNo: order.orderNo,
              rmItemId: line.rmItemId,
              materialCode: line.rmCode,
              materialName: line.rmName,
              uom: line.uom,
              required: calcRmRequired(order.planningQty, line.qtyPerUnit),
              reserved: 0,
              issued: 0,
              consumed: 0,
              batch: rm?.batch ?? '-',
              warehouse: rm?.warehouse ?? 'RM-Main',
              kitStatus: 'Pending',
              issueDate: '',
            };
          })
        : [
            {
              id: uid('kit'),
              kitNo,
              orderId: order.id,
              orderNo: order.orderNo,
              rmItemId: selectedItem.id,
              materialCode: selectedItem.code,
              materialName: selectedItem.name,
              uom: selectedItem.uom,
              required: calcRmRequired(order.planningQty, 1),
              reserved: 0,
              issued: 0,
              consumed: 0,
              batch: rmById[selectedItem.id]?.batch ?? '-',
              warehouse: rmById[selectedItem.id]?.warehouse ?? selectedItem.warehouse,
              kitStatus: 'Pending',
              issueDate: '',
            },
          ];

      nextState = {
        ...nextState,
        docSequences: kitGen.nextSequences,
        kitting: [...kitLines, ...nextState.kitting],
      };

      nextState = appendAudit(
        nextState,
        actor,
        'kitting',
        'AUTO_GENERATE_KIT',
        kitNo,
        'Kitting',
        `Auto-generated Kit ${kitNo} for order ${order.orderNo} (${kitLines.length} RM lines)`
      );
    }

    return nextState;
  },

  updateOrder(
    state: ErpDataState,
    orderId: string,
    input: Partial<
      Pick<
        ProductionOrder,
        | 'customer'
        | 'poNo'
        | 'productType'
        | 'orderQty'
        | 'planningQty'
        | 'orderDate'
        | 'deliveryDate'
        | 'priority'
        | 'status'
        | 'remarks'
      >
    >
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'orders');

    const existing = state.orders.find((o) => o.id === orderId);
    if (!existing) throw new Error('Order not found.');

    const nextPlanningQty = input.planningQty ?? existing.planningQty;
    if (nextPlanningQty <= 0) throw new Error('Planning Qty must be greater than zero.');

    const bom = state.boms.find((b) => b.id === existing.bomId);
    const updatedOrders = state.orders.map((o) =>
      o.id === orderId ? { ...o, ...input, planningQty: roundQty(nextPlanningQty) } : o
    );

    // Sync unissued kitting requirements if planningQty changed
    const updatedKitting = state.kitting.map((k) => {
      if (k.orderId !== orderId || !bom) return k;
      const bomLine = bom.lines.find((bl) => bl.rmItemId === k.rmItemId);
      if (!bomLine) return k;
      const required = calcRmRequired(nextPlanningQty, bomLine.qtyPerUnit);
      return {
        ...k,
        required,
        kitStatus: calcKitLineStatus(required, k.reserved, k.issued),
      };
    });

    return appendAudit(
      { ...state, orders: updatedOrders, kitting: updatedKitting },
      actor,
      'orders',
      'UPDATE_ORDER',
      existing.orderNo,
      'ProductionOrder',
      `Updated order ${existing.orderNo} (Status: ${input.status ?? existing.status})`
    );
  },

  // ---------------- RM STOCK ----------------
  adjustRmStock(
    state: ErpDataState,
    input: {
      rmStockId: string;
      qtyDelta: number;
      batch: string;
      warehouse: string;
      rate?: number;
      movementType: 'RM_GRN_IN' | 'RM_ADJUSTMENT';
      referenceNo: string;
      remarks: string;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'rmStock');

    const rmList = cloneRmStock(state.rmStock);
    const rm = rmList.find((r) => r.id === input.rmStockId);
    if (!rm) throw new Error('RM Stock record not found.');
    if (input.qtyDelta === 0) throw new Error('Quantity delta cannot be zero.');

    const newStock = roundQty(rm.stock + input.qtyDelta);
    if (newStock < 0) {
      throw new Error(`No negative stock allowed: resulting stock for ${rm.code} would be ${newStock}.`);
    }
    if (newStock < rm.reserved) {
      throw new Error(
        `Cannot reduce ${rm.code} stock (${newStock}) below reserved quantity (${rm.reserved}).`
      );
    }

    rm.stock = newStock;
    rm.batch = input.batch.trim() || rm.batch;
    rm.warehouse = input.warehouse.trim() || rm.warehouse;
    if (input.rate !== undefined && input.rate > 0) {
      rm.rate = roundQty(input.rate, 2);
    }
    rm.lastUpdated = nowIso();

    let nextState: ErpDataState = { ...state, rmStock: rmList };
    nextState = appendLedger(nextState, actor, {
      itemType: 'RM',
      itemId: rm.rmItemId,
      itemCode: rm.code,
      itemName: rm.name,
      batch: rm.batch,
      warehouse: rm.warehouse,
      movementType: input.movementType,
      direction: input.qtyDelta > 0 ? 'IN' : 'OUT',
      qty: Math.abs(input.qtyDelta),
      balanceAfter: rm.stock,
      referenceType: input.movementType === 'RM_GRN_IN' ? 'RM GRN' : 'Stock Adjustment',
      referenceNo: input.referenceNo.trim() || rm.batch,
      orderNo: '-',
      remarks: input.remarks.trim(),
    });
    nextState = appendAudit(
      nextState,
      actor,
      'rmStock',
      input.movementType,
      input.referenceNo || rm.code,
      'RmStock',
      `${input.qtyDelta > 0 ? '+' : ''}${input.qtyDelta} ${rm.uom} on ${rm.code} (Balance: ${rm.stock})`
    );
    return nextState;
  },

  // ---------------- KITTING ----------------
  generateOrderKitting(state: ErpDataState, orderId: string): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'kitting');

    const order = state.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found.');
    const bom = state.boms.find((b) => b.id === order.bomId);
    if (!bom) throw new Error('Order BOM not found.');

    const existing = state.kitting.filter((k) => k.orderId === orderId);
    if (existing.length > 0) {
      throw new Error(`Kitting ${existing[0].kitNo} already exists for order ${order.orderNo}.`);
    }

    const { docNo: kitNo, nextSequences } = nextDocNumber(state.docSequences, 'KIT');
    const rmById = buildRmStockLookup(state.rmStock);

    const newLines: KittingRecord[] = bom.lines.map((line) => {
      const rm = rmById[line.rmItemId];
      const required = calcRmRequired(order.planningQty, line.qtyPerUnit);
      return {
        id: uid('kit'),
        kitNo,
        orderId: order.id,
        orderNo: order.orderNo,
        rmItemId: line.rmItemId,
        materialCode: line.rmCode,
        materialName: line.rmName,
        uom: line.uom,
        required,
        reserved: 0,
        issued: 0,
        consumed: 0,
        batch: rm?.batch ?? '-',
        warehouse: rm?.warehouse ?? 'RM-Main',
        kitStatus: 'Pending',
        issueDate: '',
      };
    });

    const updatedOrders = state.orders.map((o) =>
      o.id === order.id && (o.status === 'Draft' || o.status === 'Planned')
        ? { ...o, status: 'Kitting' as OrderStatus }
        : o
    );

    return appendAudit(
      {
        ...state,
        docSequences: nextSequences,
        kitting: [...newLines, ...state.kitting],
        orders: updatedOrders,
      },
      actor,
      'kitting',
      'GENERATE_KIT',
      kitNo,
      'Kitting',
      `Generated Kit ${kitNo} for order ${order.orderNo} (${newLines.length} RM lines)`
    );
  },

  reserveKittingMaterial(
    state: ErpDataState,
    input: { kitId: string; qty: number; batch?: string; warehouse?: string }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'kitting');

    const kitting = cloneKitting(state.kitting);
    const kit = kitting.find((k) => k.id === input.kitId);
    if (!kit) throw new Error('Kitting record not found.');

    const rmList = cloneRmStock(state.rmStock);
    const rm = rmList.find((r) => r.rmItemId === kit.rmItemId);
    if (!rm) throw new Error(`RM stock record for ${kit.materialCode} not found.`);

    const qty = roundQty(input.qty);
    if (qty <= 0) throw new Error('Reservation quantity must be greater than zero.');

    const freeStock = calcFreeStock(rm.stock, rm.reserved);
    if (qty > freeStock) {
      throw new Error(
        `Insufficient free stock for ${kit.materialCode}. Free stock: ${freeStock} ${kit.uom}.`
      );
    }

    const maxNeeded = roundQty(Math.max(0, kit.required - kit.issued - kit.reserved));
    if (qty > maxNeeded) {
      throw new Error(
        `Cannot reserve more than remaining requirement (${maxNeeded} ${kit.uom}).`
      );
    }

    rm.reserved = roundQty(rm.reserved + qty);
    rm.lastUpdated = nowIso();
    kit.reserved = roundQty(kit.reserved + qty);
    if (input.batch) kit.batch = input.batch;
    if (input.warehouse) kit.warehouse = input.warehouse;
    kit.kitStatus = calcKitLineStatus(kit.required, kit.reserved, kit.issued);

    let nextState: ErpDataState = { ...state, rmStock: rmList, kitting };
    nextState = appendLedger(nextState, actor, {
      itemType: 'RM',
      itemId: rm.rmItemId,
      itemCode: rm.code,
      itemName: rm.name,
      batch: kit.batch,
      warehouse: kit.warehouse,
      movementType: 'RM_RESERVE',
      direction: 'RESERVE',
      qty,
      balanceAfter: calcFreeStock(rm.stock, rm.reserved),
      referenceType: 'Kitting',
      referenceNo: kit.kitNo,
      orderNo: kit.orderNo,
      remarks: `Reserved ${qty} ${kit.uom} for ${kit.kitNo}`,
    });
    return appendAudit(
      nextState,
      actor,
      'kitting',
      'RESERVE_RM',
      kit.kitNo,
      'Kitting',
      `Reserved ${qty} ${kit.uom} of ${kit.materialCode} for ${kit.orderNo}`
    );
  },

  releaseKittingReservation(state: ErpDataState, kitId: string, qtyInput: number): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'kitting');

    const kitting = cloneKitting(state.kitting);
    const kit = kitting.find((k) => k.id === kitId);
    if (!kit) throw new Error('Kitting record not found.');
    const rmList = cloneRmStock(state.rmStock);
    const rm = rmList.find((r) => r.rmItemId === kit.rmItemId);
    if (!rm) throw new Error('RM stock record not found.');

    const qty = roundQty(qtyInput);
    if (qty <= 0 || qty > kit.reserved) {
      throw new Error(`Invalid release qty. Currently reserved: ${kit.reserved} ${kit.uom}.`);
    }

    kit.reserved = roundQty(kit.reserved - qty);
    rm.reserved = roundQty(Math.max(0, rm.reserved - qty));
    rm.lastUpdated = nowIso();
    kit.kitStatus = calcKitLineStatus(kit.required, kit.reserved, kit.issued);

    let nextState: ErpDataState = { ...state, rmStock: rmList, kitting };
    nextState = appendLedger(nextState, actor, {
      itemType: 'RM',
      itemId: rm.rmItemId,
      itemCode: rm.code,
      itemName: rm.name,
      batch: kit.batch,
      warehouse: kit.warehouse,
      movementType: 'RM_UNRESERVE',
      direction: 'RELEASE',
      qty,
      balanceAfter: calcFreeStock(rm.stock, rm.reserved),
      referenceType: 'Kitting',
      referenceNo: kit.kitNo,
      orderNo: kit.orderNo,
      remarks: `Released reservation of ${qty} ${kit.uom} from ${kit.kitNo}`,
    });
    return appendAudit(
      nextState,
      actor,
      'kitting',
      'RELEASE_RESERVE',
      kit.kitNo,
      'Kitting',
      `Released ${qty} ${kit.uom} reservation on ${kit.materialCode}`
    );
  },

  issueKittingMaterial(
    state: ErpDataState,
    input: {
      kitId: string;
      qty: number;
      batch: string;
      warehouse: string;
      issueDate: string;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'kitting');

    const kitting = cloneKitting(state.kitting);
    const kit = kitting.find((k) => k.id === input.kitId);
    if (!kit) throw new Error('Kitting record not found.');

    const rmList = cloneRmStock(state.rmStock);
    const rm = rmList.find((r) => r.rmItemId === kit.rmItemId);
    if (!rm) throw new Error(`RM Stock record for ${kit.materialCode} not found.`);

    const qty = roundQty(input.qty);
    if (qty <= 0) throw new Error('Issue quantity must be greater than zero.');

    const freeStock = calcFreeStock(rm.stock, rm.reserved);
    const maxAllowedFromStock = roundQty(kit.reserved + freeStock);
    if (qty > maxAllowedFromStock || qty > rm.stock) {
      throw new Error(
        `No negative stock allowed: can issue at most ${maxAllowedFromStock} ${kit.uom} (Reserved: ${kit.reserved} + Free: ${freeStock}).`
      );
    }

    const fromReserved = roundQty(Math.min(qty, kit.reserved));
    kit.reserved = roundQty(kit.reserved - fromReserved);
    rm.reserved = roundQty(Math.max(0, rm.reserved - fromReserved));
    rm.stock = roundQty(rm.stock - qty);
    rm.lastUpdated = nowIso();

    kit.issued = roundQty(kit.issued + qty);
    kit.batch = input.batch.trim() || rm.batch;
    kit.warehouse = input.warehouse.trim() || rm.warehouse;
    kit.issueDate = input.issueDate || todayDate();
    kit.kitStatus = calcKitLineStatus(kit.required, kit.reserved, kit.issued);

    const updatedOrders = state.orders.map((o) =>
      o.id === kit.orderId && (o.status === 'Draft' || o.status === 'Planned')
        ? { ...o, status: 'Kitting' as OrderStatus }
        : o
    );

    let nextState: ErpDataState = {
      ...state,
      rmStock: rmList,
      kitting,
      orders: updatedOrders,
    };
    nextState = appendLedger(nextState, actor, {
      itemType: 'RM',
      itemId: rm.rmItemId,
      itemCode: rm.code,
      itemName: rm.name,
      batch: kit.batch,
      warehouse: kit.warehouse,
      movementType: 'RM_ISSUE_KIT',
      direction: 'OUT',
      qty,
      balanceAfter: rm.stock,
      referenceType: 'Kitting',
      referenceNo: kit.kitNo,
      orderNo: kit.orderNo,
      remarks: `Issued ${qty} ${kit.uom} to ${kit.orderNo} (${kit.kitStatus})`,
    });
    return appendAudit(
      nextState,
      actor,
      'kitting',
      'ISSUE_RM',
      kit.kitNo,
      'Kitting',
      `Issued ${qty} ${kit.uom} of ${kit.materialCode} for ${kit.orderNo} (Kit status: ${kit.kitStatus})`
    );
  },

  // ---------------- JOB CARDS ----------------
  createJobCard(
    state: ErpDataState,
    input: {
      orderId: string;
      plannedQty: number;
      startDate: string;
      endDate: string;
      machine: string;
      shift: ShiftType;
      operator: string;
      remarks?: string;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'jobCards');

    const order = state.orders.find((o) => o.id === input.orderId);
    if (!order) throw new Error('Order not found.');
    const bom = state.boms.find((b) => b.id === order.bomId);
    if (!bom) throw new Error('Order BOM not found.');

    const orderKits = state.kitting.filter((k) => k.orderId === order.id);
    if (orderKits.length === 0) {
      throw new Error(`No Kitting generated yet for ${order.orderNo}. Generate Kitting first.`);
    }

    const { remainingProducible } = calcRemainingProducibleForOrder(
      order.id,
      state.kitting,
      bom,
      state.jobCards
    );

    const plannedQty = roundQty(input.plannedQty);
    if (plannedQty <= 0) throw new Error('Planned quantity must be greater than zero.');
    if (plannedQty > remainingProducible) {
      throw new Error(
        `Job card qty (${plannedQty}) cannot exceed what the issued material can produce (${remainingProducible} units remaining).`
      );
    }

    const overallKitStatus = calcOrderKitStatus(orderKits);
    const isPartialKit = overallKitStatus !== 'Full';
    const status: JobCardStatus = isPartialKit ? 'Pending Approval' : 'Released';

    const { docNo: jobCardNo, nextSequences } = nextDocNumber(state.docSequences, 'JC');
    const issuedSummary = orderKits
      .map((k) => `${k.materialCode}: ${k.issued}/${k.required} ${k.uom}`)
      .join(' | ');

    const jobCard: JobCard = {
      id: uid('jc'),
      jobCardNo,
      orderId: order.id,
      orderNo: order.orderNo,
      kitNo: orderKits[0].kitNo,
      sfgItemId: bom.sfgItemId,
      sfgCode: bom.sfgCode,
      sfgName: bom.sfgName,
      plannedQty,
      materialIssuedSummary: issuedSummary,
      maxProducibleAtCreation: remainingProducible,
      startDate: input.startDate,
      endDate: input.endDate,
      machine: input.machine.trim(),
      shift: input.shift,
      operator: input.operator.trim(),
      status,
      isPartialKit,
      remarks: input.remarks?.trim(),
    };

    return appendAudit(
      { ...state, docSequences: nextSequences, jobCards: [jobCard, ...state.jobCards] },
      actor,
      'jobCards',
      'CREATE_JOB_CARD',
      jobCardNo,
      'JobCard',
      `Created Job Card ${jobCardNo} for ${order.orderNo} (${plannedQty} ${bom.sfgCode})${
        isPartialKit ? ' [Partial Kit - Needs Admin Approval]' : ''
      }`
    );
  },

  approvePartialKitJobCard(state: ErpDataState, jobCardId: string): ErpDataState {
    const actor = getActiveUser(state);
    if (!canApprovePartialKit(actor.role)) {
      throw new Error('Only Admin can approve a partial-kit Job Card.');
    }

    const jc = state.jobCards.find((j) => j.id === jobCardId);
    if (!jc) throw new Error('Job Card not found.');
    if (jc.status !== 'Pending Approval') {
      throw new Error(`Job Card ${jc.jobCardNo} is not awaiting approval.`);
    }

    const updated = state.jobCards.map((j) =>
      j.id === jobCardId
        ? {
            ...j,
            status: 'Released' as JobCardStatus,
            adminApprovedBy: actor.name,
            adminApprovedAt: nowIso(),
          }
        : j
    );

    return appendAudit(
      { ...state, jobCards: updated },
      actor,
      'jobCards',
      'APPROVE_PARTIAL_KIT_JC',
      jc.jobCardNo,
      'JobCard',
      `Admin approved partial-kit Job Card ${jc.jobCardNo}`
    );
  },

  updateJobCard(
    state: ErpDataState,
    jobCardId: string,
    input: Partial<
      Pick<
        JobCard,
        'plannedQty' | 'startDate' | 'endDate' | 'machine' | 'shift' | 'operator' | 'status' | 'remarks'
      >
    >
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'jobCards');

    const jc = state.jobCards.find((j) => j.id === jobCardId);
    if (!jc) throw new Error('Job Card not found.');

    const nextStatus = input.status ?? jc.status;
    if (
      jc.isPartialKit &&
      !jc.adminApprovedBy &&
      nextStatus !== 'Pending Approval' &&
      nextStatus !== 'Cancelled'
    ) {
      throw new Error(
        `Partial-kit Job Card ${jc.jobCardNo} requires Admin approval before moving to ${nextStatus}.`
      );
    }

    if (input.plannedQty !== undefined && input.plannedQty !== jc.plannedQty) {
      const order = state.orders.find((o) => o.id === jc.orderId);
      const bom = order ? state.boms.find((b) => b.id === order.bomId) : undefined;
      const { remainingProducible } = calcRemainingProducibleForOrder(
        jc.orderId,
        state.kitting,
        bom,
        state.jobCards,
        jc.id
      );
      if (input.plannedQty <= 0 || input.plannedQty > remainingProducible) {
        throw new Error(
          `Job Card qty (${input.plannedQty}) cannot exceed issued material capacity (${remainingProducible}).`
        );
      }
    }

    const updated = state.jobCards.map((j) => (j.id === jobCardId ? { ...j, ...input } : j));
    return appendAudit(
      { ...state, jobCards: updated },
      actor,
      'jobCards',
      'UPDATE_JOB_CARD',
      jc.jobCardNo,
      'JobCard',
      `Updated Job Card ${jc.jobCardNo} (Status: ${nextStatus})`
    );
  },

  // ---------------- SFG PRODUCTION ----------------
  recordSfgProduction(
    state: ErpDataState,
    input: {
      jobCardId: string;
      actual: number;
      rejected: number;
      scrap: number;
      batch: string;
      date: string;
      operator: string;
      qcStatus: SfgQcStatus;
      warehouse: string;
      remarks: string;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'sfgProduction');

    const jc = state.jobCards.find((j) => j.id === input.jobCardId);
    if (!jc) throw new Error('Job Card not found.');
    if (jc.status === 'Pending Approval') {
      throw new Error(
        `Job Card ${jc.jobCardNo} is a partial-kit job card awaiting Admin approval.`
      );
    }
    if (jc.status === 'Cancelled' || jc.status === 'On Hold') {
      throw new Error(`Cannot record production for Job Card in "${jc.status}" status.`);
    }

    const order = state.orders.find((o) => o.id === jc.orderId);
    const bom = order ? state.boms.find((b) => b.id === order.bomId) : undefined;
    if (!order || !bom) throw new Error('Linked Order or BOM not found.');

    const actual = roundQty(input.actual);
    const rejected = roundQty(input.rejected);
    const scrap = roundQty(input.scrap);
    if (actual <= 0) throw new Error('Actual SFG produced must be greater than zero.');
    if (rejected < 0 || rejected > actual) {
      throw new Error('Rejected quantity must be between 0 and Actual produced.');
    }
    if (scrap < 0) throw new Error('Scrap quantity cannot be negative.');

    const accepted = calcSfgAccepted(actual, rejected);

    // Rate lookup for RM consumption costing
    const rmRates: Record<string, number> = {};
    state.rmStock.forEach((r) => {
      rmRates[r.rmItemId] = r.rate;
    });
    state.items.forEach((it) => {
      if (it.type === 'RM' && rmRates[it.id] === undefined) rmRates[it.id] = it.standardCost;
    });

    const consumption = calcRmConsumption(actual, bom.lines, rmRates);

    // Verify issued WIP RM is sufficient for actual consumption
    const kitting = cloneKitting(state.kitting);
    for (const cLine of consumption.lines) {
      const orderRmKits = kitting.filter(
        (k) => k.orderId === order.id && k.rmItemId === cLine.rmItemId
      );
      const totalIssued = orderRmKits.reduce((s, k) => s + k.issued, 0);
      const totalConsumed = orderRmKits.reduce((s, k) => s + k.consumed, 0);
      const unconsumedWip = roundQty(totalIssued - totalConsumed);
      if (cLine.qty > unconsumedWip + 1e-6) {
        throw new Error(
          `Consumption of ${cLine.qty} ${cLine.uom} for ${cLine.rmCode} exceeds available issued WIP (${unconsumedWip} ${cLine.uom}). Issue more RM in Kitting first.`
        );
      }
      // Allocate consumption across kit lines
      let remainingToConsume = cLine.qty;
      for (const kl of orderRmKits) {
        if (remainingToConsume <= 0) break;
        const avail = roundQty(kl.issued - kl.consumed);
        const take = roundQty(Math.min(avail, remainingToConsume));
        kl.consumed = roundQty(kl.consumed + take);
        remainingToConsume = roundQty(remainingToConsume - take);
      }
    }

    const { docNo: entryNo, nextSequences } = nextDocNumber(state.docSequences, 'SFGP');
    const batch = input.batch.trim() || `${jc.sfgCode}-${entryNo}`;
    const warehouse = input.warehouse.trim() || 'SFG-Floor-1';

    const record: SfgProductionRecord = {
      id: uid('sfgp'),
      entryNo,
      jobCardId: jc.id,
      jobCardNo: jc.jobCardNo,
      orderId: order.id,
      orderNo: order.orderNo,
      sfgItemId: jc.sfgItemId,
      sfgCode: jc.sfgCode,
      sfgName: jc.sfgName,
      planned: jc.plannedQty,
      actual,
      accepted,
      rejected,
      scrap,
      consumptionTotal: consumption.totalQty,
      consumptionLines: consumption.lines,
      batch,
      date: input.date || todayDate(),
      operator: input.operator.trim() || jc.operator,
      qcStatus: input.qcStatus,
      warehouse,
      remarks: input.remarks.trim(),
    };

    // Update SFG Stock
    const sfgStockList = state.sfgStock.map((s) => ({ ...s }));
    let sfgStockRow = sfgStockList.find(
      (s) => s.sfgItemId === jc.sfgItemId && s.batch === batch && s.orderId === order.id
    );
    if (sfgStockRow) {
      sfgStockRow.produced = roundQty(sfgStockRow.produced + accepted);
      sfgStockRow.available = roundQty(sfgStockRow.produced - sfgStockRow.dispatched);
      sfgStockRow.lastUpdated = nowIso();
    } else {
      sfgStockRow = {
        id: uid('sfgs'),
        sfgItemId: jc.sfgItemId,
        code: jc.sfgCode,
        name: jc.sfgName,
        batch,
        orderId: order.id,
        orderNo: order.orderNo,
        warehouse,
        produced: accepted,
        dispatched: 0,
        available: accepted,
        lastUpdated: nowIso(),
      };
      sfgStockList.unshift(sfgStockRow);
    }

    // Update Job Card status
    const totalAcceptedForJc =
      state.sfgProduction
        .filter((p) => p.jobCardId === jc.id)
        .reduce((s, p) => s + p.accepted, 0) + accepted;
    const nextJcStatus: JobCardStatus =
      totalAcceptedForJc >= jc.plannedQty ? 'Completed' : 'In Progress';

    const updatedJobCards = state.jobCards.map((j) =>
      j.id === jc.id ? { ...j, status: nextJcStatus } : j
    );

    const updatedOrders = state.orders.map((o) =>
      o.id === order.id && (o.status === 'Kitting' || o.status === 'Planned')
        ? { ...o, status: 'In Production' as OrderStatus }
        : o
    );

    let nextState: ErpDataState = {
      ...state,
      docSequences: nextSequences,
      kitting,
      sfgProduction: [record, ...state.sfgProduction],
      sfgStock: sfgStockList,
      jobCards: updatedJobCards,
      orders: updatedOrders,
    };

    // Ledger entries for each consumed RM + produced SFG
    for (const cLine of consumption.lines) {
      const remainingWip = kitting
        .filter((k) => k.orderId === order.id && k.rmItemId === cLine.rmItemId)
        .reduce((s, k) => s + (k.issued - k.consumed), 0);
      nextState = appendLedger(nextState, actor, {
        itemType: 'RM',
        itemId: cLine.rmItemId,
        itemCode: cLine.rmCode,
        itemName: cLine.rmName,
        batch,
        warehouse,
        movementType: 'RM_CONSUME',
        direction: 'OUT',
        qty: cLine.qty,
        balanceAfter: roundQty(remainingWip),
        referenceType: 'SFG Production',
        referenceNo: entryNo,
        orderNo: order.orderNo,
        remarks: `Consumed ${cLine.qty} ${cLine.uom} for ${actual} ${jc.sfgCode}`,
      });
    }

    nextState = appendLedger(nextState, actor, {
      itemType: 'SFG',
      itemId: jc.sfgItemId,
      itemCode: jc.sfgCode,
      itemName: jc.sfgName,
      batch,
      warehouse,
      movementType: 'SFG_PRODUCED',
      direction: 'IN',
      qty: accepted,
      balanceAfter: sfgStockRow.available,
      referenceType: 'SFG Production',
      referenceNo: entryNo,
      orderNo: order.orderNo,
      remarks: `Produced ${actual}, Accepted ${accepted}, Rejected ${rejected}`,
    });

    return appendAudit(
      nextState,
      actor,
      'sfgProduction',
      'RECORD_SFG_PRODUCTION',
      entryNo,
      'SfgProduction',
      `Recorded ${entryNo} on ${jc.jobCardNo}: Accepted ${accepted}/${actual} ${jc.sfgCode} (Batch ${batch})`
    );
  },

  updateSfgQcStatus(
    state: ErpDataState,
    entryId: string,
    qcStatus: SfgQcStatus,
    remarks: string
  ): ErpDataState {
    const actor = getActiveUser(state);
    if (actor.role !== 'Admin' && actor.role !== 'QC' && actor.role !== 'Production') {
      throw new Error('Permission denied to update SFG QC status.');
    }
    const existing = state.sfgProduction.find((p) => p.id === entryId);
    if (!existing) throw new Error('SFG Production record not found.');
    const updated = state.sfgProduction.map((p) =>
      p.id === entryId ? { ...p, qcStatus, remarks: remarks || p.remarks } : p
    );
    return appendAudit(
      { ...state, sfgProduction: updated },
      actor,
      'sfgProduction',
      'UPDATE_SFG_QC',
      existing.entryNo,
      'SfgProduction',
      `Updated ${existing.entryNo} QC status to ${qcStatus}`
    );
  },

  // ---------------- ACTUAL SFG (RM CONSUMED & ACTUAL SFG PRODUCED) ----------------
  recordActualSfg(
    state: ErpDataState,
    input: {
      actualSfgId?: string;
      sfgProductionId?: string;
      jobCardId: string;
      actualSfgQty: number;
      rejectedSfgQty: number;
      scrapQty: number;
      batch: string;
      date: string;
      operator: string;
      warehouse: string;
      remarks: string;
      rmLines: Array<{
        rmItemId: string;
        actualQtyUsed: number;
      }>;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'actualSfg');

    const jc = state.jobCards.find((j) => j.id === input.jobCardId);
    if (!jc) throw new Error('Job Card not found.');
    if (jc.status === 'Pending Approval') {
      throw new Error(
        `Job Card ${jc.jobCardNo} is a partial-kit job card awaiting Admin approval.`
      );
    }
    if (jc.status === 'Cancelled' || jc.status === 'On Hold') {
      throw new Error(`Cannot record Actual SFG for Job Card in "${jc.status}" status.`);
    }

    const order = state.orders.find((o) => o.id === jc.orderId);
    const bom = order ? state.boms.find((b) => b.id === order.bomId) : undefined;
    if (!order || !bom) throw new Error('Linked Order or BOM not found.');

    const actualSfgQty = roundQty(input.actualSfgQty);
    const rejectedSfgQty = roundQty(input.rejectedSfgQty);
    const scrapQty = roundQty(input.scrapQty);
    if (actualSfgQty <= 0) throw new Error('Actual SFG produced must be greater than zero.');
    if (rejectedSfgQty < 0 || rejectedSfgQty > actualSfgQty) {
      throw new Error('Rejected SFG qty must be between 0 and Actual SFG produced.');
    }
    if (scrapQty < 0) throw new Error('Scrap quantity cannot be negative.');
    if (input.rmLines.length === 0) {
      throw new Error('Enter at least one Raw Material consumption line.');
    }

    const acceptedSfgQty = calcSfgAccepted(actualSfgQty, rejectedSfgQty);

    const existingActual = input.actualSfgId
      ? state.actualSfg.find((a) => a.id === input.actualSfgId)
      : undefined;
    const linkedSfgpId = input.sfgProductionId ?? existingActual?.sfgProductionId;
    const linkedSfgp = linkedSfgpId
      ? state.sfgProduction.find((p) => p.id === linkedSfgpId)
      : undefined;

    // Rate lookup
    const rmRates: Record<string, number> = {};
    state.rmStock.forEach((r) => {
      rmRates[r.rmItemId] = r.rate;
    });
    state.items.forEach((it) => {
      if (it.type === 'RM' && rmRates[it.id] === undefined) rmRates[it.id] = it.standardCost;
    });

    // Aggregate new RM lines by rmItemId
    const newRmQtyById: Record<string, number> = {};
    for (const line of input.rmLines) {
      if (!line.rmItemId) throw new Error('Raw Material item is required in every line.');
      if (line.actualQtyUsed < 0) {
        throw new Error('Raw Material actual quantity cannot be negative.');
      }
      newRmQtyById[line.rmItemId] = roundQty(
        (newRmQtyById[line.rmItemId] ?? 0) + line.actualQtyUsed
      );
    }

    const rmLines: ActualRmUsageLine[] = Object.entries(newRmQtyById).map(
      ([rmItemId, actualQtyUsed]) => {
        const rmItem = state.items.find((i) => i.id === rmItemId && i.type === 'RM');
        if (!rmItem) throw new Error(`Invalid Raw Material (${rmItemId}).`);
        const bomLine = bom.lines.find((bl) => bl.rmItemId === rmItemId);
        const bomStdQty = bomLine ? roundQty(actualSfgQty * bomLine.qtyPerUnit) : 0;
        const rate = rmRates[rmItemId] ?? rmItem.standardCost;
        return {
          rmItemId,
          rmCode: rmItem.code,
          rmName: rmItem.name,
          uom: rmItem.uom,
          bomStdQty,
          actualQtyUsed,
          rate,
          cost: roundQty(actualQtyUsed * rate, 2),
        };
      }
    );

    const prevRmQtyById: Record<string, number> = {};
    if (existingActual) {
      for (const l of existingActual.rmLines) {
        prevRmQtyById[l.rmItemId] = roundQty((prevRmQtyById[l.rmItemId] ?? 0) + l.actualQtyUsed);
      }
    } else if (linkedSfgp) {
      for (const l of linkedSfgp.consumptionLines) {
        prevRmQtyById[l.rmItemId] = roundQty((prevRmQtyById[l.rmItemId] ?? 0) + l.qty);
      }
    }

    const kitting = cloneKitting(state.kitting);
    const rmStockList = cloneRmStock(state.rmStock);
    const allRmIds = Array.from(
      new Set([...Object.keys(newRmQtyById), ...Object.keys(prevRmQtyById)])
    );

    const ledgerDeltas: Array<{
      rmItemId: string;
      rmCode: string;
      rmName: string;
      uom: string;
      delta: number;
      balanceAfter: number;
    }> = [];

    for (const rmItemId of allRmIds) {
      const nextQty = newRmQtyById[rmItemId] ?? 0;
      const prevQty = prevRmQtyById[rmItemId] ?? 0;
      const delta = roundQty(nextQty - prevQty);
      if (delta === 0) continue;

      const rmItem = state.items.find((i) => i.id === rmItemId);
      const orderRmKits = kitting.filter(
        (k) => k.orderId === order.id && k.rmItemId === rmItemId
      );

      if (orderRmKits.length > 0) {
        if (delta > 0) {
          const totalIssued = orderRmKits.reduce((s, k) => s + k.issued, 0);
          const totalConsumed = orderRmKits.reduce((s, k) => s + k.consumed, 0);
          const unconsumedWip = roundQty(totalIssued - totalConsumed);
          if (delta > unconsumedWip + 1e-6) {
            throw new Error(
              `Additional RM consumption (${delta} ${rmItem?.uom ?? ''}) for ${
                rmItem?.code ?? rmItemId
              } exceeds issued WIP (${unconsumedWip}). Issue more RM in Kitting first.`
            );
          }
          let rem = delta;
          for (const kl of orderRmKits) {
            if (rem <= 0) break;
            const avail = roundQty(kl.issued - kl.consumed);
            const take = roundQty(Math.min(avail, rem));
            kl.consumed = roundQty(kl.consumed + take);
            rem = roundQty(rem - take);
          }
        } else {
          // Return over-booked consumption back to WIP
          let remReturn = Math.abs(delta);
          for (const kl of orderRmKits) {
            if (remReturn <= 0) break;
            const giveBack = roundQty(Math.min(kl.consumed, remReturn));
            kl.consumed = roundQty(kl.consumed - giveBack);
            remReturn = roundQty(remReturn - giveBack);
          }
        }
        const remWip = roundQty(
          orderRmKits.reduce((s, k) => s + (k.issued - k.consumed), 0)
        );
        ledgerDeltas.push({
          rmItemId,
          rmCode: rmItem?.code ?? rmItemId,
          rmName: rmItem?.name ?? rmItemId,
          uom: rmItem?.uom ?? '',
          delta,
          balanceAfter: remWip,
        });
      } else {
        // Ad-hoc shop-floor RM not in Order BOM/Kitting -> adjust directly from RM Stock
        const rmRow = rmStockList.find((r) => r.rmItemId === rmItemId);
        if (!rmRow) throw new Error(`RM Stock record for ${rmItem?.code ?? rmItemId} not found.`);
        const free = calcFreeStock(rmRow.stock, rmRow.reserved);
        if (delta > 0 && delta > free) {
          throw new Error(
            `No negative stock allowed: ${rmRow.code} free stock is ${free} ${rmRow.uom}.`
          );
        }
        rmRow.stock = roundQty(rmRow.stock - delta);
        rmRow.lastUpdated = nowIso();
        ledgerDeltas.push({
          rmItemId,
          rmCode: rmRow.code,
          rmName: rmRow.name,
          uom: rmRow.uom,
          delta,
          balanceAfter: rmRow.stock,
        });
      }
    }

    // Reconcile SFG Stock
    const batch = input.batch.trim() || linkedSfgp?.batch || `${jc.sfgCode}-ACT`;
    const warehouse = input.warehouse.trim() || linkedSfgp?.warehouse || 'SFG-Floor-1';
    const prevAccepted = existingActual
      ? existingActual.acceptedSfgQty
      : linkedSfgp
        ? linkedSfgp.accepted
        : 0;
    const sfgDelta = roundQty(acceptedSfgQty - prevAccepted);

    const sfgStockList = state.sfgStock.map((s) => ({ ...s }));
    let sfgStockRow = sfgStockList.find(
      (s) => s.sfgItemId === jc.sfgItemId && s.batch === batch && s.orderId === order.id
    );
    if (sfgStockRow) {
      const nextProduced = roundQty(sfgStockRow.produced + sfgDelta);
      if (nextProduced < sfgStockRow.dispatched) {
        throw new Error(
          `Cannot reduce accepted SFG (${nextProduced}) below already dispatched Job Work qty (${sfgStockRow.dispatched}).`
        );
      }
      sfgStockRow.produced = nextProduced;
      sfgStockRow.available = roundQty(nextProduced - sfgStockRow.dispatched);
      sfgStockRow.lastUpdated = nowIso();
    } else {
      if (sfgDelta < 0) {
        throw new Error('Cannot record negative SFG stock.');
      }
      sfgStockRow = {
        id: uid('sfgs'),
        sfgItemId: jc.sfgItemId,
        code: jc.sfgCode,
        name: jc.sfgName,
        batch,
        orderId: order.id,
        orderNo: order.orderNo,
        warehouse,
        produced: acceptedSfgQty,
        dispatched: 0,
        available: acceptedSfgQty,
        lastUpdated: nowIso(),
      };
      sfgStockList.unshift(sfgStockRow);
    }

    const totalRmQty = roundQty(rmLines.reduce((s, l) => s + l.actualQtyUsed, 0));
    const totalRmCost = roundQty(rmLines.reduce((s, l) => s + l.cost, 0), 2);
    const syncedConsumptionLines = rmLines.map((l) => ({
      rmItemId: l.rmItemId,
      rmCode: l.rmCode,
      rmName: l.rmName,
      uom: l.uom,
      qty: l.actualQtyUsed,
      rate: l.rate,
      cost: l.cost,
    }));

    let nextSeq = state.docSequences;
    let sfgProduction = state.sfgProduction.map((p) => ({ ...p }));
    let finalSfgpId = linkedSfgp?.id;
    let finalSfgpEntryNo = linkedSfgp?.entryNo ?? '';

    if (linkedSfgp) {
      sfgProduction = sfgProduction.map((p) =>
        p.id === linkedSfgp.id
          ? {
              ...p,
              actual: actualSfgQty,
              accepted: acceptedSfgQty,
              rejected: rejectedSfgQty,
              scrap: scrapQty,
              consumptionTotal: totalRmQty,
              consumptionLines: syncedConsumptionLines,
              batch,
              date: input.date || p.date,
              operator: input.operator.trim() || p.operator,
              warehouse,
              remarks: input.remarks.trim() || p.remarks,
            }
          : p
      );
    } else {
      const sfgpGen = nextDocNumber(nextSeq, 'SFGP');
      nextSeq = sfgpGen.nextSequences;
      finalSfgpEntryNo = sfgpGen.docNo;
      const createdSfgp: SfgProductionRecord = {
        id: uid('sfgp'),
        entryNo: finalSfgpEntryNo,
        jobCardId: jc.id,
        jobCardNo: jc.jobCardNo,
        orderId: order.id,
        orderNo: order.orderNo,
        sfgItemId: jc.sfgItemId,
        sfgCode: jc.sfgCode,
        sfgName: jc.sfgName,
        planned: jc.plannedQty,
        actual: actualSfgQty,
        accepted: acceptedSfgQty,
        rejected: rejectedSfgQty,
        scrap: scrapQty,
        consumptionTotal: totalRmQty,
        consumptionLines: syncedConsumptionLines,
        batch,
        date: input.date || todayDate(),
        operator: input.operator.trim() || jc.operator,
        qcStatus: 'Passed',
        warehouse,
        remarks: input.remarks.trim(),
      };
      finalSfgpId = createdSfgp.id;
      sfgProduction = [createdSfgp, ...sfgProduction];
    }

    let actualNo = existingActual?.actualNo ?? '';
    let nextActualList: ActualSfgRecord[];
    if (existingActual) {
      nextActualList = state.actualSfg.map((a) =>
        a.id === existingActual.id
          ? {
              ...a,
              actualSfgQty,
              rejectedSfgQty,
              acceptedSfgQty,
              scrapQty,
              rmLines,
              totalRmQty,
              totalRmCost,
              batch,
              date: input.date || a.date,
              operator: input.operator.trim() || a.operator,
              warehouse,
              remarks: input.remarks.trim(),
              recordedBy: actor.name,
            }
          : a
      );
    } else {
      const actGen = nextDocNumber(nextSeq, 'ACT');
      nextSeq = actGen.nextSequences;
      actualNo = actGen.docNo;
      const newActual: ActualSfgRecord = {
        id: uid('act'),
        actualNo,
        sfgProductionId: finalSfgpId,
        sfgEntryNo: finalSfgpEntryNo,
        jobCardId: jc.id,
        jobCardNo: jc.jobCardNo,
        orderId: order.id,
        orderNo: order.orderNo,
        sfgItemId: jc.sfgItemId,
        sfgCode: jc.sfgCode,
        sfgName: jc.sfgName,
        plannedSfgQty: jc.plannedQty,
        actualSfgQty,
        rejectedSfgQty,
        acceptedSfgQty,
        scrapQty,
        rmLines,
        totalRmQty,
        totalRmCost,
        batch,
        date: input.date || todayDate(),
        operator: input.operator.trim() || jc.operator,
        warehouse,
        remarks: input.remarks.trim(),
        status: 'Confirmed',
        recordedBy: actor.name,
      };
      nextActualList = [newActual, ...state.actualSfg];
    }

    const totalAcceptedForJc = sfgProduction
      .filter((p) => p.jobCardId === jc.id)
      .reduce((s, p) => s + p.accepted, 0);
    const nextJcStatus: JobCardStatus =
      totalAcceptedForJc >= jc.plannedQty ? 'Completed' : 'In Progress';
    const updatedJobCards = state.jobCards.map((j) =>
      j.id === jc.id ? { ...j, status: nextJcStatus } : j
    );
    const updatedOrders = state.orders.map((o) =>
      o.id === order.id && (o.status === 'Kitting' || o.status === 'Planned')
        ? { ...o, status: 'In Production' as OrderStatus }
        : o
    );

    let nextState: ErpDataState = {
      ...state,
      docSequences: nextSeq,
      kitting,
      rmStock: rmStockList,
      sfgProduction,
      actualSfg: nextActualList,
      sfgStock: sfgStockList,
      jobCards: updatedJobCards,
      orders: updatedOrders,
    };

    for (const ld of ledgerDeltas) {
      nextState = appendLedger(nextState, actor, {
        itemType: 'RM',
        itemId: ld.rmItemId,
        itemCode: ld.rmCode,
        itemName: ld.rmName,
        batch,
        warehouse,
        movementType: 'RM_CONSUME',
        direction: ld.delta > 0 ? 'OUT' : 'IN',
        qty: Math.abs(ld.delta),
        balanceAfter: ld.balanceAfter,
        referenceType: 'Actual SFG',
        referenceNo: actualNo,
        orderNo: order.orderNo,
        remarks: `Actual RM adjustment ${ld.delta > 0 ? '+' : ''}${ld.delta} ${ld.uom} (${actualNo})`,
      });
    }

    if (sfgDelta !== 0) {
      nextState = appendLedger(nextState, actor, {
        itemType: 'SFG',
        itemId: jc.sfgItemId,
        itemCode: jc.sfgCode,
        itemName: jc.sfgName,
        batch,
        warehouse,
        movementType: 'SFG_PRODUCED',
        direction: sfgDelta > 0 ? 'IN' : 'OUT',
        qty: Math.abs(sfgDelta),
        balanceAfter: sfgStockRow.available,
        referenceType: 'Actual SFG',
        referenceNo: actualNo,
        orderNo: order.orderNo,
        remarks: `Actual SFG output variance ${sfgDelta > 0 ? '+' : ''}${sfgDelta} (${actualNo})`,
      });
    }

    return appendAudit(
      nextState,
      actor,
      'actualSfg',
      existingActual ? 'UPDATE_ACTUAL_SFG' : 'RECORD_ACTUAL_SFG',
      actualNo,
      'ActualSfg',
      `Confirmed Actual SFG ${actualNo} (${order.orderNo}): ${acceptedSfgQty} accepted ${jc.sfgCode}, RM Cost INR ${totalRmCost}`
    );
  },

  // ---------------- OUTSIDE JOB WORK ----------------
  createJobWorkDispatch(
    state: ErpDataState,
    input: {
      sfgStockId: string;
      jobCardId: string;
      vendorId: string;
      dispatchQty: number;
      date: string;
      challan?: string;
      expectedReturn: string;
      processingCharges: number;
      loadingSlip?: string;
      loadingSlipData?: string;
      vehicleNumber?: string;
      transporterName?: string;
      driverName?: string;
      driverContact?: string;
      remarks?: string;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'jobWork');

    const sfgStockList = state.sfgStock.map((s) => ({ ...s }));
    const sfgStock = sfgStockList.find((s) => s.id === input.sfgStockId);
    if (!sfgStock) throw new Error('SFG Stock batch not found.');

    const jc = state.jobCards.find((j) => j.id === input.jobCardId);
    const order = state.orders.find((o) => o.id === sfgStock.orderId);
    const vendor = state.vendors.find((v) => v.id === input.vendorId);
    if (!order) throw new Error('Order not found.');
    if (!vendor) throw new Error('Vendor not found.');
    const bom = state.boms.find((b) => b.id === order.bomId);
    const fg = state.items.find((i) => i.id === order.fgItemId);
    if (!fg || !bom) throw new Error('FG item or BOM not found.');

    const dispatchQty = roundQty(input.dispatchQty);
    if (dispatchQty <= 0) throw new Error('Dispatch quantity must be greater than zero.');
    if (dispatchQty > sfgStock.available) {
      throw new Error(
        `Dispatch qty (${dispatchQty}) cannot exceed SFG stock (${sfgStock.available} available in batch ${sfgStock.batch}).`
      );
    }

    let nextSeq = state.docSequences;
    let challan = input.challan?.trim() ?? '';
    if (!challan) {
      const chGen = nextDocNumber(nextSeq, 'CH');
      challan = chGen.docNo;
      nextSeq = chGen.nextSequences;
    }
    if (isDuplicateOutwardChallan(state, challan)) {
      throw new Error(`Duplicate challan number "${challan}" is not allowed.`);
    }

    const jwGen = nextDocNumber(nextSeq, 'JW');
    const jobWorkNo = jwGen.docNo;
    nextSeq = jwGen.nextSequences;

    sfgStock.dispatched = roundQty(sfgStock.dispatched + dispatchQty);
    sfgStock.available = roundQty(sfgStock.produced - sfgStock.dispatched);
    sfgStock.lastUpdated = nowIso();

    const jobWork: JobWorkRecord = {
      id: uid('jw'),
      jobWorkNo,
      orderId: order.id,
      orderNo: order.orderNo,
      jobCardId: jc?.id ?? '-',
      jobCardNo: jc?.jobCardNo ?? '-',
      vendorId: vendor.id,
      vendorName: vendor.name,
      sfgItemId: sfgStock.sfgItemId,
      sfgCode: sfgStock.code,
      fgItemId: fg.id,
      fgCode: fg.code,
      fgName: fg.name,
      dispatchQty,
      receivedQty: 0,
      vendorScrapQty: 0,
      vendorPending: calcVendorPending(dispatchQty, 0, 0),
      date: input.date || todayDate(),
      challan,
      batch: sfgStock.batch,
      expectedReturn: input.expectedReturn,
      processingCharges: roundQty(Math.max(0, input.processingCharges), 2),
      status: 'Dispatched',
      loadingSlip: input.loadingSlip?.trim() || '',
      loadingSlipData: input.loadingSlipData,
      vehicleNumber: input.vehicleNumber?.trim() || '',
      transporterName: input.transporterName?.trim() || '',
      driverName: input.driverName?.trim() || '',
      driverContact: input.driverContact?.trim() || '',
      remarks: input.remarks?.trim(),
    };

    const updatedOrders = state.orders.map((o) =>
      o.id === order.id && o.status !== 'Completed'
        ? { ...o, status: 'Outside Job Work' as OrderStatus }
        : o
    );

    let nextState: ErpDataState = {
      ...state,
      docSequences: nextSeq,
      sfgStock: sfgStockList,
      jobWorks: [jobWork, ...state.jobWorks],
      orders: updatedOrders,
    };

    nextState = appendLedger(nextState, actor, {
      itemType: 'SFG',
      itemId: sfgStock.sfgItemId,
      itemCode: sfgStock.code,
      itemName: sfgStock.name,
      batch: sfgStock.batch,
      warehouse: sfgStock.warehouse,
      movementType: 'SFG_DISPATCH_JW',
      direction: 'OUT',
      qty: dispatchQty,
      balanceAfter: sfgStock.available,
      referenceType: 'Job Work Challan',
      referenceNo: `${jobWorkNo} (${challan})`,
      orderNo: order.orderNo,
      remarks: `Dispatched ${dispatchQty} ${sfgStock.code} to ${vendor.name}`,
    });

    return appendAudit(
      nextState,
      actor,
      'jobWork',
      'CREATE_JOB_WORK',
      jobWorkNo,
      'JobWork',
      `Dispatched ${dispatchQty} ${sfgStock.code} to ${vendor.name} on Challan ${challan}${
        jobWork.vehicleNumber ? ` (Vehicle: ${jobWork.vehicleNumber})` : ''
      }`
    );
  },

  // ---------------- FG RECEIPT ----------------
  createFgReceipt(
    state: ErpDataState,
    input: {
      jobWorkId: string;
      fgItemId?: string;
      expected: number;
      received: number;
      vendorScrap: number;
      vendorChallan: string;
      date: string;
      location: string;
      remarks?: string;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'fgReceipt');

    const jwList = state.jobWorks.map((j) => ({ ...j }));
    const jw = jwList.find((j) => j.id === input.jobWorkId);
    if (!jw) throw new Error('Job Work record not found.');

    const selectedFg = input.fgItemId
      ? state.items.find((i) => i.id === input.fgItemId && i.type === 'FG')
      : undefined;
    if (input.fgItemId && !selectedFg) {
      throw new Error('Selected Finished Good item is invalid.');
    }
    const sfgItem = state.items.find((i) => i.id === jw.sfgItemId);
    const resolvedFgItemId = selectedFg?.id ?? jw.fgItemId;
    const resolvedFgCode = selectedFg?.code ?? jw.fgCode;
    const resolvedFgName = selectedFg?.name ?? jw.fgName;

    const received = roundQty(input.received);
    const expected = roundQty(input.expected);
    const vendorScrap = roundQty(input.vendorScrap);
    if (received <= 0) throw new Error('Received quantity must be greater than zero.');
    if (expected < 0) throw new Error('Expected quantity cannot be negative.');
    if (vendorScrap < 0) throw new Error('Vendor scrap cannot be negative.');

    const vendorChallan = input.vendorChallan.trim();
    if (!vendorChallan) throw new Error('Vendor Challan number is required.');
    if (isDuplicateVendorChallan(state, vendorChallan)) {
      throw new Error(`Duplicate vendor challan "${vendorChallan}" is not allowed.`);
    }

    const { short, excess } = calcReceiptVariance(expected, received);
    const { docNo: receiptNo, nextSequences } = nextDocNumber(state.docSequences, 'FGR');

    jw.receivedQty = roundQty(jw.receivedQty + received);
    jw.vendorScrapQty = roundQty(jw.vendorScrapQty + vendorScrap);
    jw.vendorPending = calcVendorPending(jw.dispatchQty, jw.receivedQty, jw.vendorScrapQty);
    jw.status = jw.vendorPending === 0 ? 'Completed' : 'Partially Received';

    const receipt: FgReceiptRecord = {
      id: uid('fgr'),
      receiptNo,
      jobWorkId: jw.id,
      jobWorkNo: jw.jobWorkNo,
      orderId: jw.orderId,
      orderNo: jw.orderNo,
      vendorId: jw.vendorId,
      vendorName: jw.vendorName,
      sfgItemId: jw.sfgItemId,
      sfgCode: sfgItem?.code ?? jw.sfgCode,
      sfgName: sfgItem?.name ?? jw.sfgCode,
      fgItemId: resolvedFgItemId,
      fgCode: resolvedFgCode,
      fgName: resolvedFgName,
      expected,
      received,
      accepted: 0, // Remains 0 until Lab Test Pass + Approval
      rejected: 0,
      vendorScrap,
      short,
      excess,
      batch: jw.batch,
      vendorChallan,
      date: input.date || todayDate(),
      location: input.location.trim() || 'QC-Hold-Bay-1',
      qcStatus: 'QC Hold',
      remarks: input.remarks?.trim(),
    };

    const updatedOrders = state.orders.map((o) =>
      o.id === jw.orderId && o.status !== 'Completed'
        ? { ...o, status: 'FG Received' as OrderStatus }
        : o
    );

    let nextState: ErpDataState = {
      ...state,
      docSequences: nextSequences,
      jobWorks: jwList,
      fgReceipts: [receipt, ...state.fgReceipts],
      orders: updatedOrders,
    };

    nextState = appendLedger(nextState, actor, {
      itemType: 'FG',
      itemId: resolvedFgItemId,
      itemCode: resolvedFgCode,
      itemName: resolvedFgName,
      batch: jw.batch,
      warehouse: receipt.location,
      movementType: 'FG_RECEIPT_HOLD',
      direction: 'HOLD',
      qty: received,
      balanceAfter: 0, // Not in Approved FG Stock until Lab Pass + Approval
      referenceType: 'FG Receipt',
      referenceNo: receiptNo,
      orderNo: jw.orderNo,
      remarks: `Received ${received} ${resolvedFgCode} (from ${sfgItem?.code ?? jw.sfgCode}) into QC Hold (Vendor Challan ${vendorChallan}; Short: ${short}, Excess: ${excess})`,
    });

    return appendAudit(
      nextState,
      actor,
      'fgReceipt',
      'CREATE_FG_RECEIPT',
      receiptNo,
      'FgReceipt',
      `Received ${received} ${resolvedFgCode} (from ${sfgItem?.code ?? jw.sfgCode}) from ${jw.vendorName} into QC Hold (JW: ${jw.jobWorkNo})`
    );
  },

  // ---------------- LAB TEST & QUALITY HOLD FLOW ----------------
  saveLabTest(
    state: ErpDataState,
    input: {
      testId?: string;
      receiptId: string;
      sampleQty: number;
      sampleDate: string;
      testDate: string;
      technician: string;
      parameters: LabParameter[];
      attachment: string;
      remarks: string;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'labTest');

    const receipt = state.fgReceipts.find((r) => r.id === input.receiptId);
    if (!receipt) throw new Error('FG Receipt not found.');
    if (receipt.qcStatus === 'Passed' || receipt.qcStatus === 'Rejected') {
      throw new Error(`FG Receipt ${receipt.receiptNo} is already finalized (${receipt.qcStatus}).`);
    }
    if (input.sampleQty <= 0 || input.sampleQty > receipt.received) {
      throw new Error(`Sample Qty must be between 1 and received qty (${receipt.received}).`);
    }
    if (input.parameters.length === 0) {
      throw new Error('At least one test parameter is required.');
    }

    const evaluatedParams = input.parameters.map(evaluateLabParameter);
    const summary = evaluateLabParametersSummary(evaluatedParams);

    const nextTestStatus: LabTestRecord['status'] = summary.hasMandatoryFailure
      ? 'Quality Hold'
      : 'Pending';
    const nextReceiptQcStatus: FgReceiptRecord['qcStatus'] = summary.hasMandatoryFailure
      ? 'Quality Hold'
      : 'Testing';

    const updatedReceipts = state.fgReceipts.map((r) =>
      r.id === receipt.id ? { ...r, qcStatus: nextReceiptQcStatus } : r
    );
    const updatedOrders = state.orders.map((o) =>
      o.id === receipt.orderId && o.status !== 'Completed'
        ? { ...o, status: 'QC Pending' as OrderStatus }
        : o
    );

    if (input.testId) {
      const existing = state.labTests.find((t) => t.id === input.testId);
      if (!existing) throw new Error('Lab Test not found.');
      if (existing.status === 'Passed' || existing.status === 'Rejected') {
        throw new Error(`Lab Test ${existing.testNo} is already ${existing.status}.`);
      }

      const updatedTests = state.labTests.map((t) =>
        t.id === input.testId
          ? {
              ...t,
              sampleQty: roundQty(input.sampleQty),
              sampleDate: input.sampleDate,
              testDate: input.testDate,
              technician: input.technician.trim(),
              parameters: evaluatedParams,
              attachment: input.attachment.trim(),
              remarks: input.remarks.trim(),
              status: nextTestStatus,
            }
          : t
      );

      return appendAudit(
        {
          ...state,
          labTests: updatedTests,
          fgReceipts: updatedReceipts,
          orders: updatedOrders,
        },
        actor,
        'labTest',
        summary.hasMandatoryFailure ? 'LAB_QUALITY_HOLD' : 'UPDATE_LAB_TEST',
        existing.testNo,
        'LabTest',
        `Updated Lab Test ${existing.testNo} (${nextTestStatus}, Failed params: ${summary.failedCount})`
      );
    }

    const { docNo: testNo, nextSequences } = nextDocNumber(state.docSequences, 'LAB');
    const newTest: LabTestRecord = {
      id: uid('lab'),
      testNo,
      receiptId: receipt.id,
      receiptNo: receipt.receiptNo,
      orderId: receipt.orderId,
      orderNo: receipt.orderNo,
      fgItemId: receipt.fgItemId,
      product: receipt.fgName,
      batch: receipt.batch,
      sampleQty: roundQty(input.sampleQty),
      sampleDate: input.sampleDate,
      testDate: input.testDate,
      technician: input.technician.trim(),
      parameters: evaluatedParams,
      attachment: input.attachment.trim(),
      remarks: input.remarks.trim(),
      approvedBy: '',
      approvalDate: '',
      status: nextTestStatus,
      attemptNo: 1,
    };

    return appendAudit(
      {
        ...state,
        docSequences: nextSequences,
        labTests: [newTest, ...state.labTests],
        fgReceipts: updatedReceipts,
        orders: updatedOrders,
      },
      actor,
      'labTest',
      summary.hasMandatoryFailure ? 'LAB_QUALITY_HOLD' : 'CREATE_LAB_TEST',
      testNo,
      'LabTest',
      `Created Lab Test ${testNo} for ${receipt.receiptNo} -> ${nextTestStatus}`
    );
  },

  retestLabTest(state: ErpDataState, testId: string, remarks: string): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'labTest');

    const test = state.labTests.find((t) => t.id === testId);
    if (!test) throw new Error('Lab Test not found.');
    if (test.status !== 'Quality Hold') {
      throw new Error('Retest can only be initiated from Quality Hold status.');
    }

    const resetParams: LabParameter[] = test.parameters.map((p) =>
      p.result === 'Fail' ? { ...p, actual: '', result: 'Pending' } : p
    );

    const updatedTests = state.labTests.map((t) =>
      t.id === testId
        ? {
            ...t,
            status: 'Retest' as const,
            attemptNo: t.attemptNo + 1,
            parameters: resetParams,
            remarks: remarks.trim() || t.remarks,
            testDate: todayDate(),
          }
        : t
    );

    const updatedReceipts = state.fgReceipts.map((r) =>
      r.id === test.receiptId ? { ...r, qcStatus: 'Retest' as const } : r
    );

    return appendAudit(
      { ...state, labTests: updatedTests, fgReceipts: updatedReceipts },
      actor,
      'labTest',
      'LAB_RETEST',
      test.testNo,
      'LabTest',
      `Initiated Retest #${test.attemptNo + 1} for ${test.testNo} (${test.receiptNo})`
    );
  },

  rejectLabTest(state: ErpDataState, testId: string, remarks: string): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'labTest');

    const test = state.labTests.find((t) => t.id === testId);
    if (!test) throw new Error('Lab Test not found.');
    if (test.status === 'Passed' || test.status === 'Rejected') {
      throw new Error(`Lab Test ${test.testNo} is already ${test.status}.`);
    }

    const receipt = state.fgReceipts.find((r) => r.id === test.receiptId);
    if (!receipt) throw new Error('Linked FG Receipt not found.');

    const updatedTests = state.labTests.map((t) =>
      t.id === testId
        ? {
            ...t,
            status: 'Rejected' as const,
            approvedBy: actor.name,
            approvalDate: todayDate(),
            remarks: remarks.trim() || t.remarks,
          }
        : t
    );

    const updatedReceipts = state.fgReceipts.map((r) =>
      r.id === receipt.id
        ? {
            ...r,
            qcStatus: 'Rejected' as const,
            accepted: 0,
            rejected: r.received,
            remarks: remarks.trim() || r.remarks,
          }
        : r
    );

    let nextState: ErpDataState = {
      ...state,
      labTests: updatedTests,
      fgReceipts: updatedReceipts,
    };

    nextState = appendLedger(nextState, actor, {
      itemType: 'FG',
      itemId: receipt.fgItemId,
      itemCode: receipt.fgCode,
      itemName: receipt.fgName,
      batch: receipt.batch,
      warehouse: receipt.location,
      movementType: 'FG_QC_REJECT',
      direction: 'OUT',
      qty: receipt.received,
      balanceAfter: 0,
      referenceType: 'Lab Test Reject',
      referenceNo: test.testNo,
      orderNo: receipt.orderNo,
      remarks: `Rejected ${receipt.received} ${receipt.fgCode} from QC Hold (${remarks || 'Failed Quality'})`,
    });

    return appendAudit(
      nextState,
      actor,
      'labTest',
      'LAB_REJECT',
      test.testNo,
      'LabTest',
      `Rejected batch ${receipt.batch} (${receipt.received} units) on ${test.testNo}`
    );
  },

  approveLabTest(
    state: ErpDataState,
    input: {
      testId: string;
      approvedBy?: string;
      approvalDate?: string;
      fgLocation?: string;
      remarks?: string;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'labTest');

    const test = state.labTests.find((t) => t.id === input.testId);
    if (!test) throw new Error('Lab Test not found.');
    if (test.status === 'Passed' || test.status === 'Rejected') {
      throw new Error(`Lab Test ${test.testNo} is already ${test.status}.`);
    }

    const summary = evaluateLabParametersSummary(test.parameters);
    if (summary.hasMandatoryFailure) {
      throw new Error(
        'Cannot approve Lab Test: one or more mandatory parameters failed. Trigger Retest or Reject.'
      );
    }
    if (summary.hasPendingMandatory || !summary.allMandatoryPassed) {
      throw new Error('Cannot approve Lab Test: all mandatory parameters must have a Pass result.');
    }

    const receipt = state.fgReceipts.find((r) => r.id === test.receiptId);
    if (!receipt) throw new Error('Linked FG Receipt not found.');
    if (receipt.qcStatus === 'Passed') {
      throw new Error(`Receipt ${receipt.receiptNo} was already approved into FG Stock.`);
    }

    const approvedBy = input.approvedBy?.trim() || actor.name;
    const approvalDate = input.approvalDate || todayDate();
    const targetLocation = input.fgLocation?.trim() || 'FG-Approved-WH';

    const updatedTests = state.labTests.map((t) =>
      t.id === test.id
        ? {
            ...t,
            status: 'Passed' as const,
            approvedBy,
            approvalDate,
            remarks: input.remarks?.trim() || t.remarks,
          }
        : t
    );

    const acceptedQty = receipt.received;
    const updatedReceipts = state.fgReceipts.map((r) =>
      r.id === receipt.id
        ? {
            ...r,
            qcStatus: 'Passed' as const,
            accepted: acceptedQty,
            rejected: 0,
          }
        : r
    );

    // Move stock to Approved FG Stock
    const fgStockList = state.fgStock.map((f) => ({ ...f }));
    let fgRow = fgStockList.find(
      (f) =>
        f.fgItemId === receipt.fgItemId &&
        f.batch === receipt.batch &&
        f.orderId === receipt.orderId
    );
    if (fgRow) {
      fgRow.approved = roundQty(fgRow.approved + acceptedQty);
      fgRow.available = calcFgAvailable(fgRow.approved, fgRow.reserved, fgRow.dispatched);
      fgRow.labTestId = test.id;
      fgRow.labRef = test.testNo;
      fgRow.location = targetLocation;
      fgRow.status = calcFgStockStatus(fgRow.approved, fgRow.reserved, fgRow.dispatched);
      fgRow.lastUpdated = nowIso();
    } else {
      fgRow = {
        id: uid('fgs'),
        fgItemId: receipt.fgItemId,
        code: receipt.fgCode,
        name: receipt.fgName,
        batch: receipt.batch,
        orderId: receipt.orderId,
        orderNo: receipt.orderNo,
        labTestId: test.id,
        labRef: test.testNo,
        approved: acceptedQty,
        reserved: 0,
        dispatched: 0,
        available: acceptedQty,
        location: targetLocation,
        status: calcFgStockStatus(acceptedQty, 0, 0),
        lastUpdated: nowIso(),
      };
      fgStockList.unshift(fgRow);
    }

    let nextState: ErpDataState = {
      ...state,
      labTests: updatedTests,
      fgReceipts: updatedReceipts,
      fgStock: fgStockList,
    };

    nextState = appendLedger(nextState, actor, {
      itemType: 'FG',
      itemId: receipt.fgItemId,
      itemCode: receipt.fgCode,
      itemName: receipt.fgName,
      batch: receipt.batch,
      warehouse: targetLocation,
      movementType: 'FG_APPROVED_IN',
      direction: 'IN',
      qty: acceptedQty,
      balanceAfter: fgRow.available,
      referenceType: 'Lab Approval',
      referenceNo: test.testNo,
      orderNo: receipt.orderNo,
      remarks: `Approved ${acceptedQty} ${receipt.fgCode} into FG Stock (${targetLocation})`,
    });

    return appendAudit(
      nextState,
      actor,
      'labTest',
      'LAB_APPROVE_TO_FG',
      test.testNo,
      'LabTest',
      `Approved Lab Test ${test.testNo}; moved ${acceptedQty} ${receipt.fgCode} to Approved FG Stock`
    );
  },

  recordLabResult(
    state: ErpDataState,
    input: {
      testId?: string;
      receiptId: string;
      testDate: string;
      testedBy: string;
      status: 'Pass' | 'Fail' | 'Hold';
      remarks: string;
    }
  ): ErpDataState {
    const receipt = state.fgReceipts.find((r) => r.id === input.receiptId);
    if (!receipt) throw new Error('FG Receipt not found.');
    const testedBy = input.testedBy.trim();
    if (!testedBy) throw new Error('Tested By is required.');

    const existing = input.testId
      ? state.labTests.find((t) => t.id === input.testId)
      : state.labTests.find((t) => t.receiptId === receipt.id);

    const paramResult = input.status === 'Pass' ? 'Pass' : 'Fail';
    const baseParams: LabParameter[] =
      existing && existing.parameters.length > 0
        ? existing.parameters.map((p) => {
            let actual = input.status === 'Pass' ? 'Pass' : input.status;
            if (input.status === 'Pass') {
              if (p.min !== undefined && p.max !== undefined) {
                actual = String(roundQty((p.min + p.max) / 2, 2));
              } else if (p.min !== undefined) {
                actual = String(p.min);
              } else if (p.max !== undefined) {
                actual = String(p.max);
              }
            }
            return {
              ...p,
              actual,
              result: paramResult,
            };
          })
        : [
            {
              id: 'p_qc',
              name: 'Lab Quality Inspection',
              specification: 'As per QC Standard',
              actual: input.status,
              unit: 'Result',
              mandatory: true,
              result: paramResult,
            },
          ];

    let nextState = erpService.saveLabTest(state, {
      testId: existing?.id,
      receiptId: receipt.id,
      sampleQty: existing?.sampleQty ?? (Math.min(5, receipt.received) || 1),
      sampleDate: existing?.sampleDate ?? receipt.date,
      testDate: input.testDate,
      technician: testedBy,
      parameters: baseParams,
      attachment: existing?.attachment ?? '',
      remarks: input.remarks,
    });

    const savedTest = existing
      ? nextState.labTests.find((t) => t.id === existing.id)!
      : nextState.labTests[0];

    if (input.status === 'Pass') {
      nextState = erpService.approveLabTest(nextState, {
        testId: savedTest.id,
        approvedBy: testedBy,
        approvalDate: input.testDate,
        fgLocation: 'FG-Approved-WH',
        remarks: input.remarks,
      });
    } else if (input.status === 'Fail') {
      nextState = erpService.rejectLabTest(
        nextState,
        savedTest.id,
        input.remarks || 'Failed lab inspection'
      );
    }

    return nextState;
  },

  // ---------------- FG STOCK & SALES DISPATCH ----------------
  reserveFgStock(state: ErpDataState, fgStockId: string, qtyInput: number): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'fgStock');

    const fgList = state.fgStock.map((f) => ({ ...f }));
    const fg = fgList.find((f) => f.id === fgStockId);
    if (!fg) throw new Error('FG Stock record not found.');

    const qty = roundQty(qtyInput);
    if (qty <= 0) throw new Error('Reserve quantity must be greater than zero.');
    if (qty > fg.available) {
      throw new Error(`No negative stock allowed: only ${fg.available} units available to reserve.`);
    }

    fg.reserved = roundQty(fg.reserved + qty);
    fg.available = calcFgAvailable(fg.approved, fg.reserved, fg.dispatched);
    fg.status = calcFgStockStatus(fg.approved, fg.reserved, fg.dispatched);
    fg.lastUpdated = nowIso();

    let nextState: ErpDataState = { ...state, fgStock: fgList };
    nextState = appendLedger(nextState, actor, {
      itemType: 'FG',
      itemId: fg.fgItemId,
      itemCode: fg.code,
      itemName: fg.name,
      batch: fg.batch,
      warehouse: fg.location,
      movementType: 'FG_RESERVE',
      direction: 'RESERVE',
      qty,
      balanceAfter: fg.available,
      referenceType: 'FG Reservation',
      referenceNo: fg.orderNo,
      orderNo: fg.orderNo,
      remarks: `Reserved ${qty} ${fg.code} for sales order ${fg.orderNo}`,
    });
    return appendAudit(
      nextState,
      actor,
      'fgStock',
      'RESERVE_FG',
      fg.orderNo,
      'FgStock',
      `Reserved ${qty} ${fg.code} (Batch ${fg.batch})`
    );
  },

  dispatchFgSales(
    state: ErpDataState,
    input: {
      fgStockId: string;
      qty: number;
      useReserved: boolean;
      customer: string;
      invoiceNo: string;
      vehicleNo: string;
      dispatchDate: string;
      remarks: string;
    }
  ): ErpDataState {
    const actor = getActiveUser(state);
    assertCanEditModule(actor, 'fgStock');

    const fgList = state.fgStock.map((f) => ({ ...f }));
    const fg = fgList.find((f) => f.id === input.fgStockId);
    if (!fg) throw new Error('FG Stock record not found.');

    const qty = roundQty(input.qty);
    if (qty <= 0) throw new Error('Dispatch quantity must be greater than zero.');

    if (input.useReserved) {
      if (qty > fg.reserved) {
        throw new Error(
          `Cannot dispatch ${qty} from reserved stock; only ${fg.reserved} units reserved.`
        );
      }
      fg.reserved = roundQty(fg.reserved - qty);
    } else if (qty > fg.available) {
      throw new Error(
        `No negative stock allowed: dispatch qty (${qty}) exceeds available FG stock (${fg.available}).`
      );
    }

    fg.dispatched = roundQty(fg.dispatched + qty);
    fg.available = calcFgAvailable(fg.approved, fg.reserved, fg.dispatched);
    if (fg.dispatched > fg.approved) {
      throw new Error('Dispatched quantity cannot exceed approved FG quantity.');
    }
    fg.status = calcFgStockStatus(fg.approved, fg.reserved, fg.dispatched);
    fg.lastUpdated = nowIso();

    const { docNo: dispatchNo, nextSequences } = nextDocNumber(state.docSequences, 'DSP');
    const dispatch: SalesDispatchRecord = {
      id: uid('dsp'),
      dispatchNo,
      fgStockId: fg.id,
      fgCode: fg.code,
      fgName: fg.name,
      batch: fg.batch,
      orderId: fg.orderId,
      orderNo: fg.orderNo,
      customer: input.customer.trim(),
      qty,
      dispatchDate: input.dispatchDate || todayDate(),
      invoiceNo: input.invoiceNo.trim(),
      vehicleNo: input.vehicleNo.trim(),
      dispatchedBy: actor.name,
      remarks: input.remarks.trim(),
    };

    const nextDispatches = [dispatch, ...state.salesDispatches];
    const order = state.orders.find((o) => o.id === fg.orderId);
    const totalDispatchedForOrder = nextDispatches
      .filter((d) => d.orderId === fg.orderId)
      .reduce((s, d) => s + d.qty, 0);

    const updatedOrders = state.orders.map((o) =>
      o.id === fg.orderId && order && totalDispatchedForOrder >= order.planningQty
        ? { ...o, status: 'Completed' as OrderStatus }
        : o
    );

    let nextState: ErpDataState = {
      ...state,
      docSequences: nextSequences,
      fgStock: fgList,
      salesDispatches: nextDispatches,
      orders: updatedOrders,
    };

    nextState = appendLedger(nextState, actor, {
      itemType: 'FG',
      itemId: fg.fgItemId,
      itemCode: fg.code,
      itemName: fg.name,
      batch: fg.batch,
      warehouse: fg.location,
      movementType: 'FG_SALES_DISPATCH',
      direction: 'OUT',
      qty,
      balanceAfter: fg.available,
      referenceType: 'Sales Dispatch',
      referenceNo: dispatchNo,
      orderNo: fg.orderNo,
      remarks: `Dispatched ${qty} ${fg.code} to ${dispatch.customer} (Inv ${dispatch.invoiceNo})`,
    });

    return appendAudit(
      nextState,
      actor,
      'fgStock',
      'FG_SALES_DISPATCH',
      dispatchNo,
      'SalesDispatch',
      `Dispatched ${qty} ${fg.code} to ${dispatch.customer} (Order ${fg.orderNo})`
    );
  },
};
