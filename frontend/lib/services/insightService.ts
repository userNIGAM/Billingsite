import { apiClient } from '../apiClient';
import { paged, unwrap, type ListResult } from './base';
import type {
  AccountSearchResult,
  CanteenProfile,
  ConsumerType,
  CustomerOutstanding,
  CustomerSearchResult,
  PageMeta,
  ServingSize,
} from '../../types/api';

export interface OutstandingRow {
  khataId: string;
  khataName: string;
  type: string;
  status: string;
  duePaisa: number;
  openingBalancePaisa: number;
  lastPaymentDate: string | null;
}

export interface DashboardRecentOrder {
  _id: string;
  transactionCode: string;
  consumerType: string;
  consumerName: string;
  consumerContext: string;
  itemName: string;
  servingLabel: string;
  quantity: number;
  totalPaisa: number;
  businessDate: string;
  createdAt: string;
}

export interface DashboardRecentPayment {
  _id: string;
  paymentCode: string;
  khataId: string;
  khataName: string;
  payerName: string;
  amountPaisa: number;
  method: string;
  digitalChannel: string | null;
  paymentDate: string;
  reference: string;
  createdAt: string;
}

export interface DashboardOverview {
  todaySalesPaisa: number;
  monthSalesPaisa: number;
  todayExpensesPaisa: number;
  monthExpensesPaisa: number;
  outstandingDuesPaisa: number;
  totalDuePaisa: number;
  totalActiveKhatas: number;
  activeOffices: number;
  activeIndividuals: number;
  collectionsToday: { cash: number; digital: number; other: number; total: number };
  collectionsMonth: { cash: number; digital: number; other: number; total: number };
  totalOrders: number;
  totalCollectionsPaisa: number;
  billStatus: {
    unpaid: number;
    partiallyPaid: number;
    paid: number;
    overpaid: number;
    voided: number;
  };
  recentOrders: DashboardRecentOrder[];
  recentPayments: DashboardRecentPayment[];
  topOutstanding: OutstandingRow[];
  profitLoss: {
    revenuePaisa: number;
    cogsPaisa: number;
    costCoveragePct: number;
    grossProfitEstimated: boolean;
    grossProfitPaisa: number;
    operatingExpensePaisa: number;
    netProfitPaisa: number;
    cashSurplusPaisa: number;
  };
  salesExpenseSeries: Array<{ date: string; salesPaisa: number; expensePaisa: number }>;
  topItems: Array<{
    itemId: string;
    name: string;
    servingKey?: string | null;
    servingLabel?: string | null;
    servingUnit?: string | null;
    servingSize: ServingSize;
    quantity: number;
    revenuePaisa: number;
    costPaisa: number;
  }>;
}

export const dashboardService = {
  async overview(signal?: AbortSignal): Promise<DashboardOverview> {
    return apiClient.get<DashboardOverview>('/dashboard/overview', undefined, signal);
  },

  async outstanding(signal?: AbortSignal): Promise<ListResult<OutstandingRow>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: OutstandingRow[] }>(
      '/dashboard/outstanding',
      undefined,
      signal
    );
    return paged(data, meta);
  },
};

/**
 * Global account search across individuals, offices, bosses and staff. Used by
 * the dashboard "Search khata" box; matches name, phone and khata code.
 */
export const accountService = {
  async search(q: string, includeOffline = true, signal?: AbortSignal): Promise<AccountSearchResult[]> {
    const data = await apiClient.get<{ accounts: AccountSearchResult[] }>(
      '/khatas/search',
      { q, includeOffline, limit: 12 },
      signal
    );
    return data.accounts ?? [];
  },
};

export const customerService = {
  /**
   * Unified search across individuals, bosses, and staff. Offline consumers are
   * excluded unless `includeOffline` is set — they can't take new orders.
   */
  async search(q: string, includeOffline = false, signal?: AbortSignal): Promise<CustomerSearchResult[]> {
    const data = await apiClient.get<{ customers: CustomerSearchResult[] }>(
      '/customers/search',
      { q, includeOffline },
      signal
    );
    return data.customers ?? [];
  },

  /**
   * Live balance for one consumer: billed due plus opening balance (only when
   * nothing has been billed yet, so the opening balance is never counted
   * twice). Mirrors the ledger's own rules.
   */
  async outstanding(
    consumerType: ConsumerType,
    consumerId: string,
    signal?: AbortSignal
  ): Promise<CustomerOutstanding> {
    return apiClient.get<CustomerOutstanding>('/customers/outstanding', { consumerType, consumerId }, signal);
  },
};

