import { z } from 'zod';
import { dateStr, objectId, pageQuery, validDateRange, dateRangeOrderMessage } from './common';

export const visitorOrderIdParamSchema = z.object({ id: objectId });

export const visitorLineSchema = z.object({
  itemId: objectId,
  servingKey: z.string().trim().min(1).max(64).optional(),
  servingSize: z.enum(['HALF', 'FULL']).optional().default('FULL'),
  quantity: z.coerce.number().int().min(1).max(1000),
});

export const createVisitorOrderSchema = z.object({
  lines: z.array(visitorLineSchema).min(1, 'Add at least one item').max(50),
  visitorName: z.string().trim().max(120).optional().default(''),
  visitorPhone: z.string().trim().max(30).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
  businessDate: dateStr.optional(),
  amountPaidPaisa: z.coerce.number().int().min(0).optional().default(0),
});

export const visitorOrderListQuerySchema = z
  .object({
    businessDate: dateStr.optional(),
    from: dateStr.optional(),
    to: dateStr.optional(),
    recordedBy: objectId.optional(),
    page: pageQuery.page,
    limit: pageQuery.limit,
  })
  .refine(validDateRange, { message: dateRangeOrderMessage, path: ['from'] });
