import { z } from 'zod';
import { objectId, pageQuery } from './common';

export const kitchenUserIdParamSchema = z.object({ id: objectId });

const profileFields = {
  name: z.string().trim().min(2, 'Name is required').max(80),
  email: z.string().trim().email('Enter a valid email').max(120),
  phone: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(200).optional().default(''),
  jobTitle: z.string().trim().max(80).optional().default(''),
  joiningDate: z.string().trim().max(10).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
};

export const createKitchenUserSchema = z.object({
  ...profileFields,
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dot, dash or underscore'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

export const updateKitchenUserSchema = z.object({
  name: profileFields.name,
  phone: profileFields.phone,
  address: profileFields.address,
  jobTitle: profileFields.jobTitle,
  joiningDate: profileFields.joiningDate,
  notes: profileFields.notes,
});

export const kitchenUserListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  employmentStatus: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  page: pageQuery.page,
  limit: pageQuery.limit,
});

export const resetKitchenPasswordSchema = z.object({
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

export const kitchenUserStatusSchema = z.object({
  employmentStatus: z.enum(['ACTIVE', 'INACTIVE']),
});
