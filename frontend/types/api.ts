/**
 * API types shared by the whole frontend, mirroring the backend's
 * `backend/models` + response envelope. Money is ALWAYS integer paisa
 * (1 NPR = 100 paisa); never a float. Use `utils/money.ts` to format.
 */

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type KhataType = 'INDIVIDUAL' | 'OFFICE';
export type KhataStatus = 'ACTIVE' | 'OFFLINE';
/**
 * Office-only. DIRECT = the office itself is the payer (no bosses/staff);
 * GROUPS = bosses and their staff only (the office has no ledger);
 * MIXED = office ledger + bosses + staff coexist. Null for individuals and
 * for offices created before this field existed (treat as MIXED).
 */
export type BillingMode = 'DIRECT' | 'GROUPS' | 'MIXED';
export type BossStatus = 'ACTIVE' | 'INACTIVE';
export type ConsumerType = 'INDIVIDUAL' | 'BOSS' | 'STAFF' | 'OFFICE';
export type PaymentMethod = 'CASH' | 'DIGITAL' | 'OTHER';
export type DigitalChannel = 'ESEWA' | 'KHALTI' | 'BANK' | 'QR' | null;
export type BillStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OVERPAID';
export type BillScope = 'INDIVIDUAL' | 'BOSS_GROUP' | 'STAFF' | 'OFFICE';
export type EntryType = 'ORDER' | 'REVERSAL';
/** Serving size of an ordered line. `FULL` is the default/legacy value. */
export type ServingSize = 'HALF' | 'FULL';
/** Item serving configuration. `FULL_ONLY` is the default/legacy value. */
export type ServingMode = 'FULL_ONLY' | 'HALF_AND_FULL';

export function servingSizeLabel(size: ServingSize | null | undefined): string {
  return size === 'HALF' ? 'Half Plate' : 'Full Plate';
}

/**
 * One configurable serving of an item: a label ("Half Plate", "500 ml", "1 Cup"),
 * an optional unit, and its own price. `_id` is the stable order key.
 */
export interface ServingOption {
  _id: string;
  label: string;
  unit: string;
  pricePaisa: number;
  /** When true, the admin enters the amount at order time (e.g. Khaja). */
  isManualPrice?: boolean;
}

/**
 * The serving options an item offers, reading the new flexible `servings` list
 * and falling back to the legacy half/full fields for items created before it.
 * Mirrors the backend's `effectiveServings`.
 */
export function itemServings(item: Item): ServingOption[] {
  if (item.servings && item.servings.length > 0) {
    return item.servings.map((s) => ({ ...s, isManualPrice: Boolean(s.isManualPrice) }));
  }
  const unit = item.unit?.trim() || 'plate';
  const full: ServingOption = { _id: 'FULL', label: 'Full Plate', unit, pricePaisa: item.sellingPricePaisa };
  if (item.servingMode === 'HALF_AND_FULL' && item.halfPlatePricePaisa != null) {
    return [
      { _id: 'HALF', label: 'Half Plate', unit, pricePaisa: item.halfPlatePricePaisa },
      full,
    ];
  }
  return [full];
}

/**
 * The label to show next to an ordered line, preferring the snapshotted serving
 * label + unit and falling back to the legacy half/full text. Returns null for a
 * plain full plate so single-serving items stay uncluttered.
 */
export function servingLineLabel(row: {
  servingLabel?: string | null;
  servingUnit?: string | null;
  servingSize?: ServingSize | null;
}): string | null {
  const label = row.servingLabel?.trim();
  if (label) {
    if (label.toLowerCase() === 'full plate') return null;
    return row.servingUnit?.trim() ? `${label} (${row.servingUnit})` : label;
  }
  return row.servingSize === 'HALF' ? servingSizeLabel('HALF') : null;
}

