import bcrypt from 'bcryptjs';
import { Admin, type AdminDoc } from '../models/admin.model';
import { ApiError } from '../utils/ApiError';
import { buildPageMeta, escapeRegex } from '../utils/pagination';
import { nextKitchenCode } from './counter.service';
import { writeAuditLog } from './audit.service';
import type { CurrentAdmin } from '../middleware/auth';

/** Everything about a kitchen account except the password hash. */
function sanitize(admin: AdminDoc | (Record<string, unknown> & { _id: unknown })) {
  const a = admin as unknown as Record<string, unknown>;
  return {
    _id: String(a._id),
    name: String(a.name ?? ''),
    email: String(a.email ?? ''),
    role: String(a.role ?? 'KITCHEN'),
    username: (a.username as string) ?? '',
    staffCode: (a.staffCode as string) ?? '',
    phone: (a.phone as string) ?? '',
    address: (a.address as string) ?? '',
    jobTitle: (a.jobTitle as string) ?? '',
    employmentStatus: String(a.employmentStatus ?? 'ACTIVE'),
    joiningDate: (a.joiningDate as string) ?? '',
    notes: (a.notes as string) ?? '',
    isActive: Boolean(a.isActive),
    mustChangePassword: Boolean(a.mustChangePassword),
    lastLoginAt: (a.lastLoginAt as Date | null) ?? null,
    createdAt: (a.createdAt as Date | null) ?? null,
  };
}

export interface CreateKitchenUserInput {
  name: string;
  email: string;
  username: string;
  password: string;
  phone?: string;
  address?: string;
  jobTitle?: string;
  joiningDate?: string;
  notes?: string;
}

export async function createKitchenUser(input: CreateKitchenUserInput, admin: CurrentAdmin) {
  const email = input.email.toLowerCase().trim();
  const username = input.username.toLowerCase().trim();

  const clash = await Admin.findOne({ $or: [{ email }, { username }] }).lean();
  if (clash) {
    const taken = clash.email === email ? 'EMAIL_TAKEN' : 'USERNAME_TAKEN';
    const label = taken === 'EMAIL_TAKEN' ? 'email address' : 'username';
    throw ApiError.conflict(taken, `That ${label} is already in use.`);
  }

  const staffCode = await nextKitchenCode();
  const passwordHash = await bcrypt.hash(input.password, 12);

  const kitchen = await Admin.create({
    name: input.name,
    email,
    username,
    staffCode,
    passwordHash,
    role: 'KITCHEN',
    isActive: true,
    employmentStatus: 'ACTIVE',
    phone: input.phone ?? '',
    address: input.address ?? '',
    jobTitle: input.jobTitle ?? '',
    joiningDate: input.joiningDate ?? '',
    notes: input.notes ?? '',
    mustChangePassword: false,
  });

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'KITCHEN_USER_CREATED',
    entity: 'Admin',
    entityId: String(kitchen._id),
    after: { name: kitchen.name, email: kitchen.email, staffCode, username, role: 'KITCHEN' },
  });

  return sanitize(kitchen);
}

export async function listKitchenUsers(params: {
  q?: string;
  employmentStatus?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = { role: 'KITCHEN' };
  if (params.employmentStatus) filter.employmentStatus = params.employmentStatus;
  if (params.q?.trim()) {
    const rx = new RegExp(escapeRegex(params.q.trim()), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { username: rx }, { staffCode: rx }];
  }

  const [rows, total] = await Promise.all([
    Admin.find(filter)
      .sort({ createdAt: -1 })
      .skip((params.page - 1) * params.limit)
      .limit(params.limit)
      .lean(),
    Admin.countDocuments(filter),
  ]);

  return { rows: rows.map(sanitize), meta: buildPageMeta(total, params.page, params.limit) };
}

export async function getKitchenUser(id: string) {
  const admin = await Admin.findOne({ _id: id, role: 'KITCHEN' }).lean();
  if (!admin) throw ApiError.notFound('Kitchen account not found.', 'KITCHEN_USER_NOT_FOUND');
  return sanitize(admin);
}

export async function updateKitchenUser(id: string, input: Record<string, unknown>, admin: CurrentAdmin) {
  const kitchen = await Admin.findOne({ _id: id, role: 'KITCHEN' });
  if (!kitchen) throw ApiError.notFound('Kitchen account not found.', 'KITCHEN_USER_NOT_FOUND');

  const before = sanitize(kitchen);
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) kitchen.set(key, value);
  }
  await kitchen.save();

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'KITCHEN_USER_UPDATED',
    entity: 'Admin',
    entityId: String(kitchen._id),
    before,
    after: sanitize(kitchen),
  });

  return sanitize(kitchen);
}

export async function setKitchenUserStatus(
  id: string,
  employmentStatus: 'ACTIVE' | 'INACTIVE',
  admin: CurrentAdmin,
) {
  const kitchen = await Admin.findOne({ _id: id, role: 'KITCHEN' });
  if (!kitchen) throw ApiError.notFound('Kitchen account not found.', 'KITCHEN_USER_NOT_FOUND');

  const before = { employmentStatus: kitchen.employmentStatus, isActive: kitchen.isActive };
  kitchen.employmentStatus = employmentStatus;
  kitchen.isActive = employmentStatus === 'ACTIVE';
  // Invalidate existing JWTs when deactivating (and also on reactivation safety).
  kitchen.tokenVersion = Number((kitchen as unknown as { tokenVersion?: number }).tokenVersion ?? 0) + 1;
  await kitchen.save();

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'KITCHEN_USER_STATUS_CHANGED',
    entity: 'Admin',
    entityId: String(kitchen._id),
    before,
    after: { employmentStatus: kitchen.employmentStatus, isActive: kitchen.isActive },
  });

  return sanitize(kitchen);
}

export async function resetKitchenPassword(id: string, password: string, admin: CurrentAdmin) {
  const kitchen = await Admin.findOne({ _id: id, role: 'KITCHEN' });
  if (!kitchen) throw ApiError.notFound('Kitchen account not found.', 'KITCHEN_USER_NOT_FOUND');

  kitchen.passwordHash = await bcrypt.hash(password, 12);
  kitchen.mustChangePassword = true;
  kitchen.tokenVersion = Number((kitchen as unknown as { tokenVersion?: number }).tokenVersion ?? 0) + 1;
  await kitchen.save();

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'KITCHEN_PASSWORD_RESET',
    entity: 'Admin',
    entityId: String(kitchen._id),
    after: { staffCode: kitchen.staffCode },
  });

  return sanitize(kitchen);
}
