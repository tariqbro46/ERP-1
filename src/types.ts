export type VoucherType = 'Sales' | 'Purchase' | 'Payment' | 'Receipt' | 'Contra' | 'Journal' | 'Credit Note' | 'Debit Note' | 'Physical Stock' | 'Stock Journal';
export type UserRole = 'Founder' | 'Marketing Manager' | 'Marketing' | 'Admin' | 'Manager' | 'Staff' | 'Viewer';
export type AuthTemplate = 'softr' | 'softr-split' | 'split' | 'glass' | 'enterprise';

export interface Company {
  id: string;
  name: string;
  logo_url?: string;
  vat_no?: string;
  base_currency: string;
  financial_year_start: string;
  financial_year_end: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  subscriptionStatus: 'active' | 'inactive' | 'trial';
  planType: 'monthly' | 'yearly' | 'free';
  planId?: string;
  expiryDate: string;
  isAccessEnabled: boolean;
  extraFeatures?: string[];
  customLimits?: {
    vouchers?: number;
    items?: number;
    ledgers?: number;
    users?: number;
    godowns?: number;
    employees?: number;
    storageMb?: number;
    multiCurrency?: boolean;
    rolePermissions?: boolean;
  };
  limitRequestAccess?: {
    enabled: boolean;
    invitedBy?: string;
    invitedByEmail?: string;
    invitedAt?: any;
    message?: string;
    suggestedDimensions?: LimitDimensionKey[];
    activeRequestId?: string;
    lastApprovedAt?: string;
    lastDecision?: LimitUpgradeDecision;
  };
  createdBy?: string;
  ownerId?: string;
  createdAt?: any;
  created_at?: any;
  companyCreatedAt?: any;
  booksBeginningFrom?: string;
  subscriptionStartDate?: any;
  startDate?: any;
  periodStart?: any;
  periodFrom?: any;
  activatedAt?: any;
  subscriptionEndDate?: any;
  endDate?: any;
  periodEnd?: any;
  periodTo?: any;
  subscriptionHistory?: any[];
  autoRenew?: boolean;
  quotaLimit?: number;
  quotaUsed?: number;
  quotaReads?: number;
  quotaWrites?: number;
  quotaDeletes?: number;
  quotaHourly?: Record<string, { reads?: number; writes?: number; deletes?: number }>;
  quotaDisplayRule?: 'always' | 'exceed_50';
  quotaExceededMsg?: string;
  forceRefreshAt?: number;
  enableDaybookDateHighlight?: boolean;
  search_config?: {
    placeholder?: string;
    showShortcut?: boolean;
    helpText?: string;
    iconColor?: string;
  };
}

export interface Ledger {
  id: string;
  name: string;
  alias?: string;
  group_id: string;
  group_name: string;
  nature: 'Asset' | 'Liability' | 'Income' | 'Expense';
  opening_balance: number;
  current_balance: number;
  vat_no?: string;
  currency?: string;
  mailing_name?: string;
  address?: string;
  division?: string;
  country?: string;
  postal_code?: string;
  primary_mobile?: string;
  email?: string;
  website?: string;
  contact_name?: string;
  contact_phone?: string;
  contact_email?: string;
  bank_account_no?: string;
  bank_code?: string;
  bank_name?: string;
  credit_limit?: number;
  mill_warehouses?: LedgerMillWarehouse[];
}

export interface LedgerMillWarehouse {
  id: string;
  name: string;
  location: string;
  phone: string;
}

export interface BankDetails {
  transaction_type: 'Cheque' | 'e-Fund Transfer' | 'Others';
  instrument_no?: string;
  instrument_date?: string;
  bank_name?: string;
}

export interface Voucher {
  id: string;
  v_type: VoucherType;
  v_no: string;
  v_date: string;
  narration: string;
  total_amount: number;
  tax_amount?: number;
  discount_amount?: number;
  currency?: string;
  exchange_rate?: number;
  salesperson_id?: string;
  serial_no?: number;
  auto_serial_no?: number;
  entries: VoucherEntry[];
  inventory?: InventoryEntry[];
  bank_details?: BankDetails;
  mill_warehouse_id?: string;
  consignee_name?: string;
  consignee_address?: string;
  consignee_phone?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  companyId: string;
  target_amount?: number;
  permissions?: string[]; // List of feature labels or route paths
  quotaLimit?: number;
  quotaUsed?: number;
  accountCreatedAt?: any;
  createdAt?: any;
  created_at?: any;
  lastLoginAt?: any;
  lastActiveAt?: any;
  status?: string;
  emailVerified?: boolean;
  photoURL?: string;
  avatarPresetId?: string;
}