export const settingsService = {
  async getProfile(signal?: AbortSignal): Promise<CanteenProfile> {
    const data = await apiClient.get<{ profile: CanteenProfile }>('/settings/profile', undefined, signal);
    return unwrap<CanteenProfile>(data, 'profile');
  },

  async updateProfile(input: Partial<CanteenProfile>): Promise<CanteenProfile> {
    const data = await apiClient.patch<{ profile: CanteenProfile }>('/settings/profile', input);
    return unwrap<CanteenProfile>(data, 'profile');
  },
};

// ---- Reports ----

export type ReportGroup = 'day' | 'item' | 'office';

export interface SalesReport {
  from: string;
  to: string;
  totalSalesPaisa: number;
  groups: Array<{
    date?: string;
    itemName?: string;
    servingKey?: string | null;
    servingLabel?: string | null;
    servingUnit?: string | null;
    servingSize?: ServingSize;
    quantity?: number;
    revenuePaisa: number;
    _id?: unknown;
  }>;
}

export interface ExpenseReport {
  from: string;
  to: string;
  totalExpensePaisa: number;
  byCategory: Array<{ categoryName: string; amountPaisa: number }>;
  byDay: Array<{ date: string; amountPaisa: number }>;
}

export interface ProfitLossReport {
  from: string;
  to: string;
  revenue: number;
  cogs: number;
  costCoveragePct: number;
  grossProfitEstimated: boolean;
  grossProfit: number;
  operatingExpense: number;
  netProfit: number;
  cashSurplus: number;
  collected: number;
  outstanding: number;
}

export interface CollectionsReport {
  from: string;
  to: string;
  cashPaisa: number;
  cashCount: number;
  digitalPaisa: number;
  digitalCount: number;
  otherPaisa: number;
  otherCount: number;
  totalPaisa: number;
  byChannel: Array<{ channel: string; amountPaisa: number }>;
}

export interface ItemReportRow {
  itemName: string;
  servingKey?: string | null;
  servingLabel?: string | null;
  servingUnit?: string | null;
  servingSize: ServingSize;
  quantity: number;
  revenuePaisa: number;
  costPaisa: number;
}

export interface CustomerReportRow {
  khataId: string;
  khataName: string;
  type: string;
  status: string;
  consumptionTotalPaisa: number;
  billedPaisa: number;
  paidPaisa: number;
  outstandingPaisa: number;
}

export interface OfficeReportRow {
  khataId: string;
  officeName: string;
  status: string;
  staffCount: number;
  bossCount: number;
  consumptionTotalPaisa: number;
  billedPaisa: number;
  paidPaisa: number;
  outstandingPaisa: number;
}

export const reportService = {
  sales(params: { from?: string; to?: string; groupBy?: ReportGroup }, signal?: AbortSignal) {
    return apiClient.get<SalesReport>('/reports/sales', { ...params }, signal);
  },

  expenses(params: { from?: string; to?: string }, signal?: AbortSignal) {
    return apiClient.get<ExpenseReport>('/reports/expenses', { ...params }, signal);
  },

  profitLoss(params: { from?: string; to?: string }, signal?: AbortSignal) {
    return apiClient.get<ProfitLossReport>('/reports/profit-loss', { ...params }, signal);
  },

  collections(params: { from?: string; to?: string }, signal?: AbortSignal) {
    return apiClient.get<CollectionsReport>('/reports/collections', { ...params }, signal);
  },

  async items(params: { from?: string; to?: string }, signal?: AbortSignal): Promise<ItemReportRow[]> {
    const data = await apiClient.get<{ rows: ItemReportRow[] }>('/reports/items', { ...params }, signal);
    return data.rows ?? [];
  },

  async customers(signal?: AbortSignal): Promise<CustomerReportRow[]> {
    const data = await apiClient.get<{ rows: CustomerReportRow[] }>('/reports/customers', undefined, signal);
    return data.rows ?? [];
  },

  async offices(signal?: AbortSignal): Promise<OfficeReportRow[]> {
    const data = await apiClient.get<{ rows: OfficeReportRow[] }>('/reports/offices', undefined, signal);
    return data.rows ?? [];
  },

  outstanding(signal?: AbortSignal) {
    return apiClient.get<{ rows: OutstandingRow[] }>('/reports/outstanding', undefined, signal);
  },
};

export interface AuditLog {
  _id: string;
  adminId: string;
  adminNameSnapshot: string;
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ip?: string;
  createdAt: string;
}

export const auditService = {
  /** Returns `data` as a bare array (not `{ rows }`) — normalized by `paged`. */
  async list(
    params: { entity?: string; entityId?: string; adminId?: string; page?: number; limit?: number },
    signal?: AbortSignal
  ): Promise<ListResult<AuditLog>> {
    const { data, meta } = await apiClient.getWithMeta<AuditLog[]>(
      '/audit-logs',
      { ...params },
      signal
    );
    return paged(data, meta);
  },
};

export type { PageMeta };
