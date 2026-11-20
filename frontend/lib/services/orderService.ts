import { apiClient } from '../apiClient';
import { paged, unwrap, type ListResult } from './base';
import type { StaffOrder, StaffOrderSummary, VisitorOrder } from '../../types/api';

/** One line of a staff order, priced server-side from the live menu. */
export interface OrderLineInput {
  itemId: string;
  servingKey?: string;
  servingSize?: 'HALF' | 'FULL';
  quantity: number;
}

export interface CreateOrderInput {
  consumerType: 'INDIVIDUAL' | 'BOSS' | 'STAFF' | 'OFFICE';
  consumerId: string;
  lines: OrderLineInput[];
  clientRequestId?: string;
  notes?: string;
  businessDate?: string;
  paidImmediately?: boolean;
  payment?: {
    amountPaisa: number;
    method: 'CASH' | 'DIGITAL' | 'OTHER';
    digitalChannel?: 'ESEWA' | 'KHALTI' | 'BANK' | 'QR' | null;
    paymentDate?: string;
    reference?: string;
    note?: string;
  };
}

export interface CreateOrderResult {
  order: StaffOrder;
  /** True when the retried submit returned the original order instead. */
  duplicate: boolean;
}

export interface CreateVisitorOrderInput {
  lines: OrderLineInput[];
  visitorName?: string;
  visitorPhone?: string;
  notes?: string;
  businessDate?: string;
  amountPaidPaisa?: number;
}

export const orderService = {
  /**
   * One request records every line (the backend replays them through the
   * consumption engine). `clientRequestId` makes a double-tap idempotent.
   */
  async create(input: CreateOrderInput): Promise<CreateOrderResult> {
    const data = await apiClient.post<{ order: StaffOrder; duplicate: boolean }>('/orders', input);
    return { order: unwrap<StaffOrder>(data, 'order'), duplicate: Boolean(data?.duplicate) };
  },

  async list(
    params: {
      consumerId?: string;
      businessDate?: string;
      from?: string;
      to?: string;
      page?: number;
      limit?: number;
    },
    signal?: AbortSignal
  ): Promise<ListResult<StaffOrder>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: StaffOrder[] }>('/orders', { ...params }, signal);
    return paged(data, meta);
  },

  async detail(id: string, signal?: AbortSignal): Promise<StaffOrder> {
    const data = await apiClient.get<{ order: StaffOrder }>(`/orders/${id}`, undefined, signal);
    return unwrap<StaffOrder>(data, 'order');
  },

  /** The portal home: today's own totals plus queue counts. */
  async summary(signal?: AbortSignal): Promise<StaffOrderSummary> {
    return apiClient.get<StaffOrderSummary>('/orders/summary', undefined, signal);
  },
};

export const visitorOrderService = {
  async create(input: CreateVisitorOrderInput): Promise<VisitorOrder> {
    const data = await apiClient.post<{ order: VisitorOrder }>('/visitor-orders', input);
    return unwrap<VisitorOrder>(data, 'order');
  },

  async list(
    params: { businessDate?: string; from?: string; to?: string; page?: number; limit?: number },
    signal?: AbortSignal
  ): Promise<ListResult<VisitorOrder>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: VisitorOrder[] }>(
      '/visitor-orders',
      { ...params },
      signal
    );
    return paged(data, meta);
  },
};