export interface VoucherEntry {
  ledger_id: string;
  ledger_name: string;
  debit: number;
  credit: number;
}

export interface InventoryEntry {
  item_id: string;
  item_name?: string;
  qty: number;
  free_qty?: number;
  rate: number;
  amount: number;
  discount_percent?: number;
  tax_percent?: number;
  batch_no?: string;
  expiry_date?: string;
  godown_id?: string;
  description?: string;
  entry_type?: 'Consumption' | 'Production';
}

export interface Item {
  id: string;
  name: string;
  unit_name: string;
  unit_id?: string;
  part_no?: string;
  description?: string;
  current_stock: number;
  avg_cost: number;
  opening_qty?: number;
  opening_rate?: number;
  opening_godowns?: { godown_id: string, qty: number }[];
  barcode?: string;
  category?: string;
  category_id?: string;
  group_id?: string;
  group_name?: string;
  low_stock_threshold?: number;
  tax_percent?: number;
  scheme_qty?: number;
  scheme_free_qty?: number;
}

export interface Employee {
  id: string;
  employeeId?: string; // Custom ID like EMP001
  companyId: string;
  name: string;
  designation: string;
  department?: string;
  joiningDate: string;
  basicSalary: number;
  allowances?: number;
  deductions?: number;
  contactNumber?: string;
  phone?: string; // Alias for contactNumber if needed
  email?: string;
  address?: string;
  status: 'Active' | 'Inactive' | 'On Leave' | 'Resigned';
  fatherName?: string;
  motherName?: string;
  bloodGroup?: string;
  nidNumber?: string;
  passportNo?: string;
  drivingLicense?: string;
  presentAddress?: string;
  permanentAddress?: string;
  bankName?: string;
  bankBranch?: string;
  bankAccountNumber?: string;
  bankRoutingNumber?: string;
  emergencyContactName?: string;
  emergencyContactRelation?: string;
  emergencyContactPhone?: string;
  emergencyContact2Name?: string;
  emergencyContact2Relation?: string;
  emergencyContact2Phone?: string;
  emergencyContact3Name?: string;
  emergencyContact3Relation?: string;
  emergencyContact3Phone?: string;
  joining_date?: string; // Standard format from firebase
  resignation_date?: string;
  salaryIncrements?: SalaryIncrement[];
  photo?: string;
  role?: string;
  createdAt: any;
  updatedAt?: any;
}

export interface SalaryIncrement {
  id: string;
  effectiveDate: string;
  previousSalary: number;
  newSalary: number;
  incrementAmount: number;
  incrementType: 'Fixed' | 'Percentage';
  notes?: string;
  createdAt?: any;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error' | 'system_update' | 'announcement';
  targetType: 'all' | 'company' | 'user';
  targetId?: string; // companyId or userId
  scheduledAt?: any; // timestamp
  sentAt?: any; // timestamp
  status: 'draft' | 'scheduled' | 'sent';
  readBy?: string[]; // Array of user IDs who have read this notification
  createdBy: string;
  createdAt: any;
  updatedAt?: any;
  releaseKey?: string;
  releaseVersion?: string;
  commitSha?: string;
  source?: string;
}

export interface Attendance {
  id: string;
  companyId: string;
  employeeId: string;
  employeeName: string;
  date: string;
  status: 'Present' | 'Absent' | 'Leave' | 'Half Day' | 'Holiday';
  overtimeHours: number;
  notes?: string;
  createdAt: any;
}

export interface EmployeeGroup {
  id: string;
  companyId: string;
  name: string;
  description?: string;
  createdAt?: any;
}

export interface PayHead {
  id: string;
  companyId: string;
  name: string;
  type: 'Earning' | 'Deduction';
  calculationType: 'Fixed' | 'On Attendance' | 'Percentage' | 'On Overtime';
  basePayHeadId?: string; // For percentage calculation
  percentage?: number;
  expenseLedgerId?: string;
  ratePerHour?: number;
  description?: string;
  createdAt: any;
}

export interface SalaryStructure {
  id: string;
  companyId: string;
  targetType?: 'Employee' | 'Group';
  employeeId?: string;
  groupId?: string;
  payHeadId: string;
  payHeadName: string;
  amount: number;
  percentage?: number;
  effectiveFrom?: string;
  createdAt: any;
}

