import { z } from 'zod';

/**
 * Login accepts a single identifier that may be an email, a username, or a
 * staff code. `email` is kept as an accepted alias for backward compatibility
 * with existing clients and tests.
 */
export const loginSchema = z
  .object({
    email: z.string().trim().max(120).optional(),
    identifier: z.string().trim().max(120).optional(),
    password: z.string().min(6, 'Password must be at least 6 characters').max(100),
  })
  .refine((v) => Boolean((v.identifier ?? v.email ?? '').trim()), {
    message: 'Enter your email or username',
    path: ['identifier'],
  });

export const setupSchema = z.object({
  setupToken: z.string().min(8, 'Setup token is required'),
  name: z.string().trim().min(2, 'Name is required').max(80),
  email: z.string().trim().email('Enter a valid email').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required').max(100),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(100),
});
