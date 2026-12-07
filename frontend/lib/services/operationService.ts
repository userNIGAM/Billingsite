import { apiClient } from '../apiClient';
import { paged, unwrap, type ListResult } from './base';
import type {
  Bill,
  BillStatus,
  ConsumptionTransaction,
  ConsumerType,
  DailyConsumptionRow,
  Item,
  PayerRef,
  Payment,
  ServingMode,
  ServingSize,
} from '../../types/api';

// ---- Items ----

export interface ItemServingInput {
  label: string;
  unit?: string;
  pricePaisa: number;
  isManualPrice?: boolean;
}

export interface CreateItemInput {
  name: string;
  category: string;
  /** Flexible serving sizes. Preferred over the legacy fields below. */
  servings?: ItemServingInput[];
  servingMode?: ServingMode;
  sellingPricePaisa?: number;
  halfPlatePricePaisa?: number | null;
  costPricePaisa?: number | null;
  unit?: string;
  description?: string;
}

export const itemService = {
  async list(
    params: { q?: string; category?: string; isActive?: boolean; page?: number; limit?: number },
    signal?: AbortSignal
  ): Promise<ListResult<Item>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: Item[] }>(
      '/items',
      { ...params },
      signal
    );
    return paged(data, meta);
  },

  async detail(id: string, signal?: AbortSignal): Promise<Item> {
    const data = await apiClient.get<{ item: Item }>(`/items/${id}`, undefined, signal);
    return unwrap<Item>(data, 'item');
  },

  async create(input: CreateItemInput): Promise<Item> {
    const data = await apiClient.post<{ item: Item }>('/items', input);
    return unwrap<Item>(data, 'item');
  },

  async update(id: string, input: Partial<CreateItemInput>): Promise<Item> {
    const data = await apiClient.patch<{ item: Item }>(`/items/${id}`, input);
    return unwrap<Item>(data, 'item');
  },

  /** Soft delete — history keeps referencing the item. */
  async deactivate(id: string): Promise<Item> {
    const data = await apiClient.post<{ item: Item }>(`/items/${id}/deactivate`);
    return unwrap<Item>(data, 'item');
  },

  /**
   * Every active item, for the item pickers on Khaja, staff orders and visitor
   * sales. The API defaults to 20 rows a page, so fetching just page 1 hid
   * everything past the first 20 catalog items (Tea included) from the
   * "Find an item" search. Walk all pages and de-duplicate by id.
   */
  async listActive(signal?: AbortSignal): Promise<Item[]> {
    const limit = 100; // backend cap
    const first = await this.list({ isActive: true, page: 1, limit }, signal);
    const rows = [...first.rows];
    const seen = new Set(rows.map((item) => item._id));
    // Guard against a malformed page count turning this into a runaway loop.
    const totalPages = Math.min(Math.max(1, first.meta.totalPages), 100);
    for (let page = 2; page <= totalPages; page++) {
      const next = await this.list({ isActive: true, page, limit }, signal);
      for (const item of next.rows) {
        if (!seen.has(item._id)) {
          seen.add(item._id);
          rows.push(item);
        }
      }
    }
    return rows;
  },
};

// ---- Consumption (Khaja Record) ----

export interface RecordConsumptionInput {
  consumerType: ConsumerType;
  consumerId: string;
  itemId: string;
  /** The chosen serving option's `_id`. Preferred over the legacy `servingSize`. */
  servingKey?: string;
  servingSize?: ServingSize;
  quantity: number;
  /** Manual amount (paisa) for variable-price servings (e.g. Khaja). */
  unitPricePaisa?: number;
  businessDate?: string;
  notes?: string;
}

export interface RecordConsumptionResult {
  _id: string;
  transactionCode: string;
  consumerType: ConsumerType;
  consumerId: string;
  consumerName: string;
  context: string;
  itemName: string;
  servingKey?: string | null;
  servingLabel?: string | null;
  servingUnit?: string | null;
  servingSize: ServingSize;
  quantity: number;
  totalPaisa: number;
  businessDate: string;
}