export interface SalarySheet {
  id: string;
  companyId: string;
  employeeId: string;
  employeeName: string;
  month: string; // YYYY-MM
  basicSalary: number;
  allowances: number;
  deductions: number;
  advanceDeduction: number;
  loanDeduction: number;
  netSalary: number;
  paymentStatus: 'Pending' | 'Paid';
  paymentDate?: string;
  paymentMethod?: string;
  voucherId?: string; // Reference to the payment voucher
  journalVoucherId?: string; // Reference to the journal voucher
  journalVoucherNo?: string;
  type?: 'Salary' | 'Bonus';
  bonusType?: string; // Eid-ul-Fitr, Eid-ul-Adha, etc.
  presentDays?: number;
  totalDays?: number;
  overtimeHours?: number;
  overtimeAmount?: number;
  payBreakdown?: {
    payHeadId: string;
    payHeadName: string;
    type: 'Earning' | 'Deduction';
    amount: number;
  }[];
  createdAt: any;
}

export interface Advance {
  id: string;
  companyId: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  date: string;
  reason?: string;
  status: 'Pending' | 'Deducted' | 'Cancelled';
  deductedInMonth?: string; // YYYY-MM
  voucherId?: string;
  createdAt: any;
}

export interface Loan {
  id: string;
  companyId: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  date: string;
  interestRate?: number;
  totalRepayable: number;
  monthlyEMI: number;
  remainingBalance: number;
  status: 'Active' | 'Closed' | 'Cancelled';
  voucherId?: string;
  createdAt: any;
}

export type OrderStatus = 'Pending' | 'Printing' | 'Completed' | 'Delivered' | 'Cancelled';
export type PrintType = 'Analog' | 'Digital';
export type OrderType = 'Production' | 'Sales';

export interface OrderItem {
  itemId: string;
  itemName: string;
  quantity: number;
  price: number; // Negotiated Price
  printDesign?: string;
  printType?: PrintType;
  isDoubleSided?: boolean;
  machineId?: string;
  machineName?: string;
  finishedItemId?: string;
  finishedItemName?: string;
}

export interface PrintingOrder {
  id: string;
  companyId: string;
  clientId: string;
  clientName: string;
  orderType: OrderType;
  items: OrderItem[];
  // Legacy fields for backward compatibility during migration
  itemId?: string;
  itemName?: string;
  printDesign?: string;
  quantity?: number;
  price?: number;
  printType?: PrintType;
  isDoubleSided?: boolean;
  machineId?: string;
  machineName?: string;
  finishedItemId?: string;
  finishedItemName?: string;
  
  deliveryDate: string;
  deliveryTime?: string;
  deliveryLocation: string;
  receivedBy?: string;
  orderNumber?: string;
  shift?: string;
  totalAmount: number;
  status: OrderStatus;
  notes?: string;
  isConvertedToFinishGoods?: boolean;
  isConvertedToSalesVoucher?: boolean;
  createdAt: any;
  updatedAt?: any;
}

export interface ReportConfig {
  showNarration: boolean;
  format: 'Condensed' | 'Detailed';
  showInventoryDetails: boolean;
  showStockDescriptions: boolean;
  showPaymentMode: boolean;
  showBankDetails: boolean;
  showCostCentre: boolean;
  showEnteredBy: boolean;
  showRunningBalance: boolean;
  ledgerDisplayName: 'Alias (Name)' | 'Alias Only' | 'Name (Alias)' | 'Name Only';
  sortingMethod: 'Alphabetical (A to Z)' | 'Alphabetical (Z to A)' | 'Amount (Decreasing)' | 'Amount (Increasing)' | 'Default' | 'Auto Serial No' | 'In Sequence of entry' | 'Voucher Number (Ascending)' | 'Voucher Number (Descending)' | 'Voucher Number (Sequence of A - Z)' | 'Voucher Number (Sequence of Z - A)';
  enableStripeView: boolean;
}

export interface CompanySettings {
  companyId: string;
  companyName?: string;
  companyAddress?: string;
  printPhone?: string;
  printEmail?: string;
  printWebsite?: string;
  daybookConfig?: ReportConfig;
  ledgerConfig?: ReportConfig;
}

export type MachineStatus = 'Idle' | 'Busy' | 'Maintenance';

