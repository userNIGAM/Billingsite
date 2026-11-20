import { z } from 'zod';
import { objectId, pageQuery } from './common';

/** Flexible money + date helpers reused by every staff/queue validator. */
export const paisaAmount = z.coerce.number().int().min(1).max(1_000_000_000);

export const staffUserIdParamSchema = z.object({ id: objectId });

const profileFields = {
  name: z.string().trim().min(2, 'Name is required').max(80),
  email: z.string().trim().email('Enter a valid email').max(120),
  phone: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(200).optional().default(''),
  jobTitle: z.string().trim().max(80).optional().default(''),
  salaryPaisa: z.coerce.number().int().min(0).optional().default(0),
  joiningDate: z.string().trim().max(10).optional().default(''),
  emergencyContact: z.string().trim().max(120).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
};

export const createStaffUserSchema = z.object({
  ...profileFields,
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dot, dash or underscore'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

export const updateStaffUserSchema = z.object({
  name: profileFields.name,
  phone: profileFields.phone,
  address: profileFields.address,
  jobTitle: profileFields.jobTitle,
  salaryPaisa: profileFields.salaryPaisa,
  joiningDate: profileFields.joiningDate,
  emergencyContact: profileFields.emergencyContact,
  notes: profileFields.notes,
});

export const staffUserListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  employmentStatus: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  page: pageQuery.page,
  limit: pageQuery.limit,
});

export const resetStaffPasswordSchema = z.object({
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

export const staffUserStatusSchema = z.object({
  employmentStatus: z.enum(['ACTIVE', 'INACTIVE']),
});
