import { z } from 'zod';
import { dateStr, objectId, pageQuery, validDateRange, dateRangeOrderMessage } from './common';

export const orderLineSchema = z.object({
  itemId: objectId,
  servingKey: z.string().trim().min(1).max(64).optional(),
  servingSize: z.enum(['HALF', 'FULL']).optional().default('FULL'),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(1000),
});

export const createOrderSchema = z.object({
  consumerType: z.enum(['INDIVIDUAL', 'BOSS', 'STAFF', 'OFFICE']),
  consumerId: objectId,
  lines: z.array(orderLineSchema).min(1, 'Add at least one item').max(50),
  clientRequestId: z.string().trim().min(6).max(80).optional(),
  notes: z.string().trim().max(300).optional().default(''),
  businessDate: dateStr.optional(),
  paidImmediately: z.boolean().optional().default(false),
  payment: z
    .object({
      amountPaisa: z.coerce.number().int().min(1),
      method: z.enum(['CASH', 'DIGITAL', 'OTHER']),
      digitalChannel: z.enum(['ESEWA', 'KHALTI', 'BANK', 'QR']).nullable().optional(),
      paymentDate: dateStr.optional(),
      reference: z.string().trim().max(120).optional().default(''),
      note: z.string().trim().max(300).optional().default(''),
    })
    .optional(),
});

export const orderIdParamSchema = z.object({ id: objectId });

export const orderListQuerySchema = z
  .object({
    recordedBy: objectId.optional(),
    khataId: objectId.optional(),
    consumerId: objectId.optional(),
    businessDate: dateStr.optional(),
    from: dateStr.optional(),
    to: dateStr.optional(),
    page: pageQuery.page,
    limit: pageQuery.limit,
  })
  .refine(validDateRange, { message: dateRangeOrderMessage, path: ['from'] });
