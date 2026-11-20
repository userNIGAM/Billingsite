import { apiClient } from '../apiClient';
import { paged, unwrap, type ListResult } from './base';
import type { AnalyticsOverview, MonthlySummary, RetentionResult, RetentionRun } from '../../types/api';

/**
 * Sales/collection analytics (admin) and the retention job controls. The
 * retention job also runs automatically on a daily scheduler server-side; the
 * manual run exists for operators who just pruned a month.
 */
export const analyticsService = {
  async overview(params: { from?: string; to?: string }, signal?: AbortSignal): Promise<AnalyticsOverview> {
    return apiClient.get<AnalyticsOverview>('/analytics/overview', { ...params }, signal);
  },

  async monthly(
    params: { page?: number; limit?: number } = {},
    signal?: AbortSignal
  ): Promise<ListResult<MonthlySummary>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: MonthlySummary[] }>('/analytics/monthly', { ...params }, signal);
    return paged(data, meta);
  },

  async generateMonth(periodKey?: string): Promise<MonthlySummary> {
    const data = await apiClient.post<{ summary: MonthlySummary }>('/analytics/monthly/generate', { periodKey });
    return unwrap<MonthlySummary>(data, 'summary');
  },
};

export const retentionService = {
  async run(dryRun = false): Promise<RetentionResult> {
    return apiClient.post<RetentionResult>('/retention/run', { dryRun });
  },

  async runs(params: { page?: number; limit?: number } = {}, signal?: AbortSignal): Promise<ListResult<RetentionRun>> {
    const { data, meta } = await apiClient.getWithMeta<{ rows: RetentionRun[] }>('/retention/runs', { ...params }, signal);
    return paged(data, meta);
  },
};