export interface Khata {
  _id: string;
  khataCode: string;
  type: KhataType;
  displayName: string;
  phone: string;
  address: string;
  status: KhataStatus;
  startDate: string;
  endDate: string | null;
  billingStartDay: number;
  /** Offices only; null for individuals. */
  billingMode?: BillingMode | null;
  defaultStaffBillingResponsibility?: 'OFFICE' | 'SELF';
  openingBalancePaisa: number;
  notes: string;
  bossCount?: number;
  staffCount?: number;
  duePaisa?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Period {
  periodStart: string;
  periodEnd: string;
}

export interface Boss {
  _id: string;
  khataId: string;
  name: string;
  phone: string;
  address: string;
  openingBalancePaisa: number;
  isDefault: boolean;
  status: BossStatus;
  startDate: string;
  endDate: string | null;
  notes: string;
  duePaisa?: number;
  staffCount?: number;
}

export interface BossSummary {
  boss: Boss;
  staff: Staff[];
  duePaisa: number;
  bills?: Bill[];
  payments?: Payment[];
  consumption?: DailyConsumptionRow[];
}

export interface Staff {
  _id: string;
  khataId: string;
  bossId: string | null;
  billingResponsibility: 'OFFICE' | 'SELF';
  openingBalancePaisa: number;
  duePaisa?: number;
  bossName?: string;
  name: string;
  phone: string;
  address: string;
  status: BossStatus;
  startDate: string;
  endDate: string | null;
  notes: string;
}

export interface Item {
  _id: string;
  name: string;
  category: string;
  /** Flexible source of truth. Empty/absent for pre-flexible items. */
  servings?: ServingOption[];
  /** Legacy mirror, derived from `servings` on write. */
  servingMode: ServingMode;
  sellingPricePaisa: number;
  halfPlatePricePaisa: number | null;
  costPricePaisa: number | null;
  unit: string;
  isActive: boolean;
  description: string;
}

export interface ConsumptionTransaction {
  _id: string;
  transactionCode: string;
  khataId: string;
  bossId: string | null;
  payerStaffId?: string | null;
  consumerType: ConsumerType;
  consumerId: string;
  consumerNameSnapshot: string;
  consumerContextSnapshot: string;
  itemId: string;
  itemNameSnapshot: string;
  /** Order key of the chosen serving (option `_id`, or legacy HALF/FULL). */
  servingKey?: string | null;
  servingLabel?: string | null;
  servingUnit?: string | null;
  servingSize: ServingSize;
  unitPricePaisa: number;
  unitCostPaisa: number | null;
  quantity: number;
  totalPaisa: number;
  businessDate: string;
  entryType: EntryType;
  reversesTransactionId: string | null;
  status: 'ACTIVE' | 'VOIDED';
  voidReason?: string;
  notes: string;
  createdAt?: string;
}

export interface DailyConsumptionRow {
  _id?: string;
  khataId: string;
  bossId: string | null;
  payerStaffId?: string | null;
  consumerType: ConsumerType;
  consumerId: string;
  consumerName: string;
  consumerContext: string;
  itemId: string;
  itemName: string;
  servingKey?: string | null;
  servingLabel?: string | null;
  servingUnit?: string | null;
  servingSize: ServingSize;
  unitPricePaisa: number;
  unitCostPaisa: number | null;
  businessDate: string;
  quantity: number;
  totalPaisa: number;
}

export interface BillLineItem {
  businessDate: string;
  itemId: string;
  itemNameSnapshot: string;
  servingKey?: string | null;
  servingLabel?: string | null;
  servingUnit?: string | null;
  servingSize?: ServingSize;
  quantity: number;
  unitPricePaisa: number;
  totalPaisa: number;
}

export interface Bill {
  _id: string;
  billNumber: string;
  khataId: string;
  bossId: string | null;
  staffId?: string | null;
  scope: BillScope;
  payerNameSnapshot: string;
  periodStart: string;
  periodEnd: string;
  generatedAt: string;
  lineItems: BillLineItem[];
  consumptionTotalPaisa: number;
  previousDuePaisa: number;
  creditAppliedPaisa: number;
  totalPayablePaisa: number;
  paidPaisa: number;
  duePaisa: number;
  status: BillStatus;
  isVoided: boolean;
  voidReason?: string;
  voidedAt?: string;
}

export interface PaymentAllocation {
  billId: string;
  amountPaisa: number;
}

export interface Payment {
  _id: string;
  paymentCode: string;
  khataId: string;
  bossId: string | null;
  staffId?: string | null;
  payerNameSnapshot?: string;
  khataName?: string;
  amountPaisa: number;
  method: PaymentMethod;
  digitalChannel: DigitalChannel;
  paymentDate: string;
  receivedAt: string;
  reference: string;
  note: string;
  allocations: PaymentAllocation[];
  unallocatedPaisa: number;
  isVoided: boolean;
  voidReason?: string;
}

export interface ExpenseCategory {
  _id: string;
  name: string;
  isSystem: boolean;
  isActive: boolean;
}

export interface Expense {
  _id: string;
  categoryId: string;
  categoryName?: string;
  itemName: string;
  quantity: number;
  unit: string;
  amountPaisa: number;
  supplier: string;
  businessDate: string;
  receivedAt: string;
  paymentMethod: PaymentMethod;
  note: string;
}

export interface CanteenProfile {
  name: string;
  address: string;
  phone: string;
  panNumber: string;
  billingNote: string;
}

export interface CustomerSearchResult {
  consumerType: ConsumerType;
  consumerId: string;
  name: string;
  context: string;
  khataId: string;
  /** Human-facing account code; disambiguates people with the same name. */
  khataCode: string;
  khataName: string;
  bossId: string | null;
  isOfficeDirect: boolean;
  billingResponsibility?: 'OFFICE' | 'SELF';
  status: 'ACTIVE' | 'OFFLINE' | 'INACTIVE';
}

/**
 * One row of the global "Search khata" results (backend/services/account.service).
 * Unlike `CustomerSearchResult`, this also covers offices and carries the
 * account's own outstanding balance so the dashboard can rank by due.
 */
export interface AccountSearchResult {
  accountType: 'INDIVIDUAL' | 'OFFICE' | 'BOSS' | 'STAFF';
  accountId: string;
  name: string;
  khataId: string;
  khataCode: string;
  khataName: string;
  officeName: string | null;
  bossId: string | null;
  bossName: string | null;
  phone: string;
  status: 'ACTIVE' | 'OFFLINE' | 'INACTIVE';
  billingResponsibility: 'OFFICE' | 'SELF' | null;
  billingMode: string | null;
  duePaisa: number;
  context: string;
}

/** Whole-ledger totals for a khata profile's tabs. */
export interface KhataLedgerSummary {
  orderTotals: { count: number; quantity: number; amountPaisa: number };
  paymentTotals: {
    count: number;
    amountPaisa: number;
    cashPaisa: number;
    digitalPaisa: number;
    otherPaisa: number;
  };
  billTotals: {
    count: number;
    billedTotalPaisa: number;
    paidPaisa: number;
    outstandingPaisa: number;
    unpaid: number;
    partiallyPaid: number;
    paid: number;
    overpaid: number;
  };
}

/** Staff profile ledger returned by GET /staff/:id/summary. */
export interface StaffSummary {
  staff: Staff & {
    khataName: string;
    khataCode: string;
    bossName: string;
    bossPhone: string;
    officeStatus: string;
  };
  duePaisa: number;
  bills: Bill[];
  payments: Payment[];
  consumption: ConsumptionTransaction[];
}

export interface Admin {
  _id: string;
  name: string;
  email: string;
  role: AdminRole;
  /** Absent from the live session payload — only present on admin CRUD reads. */
  isActive?: boolean;
  lastLoginAt?: string | null;
  /** Staff-only identity fields; empty/absent for admin accounts. */
  username?: string;
  staffCode?: string;
  phone?: string;
  jobTitle?: string;
  joiningDate?: string;
  employmentStatus?: EmploymentStatus;
  /** True when an admin reset the password — the portal forces a change. */
  mustChangePassword?: boolean;
}

/** Payer key — PLAN §2. */
export interface PayerRef {
  khataId: string;
  bossId: string | null;
}

// ---- Staff portal ----

export type AdminRole = 'ADMIN' | 'STAFF';
export type EmploymentStatus = 'ACTIVE' | 'INACTIVE';
export type PaymentRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type CustomerRequestType = 'INDIVIDUAL' | 'OFFICE' | 'EMPLOYEE';
export type CustomerRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** A staff LOGIN account (canteen worker), not the ledger staff of an office. */
export interface StaffUser {
  _id: string;
  name: string;
  email: string;
  role: AdminRole;
  username: string;
  staffCode: string;
  phone: string;
  address: string;
  jobTitle: string;
  salaryPaisa: number;
  employmentStatus: EmploymentStatus;
  joiningDate: string;
  emergencyContact: string;
  notes: string;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string | null;
}

export interface StaffOrderLine {
  itemId: string;
  itemNameSnapshot: string;
  servingKey: string;
  servingLabel: string;
  servingUnit: string;
  servingSize: ServingSize;
  quantity: number;
  unitPricePaisa: number;
  totalPaisa: number;
  /** ConsumptionTransaction this line wrote — traceability for the receipt. */
  transactionId: string | null;
}

/** Receipt header grouping the lines of one staff-entered order. */
export interface StaffOrder {
  _id: string;
  orderCode: string;
  khataId: string;
  bossId: string | null;
  staffId: string | null;
  consumerType: ConsumerType;
  consumerId: string;
  consumerNameSnapshot: string;
  consumerContextSnapshot: string;
  lines: StaffOrderLine[];
  totalPaisa: number;
  businessDate: string;
  paidImmediately: boolean;
  paymentRequestId: string | null;
  recordedBy: string | null;
  recordedByNameSnapshot: string;
  notes: string;
  createdAt: string | null;
}

export interface StaffOrderSummary {
  todayOrderCount: number;
  todaySalesPaisa: number;
  pendingPaymentRequests: number;
  pendingCustomerRequests: number;
  recentOrders: StaffOrder[];
}

/** A receipt handed in for verification; it becomes a Payment on approval. */
export interface PaymentRequest {
  _id: string;
  requestCode: string;
  khataId: string;
  bossId: string | null;
  staffId: string | null;
  payerNameSnapshot: string;
  amountPaisa: number;
  method: PaymentMethod;
  digitalChannel: DigitalChannel;
  paymentDate: string;
  reference: string;
  note: string;
  sourceOrderId: string | null;
  status: PaymentRequestStatus;
  submittedBy: string | null;
  submittedByNameSnapshot: string;
  reviewedByNameSnapshot: string;
  reviewedAt: string | null;
  decisionReason: string;
  paymentId: string | null;
  createdAt: string | null;
}

/** A proposed new customer/office/employee awaiting admin approval. */
export interface CustomerRequest {
  _id: string;
  requestCode: string;
  requestType: CustomerRequestType;
  name: string;
  phone: string;
  address: string;
  notes: string;
  officeKhataId: string | null;
  bossId: string | null;
  billingMode: BillingMode | null;
  billingStartDay: number | null;
  startDate: string;
  status: CustomerRequestStatus;
  duplicateReference: string;
  submittedBy: string | null;
  submittedByNameSnapshot: string;
  reviewedByNameSnapshot: string;
  reviewedAt: string | null;
  decisionReason: string;
  createdKhataId: string | null;
  createdStaffId: string | null;
  createdAt: string | null;
}

export interface VisitorOrderLine {
  itemId: string;
  itemNameSnapshot: string;
  servingKey: string;
  servingLabel: string;
  servingUnit: string;
  servingSize: ServingSize;
  quantity: number;
  unitPricePaisa: number;
  totalPaisa: number;
}

/** Walk-in sale kept out of the credit ledger, pruned after its month. */
export interface VisitorOrder {
  _id: string;
  visitCode: string;
  designation: string;
  visitorName: string;
  visitorPhone: string;
  notes: string;
  businessDate: string;
  lines: VisitorOrderLine[];
  totalPaisa: number;
  amountPaidPaisa: number;
  duePaisa: number;
  recordedBy: string | null;
  recordedByNameSnapshot: string;
  retentionDeleteAfter: string;
  createdAt: string | null;
}

export interface CustomerOutstanding {
  consumerType: ConsumerType;
  consumerId: string;
  name: string;
  context: string;
  khataId: string;
  bossId: string | null;
  staffId: string | null;
  billedPaisa: number;
  paidPaisa: number;
  duePaisa: number;
  openingBalancePaisa: number;
  billCount: number;
  status: 'ACTIVE' | 'OFFLINE';
}

export interface AnalyticsOverview {
  from: string;
  to: string;
  outstandingDuesPaisa: number;
  creditSalesPaisa: number;
  visitorSalesPaisa: number;
  totalSalesPaisa: number;
  verifiedCollectionsPaisa: number;
  visitorPaidPaisa: number;
  visitorDuePaisa: number;
  orderCount: number;
  visitorCount: number;
  dailySeries: Array<{
    date: string;
    creditSalesPaisa: number;
    visitorSalesPaisa: number;
    collectionsPaisa: number;
  }>;
}

export interface MonthlySummary {
  _id: string;
  periodKey: string;
  periodStart: string;
  periodEnd: string;
  totalSalesPaisa: number;
  creditSalesPaisa: number;
  temporaryVisitorSalesPaisa: number;
  temporaryVisitorPaidPaisa: number;
  verifiedCollectionsPaisa: number;
  orderCount: number;
  temporaryVisitorCount: number;
  isFinalized: boolean;
  generatedAt: string;
  finalizedAt?: string | null;
}

export interface RetentionRun {
  _id: string;
  jobName: string;
  status: 'RUNNING' | 'SUCCESS' | 'FAILED';
  dryRun: boolean;
  startedAt: string;
  finishedAt?: string | null;
  scanned: number;
  deleted: number;
  details?: Record<string, unknown> | null;
  error?: string | null;
}

/** Result of a retention job run (backend/services/retention.service). */
export interface RetentionResult {
  dryRun: boolean;
  summarizedMonths: string[];
  visitorOrdersScanned: number;
  visitorOrdersDeleted: number;
  paidDetailsScanned: number;
  paidDetailsDeleted: number;
}