export const consumptionService = {
  async record(input: RecordConsumptionInput): Promise<RecordConsumptionResult> {
    const data = await apiClient.post<{ transaction: RecordConsumptionResult }>('/consumption', input);
    return unwrap<RecordConsumptionResult>(data, 'transaction');
  },

  async list(
    params: {
      date?: string;
      from?: string;
      to?: string;
      khataId?: string;
      bossId?: string;
      staffId?: string;
      consumerId?: string;
      itemId?: string;
      entryType?: 'ORDER' | 'REVERSAL';
      page?: number;
      limit?: number;
    },
    signal?: AbortSignal
  ): Promise<ListResult<ConsumptionTransaction>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: ConsumptionTransaction[] }>(
      '/consumption',
      { ...params },
      signal
    );
    return paged(data, meta);
  },

  /** Aggregated by (consumer, date, item, price) — one row per item, not per tap. */
  async daily(
    params: { date?: string; khataId?: string; bossId?: string },
    signal?: AbortSignal
  ): Promise<DailyConsumptionRow[]> {
    const data = await apiClient.get<{ rows: DailyConsumptionRow[] }>('/consumption/daily', { ...params }, signal);
    return data.rows ?? [];
  },

  /** Writes a signed REVERSAL row; never edits in place. */
  async voidTx(id: string, reason: string): Promise<ConsumptionTransaction> {
    const data = await apiClient.patch<{ transaction: ConsumptionTransaction }>(
      `/consumption/${id}/void`,
      { reason }
    );
    return unwrap<ConsumptionTransaction>(data, 'transaction');
  },
};

// ---- Bills ----

export interface GenerateBillInput {
  khataId: string;
  bossId?: string | null;
  staffId?: string | null;
  periodStart: string;
  periodEnd: string;
}

export interface GenerateBillResult {
  bill: Bill;
  paymentCreditAppliedPaisa?: number;
}

export const billService = {
  async generate(input: GenerateBillInput): Promise<GenerateBillResult> {
    return apiClient.post<GenerateBillResult>('/bills/generate', {
      khataId: input.khataId,
      ...(input.bossId ? { bossId: input.bossId } : {}),
      ...(input.staffId ? { staffId: input.staffId } : {}),
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
    });
  },

  async list(
    params: {
      khataId?: string;
      bossId?: string;
      staffId?: string;
      status?: BillStatus;
      page?: number;
      limit?: number;
    },
    signal?: AbortSignal
  ): Promise<ListResult<Bill>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: Bill[] }>('/bills', { ...params }, signal);
    return paged(data, meta);
  },

  async detail(id: string, signal?: AbortSignal): Promise<Bill> {
    const data = await apiClient.get<{ bill: Bill }>(`/bills/${id}`, undefined, signal);
    return unwrap<Bill>(data, 'bill');
  },

  /** Print view — same payload as detail, rendered for paper. */
  async printView(id: string, signal?: AbortSignal): Promise<Bill> {
    const data = await apiClient.get<{ bill: Bill }>(`/bills/${id}/print`, undefined, signal);
    return unwrap<Bill>(data, 'bill');
  },

  /** Releases each payment's allocation back as credit. */
  async voidBill(id: string, reason: string): Promise<{ releasedCreditPaisa: number; bill: Bill }> {
    return apiClient.post<{ releasedCreditPaisa: number; bill: Bill }>(`/bills/${id}/void`, { reason });
  },
};

// ---- Payments ----

export interface RecordPaymentInput {
  khataId: string;
  bossId?: string | null;
  staffId?: string | null;
  amountPaisa: number;
  method: 'CASH' | 'DIGITAL' | 'OTHER';
  digitalChannel?: 'ESEWA' | 'KHALTI' | 'BANK' | 'QR' | null;
  paymentDate: string;
  reference?: string;
  note?: string;
}

export const paymentService = {
  /** Allocates FIFO across the payer's open bills; the remainder becomes credit. */
  async record(input: RecordPaymentInput): Promise<Payment> {
    const data = await apiClient.post<{ payment: Payment }>('/payments', {
      khataId: input.khataId,
      ...(input.bossId ? { bossId: input.bossId } : {}),
      ...(input.staffId ? { staffId: input.staffId } : {}),
      amountPaisa: input.amountPaisa,
      method: input.method,
      ...(input.digitalChannel ? { digitalChannel: input.digitalChannel } : {}),
      paymentDate: input.paymentDate,
      ...(input.reference ? { reference: input.reference } : {}),
      ...(input.note ? { note: input.note } : {}),
    });
    return unwrap<Payment>(data, 'payment');
  },

  async list(
    params: {
      khataId?: string;
      bossId?: string;
      staffId?: string;
      method?: 'CASH' | 'DIGITAL' | 'OTHER';
      isVoided?: boolean;
      from?: string;
      to?: string;
      page?: number;
      limit?: number;
    },
    signal?: AbortSignal
  ): Promise<ListResult<Payment>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: Payment[] }>(
      '/payments',
      { ...params },
      signal
    );
    return paged(data, meta);
  },

  async detail(id: string, signal?: AbortSignal): Promise<Payment> {
    const data = await apiClient.get<{ payment: Payment }>(`/payments/${id}`, undefined, signal);
    return unwrap<Payment>(data, 'payment');
  },

  async voidPayment(id: string, reason: string): Promise<Payment> {
    const data = await apiClient.post<{ payment: Payment }>(`/payments/${id}/void`, { reason });
    return unwrap<Payment>(data, 'payment');
  },
};

export type { PayerRef };