export interface PrintingMachine {
  id: string;
  companyId: string;
  name: string;
  type: 'Analog' | 'Digital' | 'Both';
  status: MachineStatus;
  location?: string; // room/godown/factory
  capacityPerHour?: number;
  capacityUnit?: string;
  shift?: string;
  inChargeId?: string;
  inChargeName?: string;
  operatorId?: string;
  operatorName?: string;
  assistantOperatorId?: string;
  assistantOperatorName?: string;
  laborerIds?: string[];
  laborerNames?: string[];
  currentOrderId?: string;
  currentOrderName?: string;
  lastMaintenance?: string;
  createdAt: any;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  tier: number; // 1: Bronze, 2: Silver, 3: Gold, 4: Platinum
  description: string;
  priceMonthly: number;
  priceYearly: number;
  discount?: {
    type: 'percentage' | 'fixed';
    value: number;
  };
  features: string[]; // List of feature IDs
  featureLimits?: Record<string, string>; // Maps feature ID to limit description text (e.g., "up to 5 godowns")
  limits: {
    vouchers: number; // -1 for unlimited
    items: number;
    ledgers: number;
    users: number;
    godowns: number;
    multiCurrency: boolean;
    rolePermissions: boolean;
  };
  supportType?: 'Email' | 'Chat' | 'Phone' | 'Dedicated Manager';
  supportHours?: string;
  trainingIncluded?: boolean;
  customReports?: boolean;
  apiAccess?: boolean;
  setupFee?: number;
  customDomain?: boolean;
  createdAt: any;
  updatedAt?: any;
}

export interface SubscriptionOrder {
  id: string;
  companyId: string;
  companyName: string;
  planId: string;
  planName: string;
  planType: 'monthly' | 'yearly';
  amount: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  requestedBy: string;
  requestedByName: string;
  paymentMethod?: string;
  notes?: string;
  founderNotes?: string;
  periodFrom?: string;
  periodTo?: string;
  approvedAt?: any;
  currency?: string;
  invoiceOrRefNo?: string;
  createdAt: any;
  updatedAt?: any;
}

export interface SubscriptionHistoryEntry {
  id: string;
  eventDate: string | null;
  actionType: 'purchased' | 'renewed' | 'upgraded' | 'trial' | 'pending' | 'rejected' | 'cancelled' | 'active';
  planName: string;
  planType: string;
  periodFrom: string | null;
  periodTo: string | null;
  amountPaid: number | null;
  currency?: string;
  paymentStatus: string;
  invoiceOrRefNo: string;
  notes?: string;
  source: 'order' | 'company_record';
}

export type LimitDimensionKey =
  | 'ledgers'
  | 'vouchers'
  | 'items'
  | 'users'
  | 'godowns'
  | 'employees'
  | 'storageMb'
  | 'quotaLimit';

export type LimitUpgradeRequestStatus =
  | 'invited'
  | 'pending'
  | 'approved'
  | 'partially_approved'
  | 'rejected'
  | 'cancelled';

export interface LimitUpgradeRequestItem {
  key: LimitDimensionKey;
  currentLimit: number;
  currentUsage?: number;
  requestedLimit: number;
  approvedLimit?: number;
}

export interface LimitUpgradeRequest {
  id: string;
  companyId: string;
  companyName: string;
  source: 'user_request' | 'founder_invited';
  status: LimitUpgradeRequestStatus;
  requestedBy: string;
  requestedByName?: string;
  requestedByEmail?: string;
  reason?: string;
  items: LimitUpgradeRequestItem[];
  founderNote?: string;
  reviewedBy?: string;
  reviewedByEmail?: string;
  reviewedAt?: any;
  invitedMessage?: string;
  expiresAt?: any;
  cancelledBy?: string;
  cancelledAt?: any;
  createdAt: any;
  updatedAt?: any;
}

export interface LimitUpgradeHistoryChange {
  key: LimitDimensionKey;
  oldValue: number;
  requestedValue: number;
  newValue: number;
}

export interface LimitUpgradeHistoryEntry {
  id: string;
  companyId: string;
  companyName: string;
  requestId: string;
  action: 'approved' | 'partially_approved' | 'rejected' | 'direct_override' | 'invited' | 'cancelled';
  changes: LimitUpgradeHistoryChange[];
  reviewerUid: string;
  reviewerEmail?: string;
  decisionNote?: string;
  createdAt: any;
}

export interface LimitUpgradeDecision {
  decisionId: string;
  requestId: string;
  status: 'approved' | 'partially_approved' | 'rejected';
  title: string;
  message: string;
  decisionNote?: string;
  changes?: LimitUpgradeHistoryChange[];
  decidedAt: string;
}

export interface MenuItemConfig {
  id: string;
  to: string;
  icon: string; // Name of the lucide icon
  label: string;
  labelKey: string;
  feature?: string;
  adminOnly?: boolean;
  superAdminOnly?: boolean;
  permission?: string;
  hidden?: boolean;
  children?: MenuItemConfig[];
}

export interface MenuGroupConfig {
  id: string;
  group: string;
  groupKey: string;
  items: MenuItemConfig[];
  to?: string;
  hidden?: boolean;
}

export interface MenuConfig {
  groups: MenuGroupConfig[];
  updatedAt: any;
}

