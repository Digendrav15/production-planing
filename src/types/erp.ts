export type ThemeName = 'Teal' | 'Indigo' | 'Plum' | 'Forest' | 'Graphite';
export type ColorMode = 'light' | 'dark';

export type UserRole = 'Admin' | 'Planner' | 'Store' | 'Production' | 'QC';

export type ModuleKey =
  | 'dashboard'
  | 'orders'
  | 'kitting'
  | 'jobCards'
  | 'sfgProduction'
  | 'actualSfg'
  | 'jobWork'
  | 'fgReceipt'
  | 'labTest'
  | 'fgStock'
  | 'rmStock'
  | 'bomMaster'
  | 'itemMaster'
  | 'vendorMaster'
  | 'master'
  | 'costing'
  | 'reports'
  | 'auditTrail'
  | 'usersRoles';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  active: boolean;
  lastLogin: string;
}

export type ItemType = 'RM' | 'SFG' | 'FG';

export interface ItemMaster {
  id: string;
  code: string;
  name: string;
  type: ItemType;
  sku: string;
  category: string;
  uom: string;
  standardCost: number;
  reorderLevel: number;
  warehouse: string;
  hsnCode: string;
  specs: string;
  active: boolean;
}

export interface BomLine {
  id: string;
  rmItemId: string;
  rmCode: string;
  rmName: string;
  qtyPerUnit: number;
  uom: string;
  scrapPercent: number;
}

export interface BomMaster {
  id: string;
  bomCode: string;
  fgItemId: string;
  fgCode: string;
  fgName: string;
  sfgItemId: string;
  sfgCode: string;
  sfgName: string;
  version: string;
  effectiveDate: string;
  status: 'Active' | 'Draft' | 'Obsolete';
  lines: BomLine[];
  remarks: string;
}

export interface VendorMaster {
  id: string;
  code: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  specialization: string;
  leadTimeDays: number;
  ratePerUnit: number;
  rating: number;
  status: 'Active' | 'Inactive';
}

export interface CustomerMaster {
  id: string;
  code: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
  status: 'Active' | 'Inactive';
}

export interface TransporterMaster {
  id: string;
  code: string;
  name: string;
  contactPerson: string;
  phone: string;
  vehicleTypes: string;
  gstin: string;
  status: 'Active' | 'Inactive';
}

export type OrderProductType = 'Semi Finish' | 'Finish Good' | 'Raw Material';
export type OrderPriority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type OrderStatus =
  | 'Draft'
  | 'Planned'
  | 'Kitting'
  | 'In Production'
  | 'Outside Job Work'
  | 'FG Received'
  | 'QC Pending'
  | 'Completed'
  | 'Delayed'
  | 'Cancelled';

export interface ProductionOrder {
  id: string;
  orderNo: string;
  customer: string;
  poNo: string;
  productType?: OrderProductType;
  fgItemId: string;
  product: string;
  sku: string;
  bomId: string;
  bomRef: string;
  orderQty: number;
  planningQty: number;
  orderDate: string;
  deliveryDate: string;
  priority: OrderPriority;
  status: OrderStatus;
  remarks: string;
  createdBy: string;
  createdAt: string;
}

export interface RmStockRecord {
  id: string;
  rmItemId: string;
  code: string;
  name: string;
  category: string;
  uom: string;
  stock: number;
  reserved: number;
  reorderLevel: number;
  rate: number;
  batch: string;
  warehouse: string;
  lastUpdated: string;
}

export type KitStatus = 'Pending' | 'Partial' | 'Full' | 'Closed';

export interface KittingRecord {
  id: string;
  kitNo: string;
  orderId: string;
  orderNo: string;
  rmItemId: string;
  materialCode: string;
  materialName: string;
  uom: string;
  required: number;
  reserved: number;
  issued: number;
  consumed: number;
  batch: string;
  warehouse: string;
  kitStatus: KitStatus;
  issueDate: string;
}

