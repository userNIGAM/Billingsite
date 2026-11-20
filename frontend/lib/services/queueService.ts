import { apiClient } from '../apiClient';
import { paged, unwrap, type ListResult } from './base';
import type { CustomerRequest, PaymentRequest } from '../../types/api';

export interface SubmitPaymentRequestInput {
  khataId: string;
  bossId?: string | null;
  staffId?: string | null;
  amountPaisa: number;
  method: 'CASH' | 'DIGITAL' | 'OTHER';
  digitalChannel?: 'ESEWA' | 'KHALTI' | 'BANK' | 'QR' | null;
  paymentDate?: string;
  reference?: string;
  note?: string;
  sourceOrderId?: string | null;
}

export interface SubmitCustomerRequestInput {
  requestType: 'INDIVIDUAL' | 'OFFICE' | 'EMPLOYEE';
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  officeKhataId?: string | null;
  bossId?: string | null;
  billingMode?: 'DIRECT' | 'GROUPS' | 'MIXED' | null;
  billingStartDay?: number | null;
  startDate?: string;
}

/**
 * The two approval queues. Staff may submit/list/cancel their own; only an
 * admin can approve or reject, and only an admin may edit a pending payment
 * request (override then approve).
 */
export const paymentRequestService = {
  async submit(input: SubmitPaymentRequestInput): Promise<PaymentRequest> {
    const data = await apiClient.post<{ request: PaymentRequest }>('/payment-requests', input);
    return unwrap<PaymentRequest>(data, 'request');
  },

  async list(
    params: { status?: string; khataId?: string; page?: number; limit?: number },
    signal?: AbortSignal
  ): Promise<ListResult<PaymentRequest>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: PaymentRequest[] }>(
      '/payment-requests',
      { ...params },
      signal
    );
    return paged(data, meta);
  },

  async detail(id: string, signal?: AbortSignal): Promise<PaymentRequest> {
    const data = await apiClient.get<{ request: PaymentRequest }>(`/payment-requests/${id}`, undefined, signal);
    return unwrap<PaymentRequest>(data, 'request');
  },

  async edit(id: string, patch: Partial<SubmitPaymentRequestInput>): Promise<PaymentRequest> {
    const data = await apiClient.patch<{ request: PaymentRequest }>(`/payment-requests/${id}`, patch);
    return unwrap<PaymentRequest>(data, 'request');
  },

  async approve(id: string, decisionReason = ''): Promise<PaymentRequest> {
    const data = await apiClient.post<{ request: PaymentRequest }>(`/payment-requests/${id}/approve`, {
      decisionReason,
    });
    return unwrap<PaymentRequest>(data, 'request');
  },

  async reject(id: string, decisionReason: string): Promise<PaymentRequest> {
    const data = await apiClient.post<{ request: PaymentRequest }>(`/payment-requests/${id}/reject`, {
      decisionReason,
    });
    return unwrap<PaymentRequest>(data, 'request');
  },

  async cancel(id: string): Promise<PaymentRequest> {
    const data = await apiClient.post<{ request: PaymentRequest }>(`/payment-requests/${id}/cancel`);
    return unwrap<PaymentRequest>(data, 'request');
  },
};

export const customerRequestService = {
  async submit(input: SubmitCustomerRequestInput): Promise<CustomerRequest> {
    const data = await apiClient.post<{ request: CustomerRequest }>('/customer-requests', input);
    return unwrap<CustomerRequest>(data, 'request');
  },

  async list(
    params: { status?: string; requestType?: string; page?: number; limit?: number },
    signal?: AbortSignal
  ): Promise<ListResult<CustomerRequest>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: CustomerRequest[] }>(
      '/customer-requests',
      { ...params },
      signal
    );
    return paged(data, meta);
  },

  async detail(id: string, signal?: AbortSignal): Promise<CustomerRequest> {
    const data = await apiClient.get<{ request: CustomerRequest }>(`/customer-requests/${id}`, undefined, signal);
    return unwrap<CustomerRequest>(data, 'request');
  },

  async approve(id: string, decisionReason = ''): Promise<CustomerRequest> {
    const data = await apiClient.post<{ request: CustomerRequest }>(`/customer-requests/${id}/approve`, {
      decisionReason,
    });
    return unwrap<CustomerRequest>(data, 'request');
  },

  async reject(id: string, decisionReason: string): Promise<CustomerRequest> {
    const data = await apiClient.post<{ request: CustomerRequest }>(`/customer-requests/${id}/reject`, {
      decisionReason,
    });
    return unwrap<CustomerRequest>(data, 'request');
  },
};