export interface ErrorLog {
  id: string;
  userId?: string;
  userEmail?: string;
  companyId?: string;
  message: string;
  stack?: string;
  componentName?: string;
  path: string;
  browserInfo: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  status: 'new' | 'investigating' | 'resolved' | 'ignored';
  timestamp: any;
  metadata?: Record<string, any>;
  aiStatus?: 'idle' | 'requested' | 'fixing' | 'fixed' | 'failed';
}

export interface TaxRate {
  id: string;
  companyId: string;
  name: string;
  rate: number;
  type: 'GST' | 'VAT' | 'Service Tax' | 'Sales Tax';
  description?: string;
  isActive: boolean;
  createdAt: any;
  updatedAt?: any;
}

export interface Lead {
  id: string;
  companyId: string;
  name: string;
  email?: string;
  phone?: string;
  source?: string;
  status: 'New' | 'Qualified' | 'Proposal' | 'Negotiation' | 'Won' | 'Lost';
  estimatedValue?: number;
  convertedLedgerId?: string;
  convertedLedgerName?: string;
  convertedOrderId?: string;
  assignedTo?: string;
  assignedToName?: string;
  notes?: string;
  lastContactDate?: any;
  createdAt: any;
  updatedAt: any;
}

export interface Interaction {
  id: string;
  companyId: string;
  leadId: string;
  userId: string;
  userName: string;
  type: 'Call' | 'Email' | 'Meeting' | 'Note';
  details: string;
  date: any;
  createdAt: any;
}

export interface PurchaseOrder {
  id: string;
  companyId: string;
  supplierId: string;
  supplierName: string;
  date: string;
  poNumber: string;
  items: {
    itemId: string;
    itemName: string;
    qty: number;
    rate: number;
    amount: number;
  }[];
  totalAmount: number;
  status: 'Pending' | 'Ordered' | 'Partial' | 'Received' | 'Cancelled';
  notes?: string;
  expectedDeliveryDate?: string;
  linkedVoucherId?: string;
  createdAt: any;
  updatedAt: any;
}

export interface Batch {
  id: string;
  batch_no: string;
  item_id: string;
  item_name?: string;
  godown_id?: string;
  godown_name?: string;
  notes?: string;
  companyId: string;
  expiry_date?: string;
  mfg_date?: string;
  current_qty: number;
  createdAt: any;
  updatedAt?: any;
}

export interface SerialNumber {
  id: string;
  serial_no?: string;
  item_id: string;
  item_name?: string;
  godown_id?: string;
  godown_name?: string;
  notes?: string;
  companyId: string;
  status: 'Available' | 'Sold' | 'Damaged' | 'Returned';
  soldVoucherId?: string;
  createdAt: any;
  updatedAt?: any;
}

export type AuditEventType = 
  | 'LOGIN' 
  | 'FAILED_LOGIN' 
  | 'UNAUTHORIZED_ACCESS_ATTEMPT' 
  | 'PERMISSION_DENIED' 
  | 'DATA_MUTATION' 
  | 'DATA_DELETION' 
  | 'QUOTA_OVERRIDE' 
  | 'ROLE_PRIVILEGE_CHANGE' 
  | 'SENSITIVE_EXPORT' 
  | 'SECURITY_ALERT';

export type AuditSeverity = 'low' | 'medium' | 'high' | 'critical';
export type AuditStatus = 'allowed' | 'blocked' | 'suspicious' | 'flagged';

export interface SystemAuditLog {
  id: string;
  timestamp: string; // ISO string or formatted
  eventType: AuditEventType;
  severity: AuditSeverity;
  status: AuditStatus;
  action: string;
  actor: {
    uid: string;
    email: string;
    displayName: string;
    role: string;
    companyId?: string;
    companyName?: string;
  };
  network: {
    ipAddress: string;
    userAgent: string;
    browser?: string;
    os?: string;
    device?: string;
    location?: string;
  };
  databaseTarget: {
    collectionName: string;
    documentId: string;
    operation: 'CREATE' | 'READ' | 'UPDATE' | 'DELETE' | 'EXECUTE';
  };
  changeHistory?: {
    hasDiff: boolean;
    previousState?: Record<string, any> | null;
    newState?: Record<string, any> | null;
    changedFields?: Array<{
      field: string;
      oldValue: any;
      newValue: any;
    }>;
  };
  threatDetails?: {
    reason: string;
    attackVector?: string;
    mitigationTaken: string;
  };
  metadata?: Record<string, any>;
}

export type AIByokProvider = 'gemini' | 'openai_compatible';

export interface AIByokConfig {
  provider: AIByokProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export interface AIByokTestResult {
  ok: boolean;
  latencyMs: number;
  model: string;
  message: string;
}