export type JobCardStatus =
  | 'Pending Approval'
  | 'Released'
  | 'In Progress'
  | 'Completed'
  | 'On Hold'
  | 'Cancelled';

export type ShiftType = 'Morning' | 'Afternoon' | 'Night';

export interface JobCard {
  id: string;
  jobCardNo: string;
  orderId: string;
  orderNo: string;
  kitNo: string;
  sfgItemId: string;
  sfgCode: string;
  sfgName: string;
  plannedQty: number;
  materialIssuedSummary: string;
  maxProducibleAtCreation: number;
  startDate: string;
  endDate: string;
  machine: string;
  shift: ShiftType;
  operator: string;
  status: JobCardStatus;
  isPartialKit: boolean;
  adminApprovedBy?: string;
  adminApprovedAt?: string;
  remarks?: string;
}

export type SfgQcStatus = 'Pending' | 'Passed' | 'Partial' | 'Rejected';

export interface RmConsumptionLine {
  rmItemId: string;
  rmCode: string;
  rmName: string;
  uom: string;
  qty: number;
  rate: number;
  cost: number;
}

export interface SfgProductionRecord {
  id: string;
  entryNo: string;
  jobCardId: string;
  jobCardNo: string;
  orderId: string;
  orderNo: string;
  sfgItemId: string;
  sfgCode: string;
  sfgName: string;
  planned: number;
  actual: number;
  accepted: number;
  rejected: number;
  scrap: number;
  consumptionTotal: number;
  consumptionLines: RmConsumptionLine[];
  batch: string;
  date: string;
  operator: string;
  qcStatus: SfgQcStatus;
  warehouse: string;
  remarks: string;
}

export interface ActualRmUsageLine {
  rmItemId: string;
  rmCode: string;
  rmName: string;
  uom: string;
  bomStdQty: number;
  actualQtyUsed: number;
  rate: number;
  cost: number;
}

export interface ActualSfgRecord {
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
  rmLines: ActualRmUsageLine[];
  totalRmQty: number;
  totalRmCost: number;
  batch: string;
  date: string;
  operator: string;
  warehouse: string;
  remarks: string;
  status: 'Confirmed';
  recordedBy: string;
}

export interface SfgStockRecord {
  id: string;
  sfgItemId: string;
  code: string;
  name: string;
  batch: string;
  orderId: string;
  orderNo: string;
  warehouse: string;
  produced: number;
  dispatched: number;
  available: number;
  lastUpdated: string;
}

export type JobWorkStatus = 'Dispatched' | 'Partially Received' | 'Completed' | 'Closed';

export interface JobWorkRecord {
  id: string;
  jobWorkNo: string;
  orderId: string;
  orderNo: string;
  jobCardId: string;
  jobCardNo: string;
  vendorId: string;
  vendorName: string;
  sfgItemId: string;
  sfgCode: string;
  fgItemId: string;
  fgCode: string;
  fgName: string;
  dispatchQty: number;
  receivedQty: number;
  vendorScrapQty: number;
  vendorPending: number;
  date: string;
  challan: string;
  batch: string;
  expectedReturn: string;
  processingCharges: number;
  status: JobWorkStatus;
  loadingSlip?: string;
  loadingSlipData?: string;
  vehicleNumber?: string;
  transporterName?: string;
  driverName?: string;
  driverContact?: string;
  remarks?: string;
}

export type ReceiptQcStatus =
  | 'QC Hold'
  | 'Testing'
  | 'Quality Hold'
  | 'Passed'
  | 'Rejected'
  | 'Retest';

