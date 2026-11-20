import { z } from 'zod';
import { dateStr, objectId, pageQuery } from './common';

export const customerRequestIdParamSchema = z.object({ id: objectId });

export const submitCustomerRequestSchema = z.object({
  requestType: z.enum(['INDIVIDUAL', 'OFFICE', 'EMPLOYEE']),
  name: z.string().trim().min(2, 'Name is required').max(120),
  phone: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(200).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
  officeKhataId: objectId.nullable().optional(),
  bossId: objectId.nullable().optional(),
  billingMode: z.enum(['DIRECT', 'GROUPS', 'MIXED']).nullable().optional(),
  billingStartDay: z.coerce.number().int().min(1).max(28).nullable().optional(),
  startDate: dateStr.optional(),
});

export const customerRequestListQuerySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  requestType: z.enum(['INDIVIDUAL', 'OFFICE', 'EMPLOYEE']).optional(),
  submittedBy: objectId.optional(),
  page: pageQuery.page,
  limit: pageQuery.limit,
});

export const approveCustomerRequestSchema = z.object({
  decisionReason: z.string().trim().max(300).optional().default(''),
});

export const rejectCustomerRequestSchema = z.object({
  decisionReason: z.string().trim().min(2, 'A reason is required to reject').max(300),
});
