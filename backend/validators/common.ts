import { z } from 'zod';
import { todayBusinessDate, validateDateStr } from '../utils/date';

export const objectId = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Must be a valid 24-character id');

export const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be a date in YYYY-MM-DD format')
  .refine(validateDateStr, 'Must be a valid Bikram Sambat date');
// Format and calendar validity are separate checks so invalid BS dates such as
// 2082-02-32 are rejected consistently by every endpoint.
export const bsDateStr = dateStr;

export const pageQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const paginationQuerySchema = z.object({
  page: pageQuery.page,
  limit: pageQuery.limit,
});

export const qSchema = z
  .object({
    q: z.string().trim().max(100).optional(),
  })
  .merge(paginationQuerySchema);

export const dateRangeQuerySchema = z.object({
  from: dateStr.optional(),
  to: dateStr.optional(),
});

/** Shared `.refine` body: a range whose start is after its end matches nothing
 *  useful and is always a caller bug, so reject it loudly instead of silently
 *  returning an empty page. */
export function validDateRange(v: { from?: string; to?: string }): boolean {
  return !v.from || !v.to || v.from <= v.to;
}

export const dateRangeOrderMessage = '`from` must not be after `to`';

export function dateRangeOrDefault(fallbackFrom: string, query?: { from?: string; to?: string }) {
  const from = query?.from ?? fallbackFrom;
  const to = query?.to ?? todayBusinessDate();
  return { from, to };
}

export const positiveInt = z.number().int().min(1);
export const positiveMoney = z.number().int().min(0);
