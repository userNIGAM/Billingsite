import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { Admin } from '../models/admin.model';
import { ApiError } from '../utils/ApiError';
import { writeAuditLog } from './audit.service';

export interface AdminSnapshot {
  _id: string;
  name: string;
  email: string;
  role: string;
  mustChangePassword: boolean;
}

export interface LoginResult {
  admin: AdminSnapshot;
  token: string;
}

function signToken(sub: string, role: string): string {
  return jwt.sign({ sub, role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

function snapshot(admin: { _id: unknown; name: string; email: string; role: string; mustChangePassword?: boolean }): AdminSnapshot {
  return {
    _id: String(admin._id),
    name: admin.name,
    email: admin.email,
    role: admin.role,
    mustChangePassword: admin.mustChangePassword ?? false,
  };
}

export async function setupFirstAdmin(input: {
  setupToken: string;
  name: string;
  email: string;
  password: string;
}): Promise<LoginResult | null> {
  const existing = await Admin.countDocuments();
  if (existing > 0) {
    throw ApiError.conflict('SETUP_COMPLETE', 'An admin account already exists. Use /api/auth/login instead.');
  }
  if (!env.adminSetupToken || env.adminSetupToken.trim() === '') {
    throw ApiError.forbidden('Admin setup token is not configured.', 'SETUP_NOT_CONFIGURED');
  }
  if (input.setupToken !== env.adminSetupToken) {
    throw ApiError.forbidden('Setup token is invalid.', 'INVALID_SETUP_TOKEN');
  }

  const passwordHash = await bcrypt.hash(input.password, 12);
  const admin = await Admin.create({
    name: input.name,
    email: input.email.toLowerCase(),
    passwordHash,
    role: 'ADMIN',
    isActive: true,
  });

  await writeAuditLog({
    action: 'ADMIN_CREATED',
    entity: 'Admin',
    entityId: String(admin._id),
    after: { name: admin.name, email: admin.email },
  });

  return {
    admin: snapshot(admin),
    token: signToken(String(admin._id), admin.role),
  };
}

/**
 * Logs in by email, username, or staff code — a single sign-in form for both
 * admins and staff. Admins normally use email; staff may use either their
 * username or the human-friendly staff code.
 */
export async function loginByIdentifier(identifier: string, password: string): Promise<LoginResult> {
  const id = identifier.trim();
  const admin = await Admin.findOne({
    $or: [
      { email: id.toLowerCase() },
      { username: id.toLowerCase() },
      { staffCode: id.toUpperCase() },
    ],
  });
  if (!admin) {
    throw ApiError.unauthorized('Invalid credentials.');
  }

  const ok = await bcrypt.compare(password, admin.passwordHash);
  if (!ok) {
    throw ApiError.unauthorized('Invalid credentials.');
  }

  if (!admin.isActive || admin.employmentStatus === 'INACTIVE') {
    throw ApiError.forbidden('This account is disabled.', 'ACCOUNT_DISABLED');
  }

  admin.lastLoginAt = new Date();
  await admin.save();

  return { admin: snapshot(admin), token: signToken(String(admin._id), admin.role) };
}

/** Backward-compatible email login used by the setup/login controller. */
export async function loginAdmin(email: string, password: string): Promise<LoginResult> {
  return loginByIdentifier(email, password);
}

export async function getMe(adminId: string) {
  const admin = await Admin.findById(adminId).lean();
  if (!admin) throw ApiError.unauthorized('Account not found.');
  return {
    _id: String(admin._id),
    name: admin.name,
    email: admin.email,
    role: admin.role,
    mustChangePassword: admin.mustChangePassword ?? false,
    username: admin.username ?? '',
    staffCode: admin.staffCode ?? '',
    phone: admin.phone ?? '',
    jobTitle: admin.jobTitle ?? '',
    employmentStatus: admin.employmentStatus ?? 'ACTIVE',
    joiningDate: admin.joiningDate ?? '',
  };
}

/**
 * Self-service password change for any signed-in account. Verifies the current
 * password, then re-hashes the new one and clears the first-login flag.
 */
export async function changeOwnPassword(adminId: string, currentPassword: string, newPassword: string): Promise<void> {
  const admin = await Admin.findById(adminId);
  if (!admin) throw ApiError.unauthorized('Account not found.');

  const ok = await bcrypt.compare(currentPassword, admin.passwordHash);
  if (!ok) throw ApiError.unauthorized('Your current password is incorrect.');

  if (currentPassword === newPassword) {
    throw ApiError.validation('The new password must be different from the current one.');
  }

  admin.passwordHash = await bcrypt.hash(newPassword, 12);
  admin.mustChangePassword = false;
  await admin.save();

  await writeAuditLog({
    adminId: String(admin._id),
    adminNameSnapshot: admin.name,
    action: 'PASSWORD_CHANGED',
    entity: 'Admin',
    entityId: String(admin._id),
  });
}

export { signToken };
