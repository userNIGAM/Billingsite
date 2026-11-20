import { z } from 'zod';
import { dateStr, pageQuery, validDateRange, dateRangeOrderMessage } from './common';

export const analyticsQuerySchema = z
  .object({
    from: dateStr.optional(),
    to: dateStr.optional(),
  })
  .refine(validDateRange, { message: dateRangeOrderMessage, path: ['from'] });

export const monthlySummaryQuerySchema = z.object({
  page: pageQuery.page,
  limit: pageQuery.limit,
});

export const generateMonthlySummarySchema = z.object({
  periodKey: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'periodKey must look like 2026-10')
    .optional(),
});