export interface FgReceiptRecord {
  id: string;
  receiptNo: string;
  jobWorkId: string;
  jobWorkNo: string;
  orderId: string;
  orderNo: string;
  vendorId: string;
  vendorName: string;
  sfgItemId?: string;
  sfgCode?: string;
  sfgName?: string;
  fgItemId: string;
  fgCode: string;
  fgName: string;
  expected: number;
  received: number;
  accepted: number;
  rejected: number;
  vendorScrap: number;
  short: number;
  excess: number;
  batch: string;
  vendorChallan: string;
  date: string;
  location: string;
  qcStatus: ReceiptQcStatus;
  remarks?: string;
}

export type LabParamResult = 'Pass' | 'Fail' | 'Pending';

export interface LabParameter {
  id: string;
  name: string;
  specification: string;
  min?: number;
  max?: number;
  actual: string;
  unit: string;
  mandatory: boolean;
  result: LabParamResult;
}

export type LabTestStatus = 'Pending' | 'Quality Hold' | 'Retest' | 'Passed' | 'Rejected';

export interface LabTestRecord {
  id: string;
  testNo: string;
  receiptId: string;
  receiptNo: string;
  orderId: string;
  orderNo: string;
  fgItemId: string;
  product: string;
  batch: string;
  sampleQty: number;
  sampleDate: string;
  testDate: string;
  technician: string;
  parameters: LabParameter[];
  attachment: string;
  remarks: string;
  approvedBy: string;
  approvalDate: string;
  status: LabTestStatus;
  attemptNo: number;
}

export type FgStockStatus = 'Available' | 'Partially Reserved' | 'Reserved' | 'Dispatched' | 'Low Stock';

export interface FgStockRecord {
  id: string;
  fgItemId: string;
  code: string;
  name: string;
  batch: string;
  orderId: string;
  orderNo: string;
  labTestId: string;
  labRef: string;
  approved: number;
  reserved: number;
  dispatched: number;
  available: number;
  location: string;
  status: FgStockStatus;
  lastUpdated: string;
}

export interface SalesDispatchRecord {
  id: string;
  dispatchNo: string;
  fgStockId: string;
  fgCode: string;
  fgName: string;
  batch: string;
  orderId: string;
  orderNo: string;
  customer: string;
  qty: number;
  dispatchDate: string;
  invoiceNo: string;
  vehicleNo: string;
  dispatchedBy: string;
  remarks: string;
}

export type StockMovementType =
  | 'RM_GRN_IN'
  | 'RM_ADJUSTMENT'
  | 'RM_RESERVE'
  | 'RM_UNRESERVE'
  | 'RM_ISSUE_KIT'
  | 'RM_CONSUME'
  | 'SFG_PRODUCED'
  | 'SFG_DISPATCH_JW'
  | 'FG_RECEIPT_HOLD'
  | 'FG_QC_REJECT'
  | 'FG_APPROVED_IN'
  | 'FG_RESERVE'
  | 'FG_UNRESERVE'
  | 'FG_SALES_DISPATCH';

export interface StockLedgerTransaction {
  id: string;
  transactionNo: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  itemType: ItemType;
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

export interface AuditTrailEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  module: ModuleKey;
  action: string;
  documentNo: string;
  entityType: string;
  details: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
}

export interface ErpDataState {
  currentUserId: string;
  users: UserAccount[];
  items: ItemMaster[];
  boms: BomMaster[];
  vendors: VendorMaster[];
  customers: CustomerMaster[];
  transporters: TransporterMaster[];
  orders: ProductionOrder[];
  rmStock: RmStockRecord[];
  kitting: KittingRecord[];
  jobCards: JobCard[];
  sfgProduction: SfgProductionRecord[];
  actualSfg: ActualSfgRecord[];
  sfgStock: SfgStockRecord[];
  jobWorks: JobWorkRecord[];
  fgReceipts: FgReceiptRecord[];
  labTests: LabTestRecord[];
  fgStock: FgStockRecord[];
  salesDispatches: SalesDispatchRecord[];
  stockLedger: StockLedgerTransaction[];
  auditTrail: AuditTrailEntry[];
  docSequences: Record<string, number>;
}
