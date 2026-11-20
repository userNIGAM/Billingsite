import { z } from 'zod';
import { dateStr, objectId, pageQuery } from './common';

export const paymentRequestIdParamSchema = z.object({ id: objectId });

export const submitPaymentRequestSchema = z.object({
  khataId: objectId,
  bossId: objectId.nullable().optional(),
  staffId: objectId.nullable().optional(),
  amountPaisa: z.coerce.number().int().min(1, 'Amount must be greater than zero'),
  method: z.enum(['CASH', 'DIGITAL', 'OTHER']),
  digitalChannel: z.enum(['ESEWA', 'KHALTI', 'BANK', 'QR']).nullable().optional(),
  paymentDate: dateStr.optional(),
  reference: z.string().trim().max(120).optional().default(''),
  note: z.string().trim().max(300).optional().default(''),
});

export const paymentRequestListQuerySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
  khataId: objectId.optional(),
  submittedBy: objectId.optional(),
  page: pageQuery.page,
  limit: pageQuery.limit,
});

export const editPaymentRequestSchema = z
  .object({
    amountPaisa: z.coerce.number().int().min(1).optional(),
    method: z.enum(['CASH', 'DIGITAL', 'OTHER']).optional(),
    digitalChannel: z.enum(['ESEWA', 'KHALTI', 'BANK', 'QR']).nullable().optional(),
    paymentDate: dateStr.optional(),
    reference: z.string().trim().max(120).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to change' });

export const approvePaymentRequestSchema = z.object({
  decisionReason: z.string().trim().max(300).optional().default(''),
});

export const rejectPaymentRequestSchema = z.object({
  decisionReason: z.string().trim().min(2, 'A reason is required to reject').max(300),
});
