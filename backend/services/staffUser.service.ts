import bcrypt from 'bcryptjs';
import { Admin, type AdminDoc } from '../models/admin.model';
import { ApiError } from '../utils/ApiError';
import { buildPageMeta, escapeRegex } from '../utils/pagination';
import { nextStaffCode } from './counter.service';
import { writeAuditLog } from './audit.service';
import type { CurrentAdmin } from '../middleware/auth';

/** Everything about a staff account except the password hash. */
function sanitize(admin: AdminDoc | (Record<string, unknown> & { _id: unknown })) {
  const a = admin as unknown as Record<string, unknown>;
  return {
    _id: String(a._id),
    name: String(a.name ?? ''),
    email: String(a.email ?? ''),
    role: String(a.role ?? 'STAFF'),
    username: (a.username as string) ?? '',
    staffCode: (a.staffCode as string) ?? '',
    phone: (a.phone as string) ?? '',
    address: (a.address as string) ?? '',
    jobTitle: (a.jobTitle as string) ?? '',
    salaryPaisa: Number(a.salaryPaisa ?? 0),
    employmentStatus: String(a.employmentStatus ?? 'ACTIVE'),
    joiningDate: (a.joiningDate as string) ?? '',
    emergencyContact: (a.emergencyContact as string) ?? '',
    notes: (a.notes as string) ?? '',
    isActive: Boolean(a.isActive),
    mustChangePassword: Boolean(a.mustChangePassword),
    lastLoginAt: (a.lastLoginAt as Date | null) ?? null,
    createdAt: (a.createdAt as Date | null) ?? null,
  };
}

export interface CreateStaffUserInput {
  name: string;
  email: string;
  username: string;
  password: string;
  phone?: string;
  address?: string;
  jobTitle?: string;
  salaryPaisa?: number;
  joiningDate?: string;
  emergencyContact?: string;
  notes?: string;
}

/**
 * Creates a staff login account. Identity fields are uniqueness-checked up
 * front so the client gets a clear conflict code instead of a raw E11000, and
 * `staffCode` is allocated from the shared atomic counter so it can never
 * collide or repeat.
 */
export async function createStaffUser(input: CreateStaffUserInput, admin: CurrentAdmin) {
  const email = input.email.toLowerCase().trim();
  const username = input.username.toLowerCase().trim();

  const clash = await Admin.findOne({ $or: [{ email }, { username }] }).lean();
  if (clash) {
    const taken = clash.email === email ? 'EMAIL_TAKEN' : 'USERNAME_TAKEN';
    const label = taken === 'EMAIL_TAKEN' ? 'email address' : 'username';
    throw ApiError.conflict(taken, `That ${label} is already in use.`);
  }

  const staffCode = await nextStaffCode();
  const passwordHash = await bcrypt.hash(input.password, 12);

  const staff = await Admin.create({
    name: input.name,
    email,
    username,
    staffCode,
    passwordHash,
    role: 'STAFF',
    isActive: true,
    employmentStatus: 'ACTIVE',
    phone: input.phone ?? '',
    address: input.address ?? '',
    jobTitle: input.jobTitle ?? '',
    salaryPaisa: input.salaryPaisa ?? 0,
    joiningDate: input.joiningDate ?? '',
    emergencyContact: input.emergencyContact ?? '',
    notes: input.notes ?? '',
    mustChangePassword: false,
  });

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'STAFF_USER_CREATED',
    entity: 'Admin',
    entityId: String(staff._id),
    after: { name: staff.name, email: staff.email, staffCode, username },
  });

  return sanitize(staff);
}

export async function listStaffUsers(params: {
  q?: string;
  employmentStatus?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = { role: 'STAFF' };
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

export async function getStaffUser(id: string) {
  const admin = await Admin.findOne({ _id: id, role: 'STAFF' }).lean();
  if (!admin) throw ApiError.notFound('Staff account not found.', 'STAFF_USER_NOT_FOUND');
  return sanitize(admin);
}

/** Admin edits of a staff profile. Never touches role/email/password here. */
export async function updateStaffUser(id: string, input: Record<string, unknown>, admin: CurrentAdmin) {
  const staff = await Admin.findOne({ _id: id, role: 'STAFF' });
  if (!staff) throw ApiError.notFound('Staff account not found.', 'STAFF_USER_NOT_FOUND');

  const before = sanitize(staff);
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) staff.set(key, value);
  }
  await staff.save();

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'STAFF_USER_UPDATED',
    entity: 'Admin',
    entityId: String(staff._id),
    before,
    after: sanitize(staff),
  });

  return sanitize(staff);
}

/** Deactivating removes portal access immediately (next request re-loads DB). */
export async function setStaffUserStatus(id: string, employmentStatus: 'ACTIVE' | 'INACTIVE', admin: CurrentAdmin) {
  const staff = await Admin.findOne({ _id: id, role: 'STAFF' });
  if (!staff) throw ApiError.notFound('Staff account not found.', 'STAFF_USER_NOT_FOUND');

  const before = { employmentStatus: staff.employmentStatus, isActive: staff.isActive };
  staff.employmentStatus = employmentStatus;
  // Keyed off employmentStatus so the guard in requireAuth/login sees one truth.
  staff.isActive = employmentStatus === 'ACTIVE';
  // Invalidate existing JWTs on any status change.
  staff.tokenVersion = Number((staff as unknown as { tokenVersion?: number }).tokenVersion ?? 0) + 1;
  await staff.save();

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'STAFF_USER_STATUS_CHANGED',
    entity: 'Admin',
    entityId: String(staff._id),
    before,
    after: { employmentStatus: staff.employmentStatus, isActive: staff.isActive },
  });

  return sanitize(staff);
}

export async function resetStaffPassword(id: string, password: string, admin: CurrentAdmin) {
  const staff = await Admin.findOne({ _id: id, role: 'STAFF' });
  if (!staff) throw ApiError.notFound('Staff account not found.', 'STAFF_USER_NOT_FOUND');

  staff.passwordHash = await bcrypt.hash(password, 12);
  // An admin-set password must be replaced at next login.
  staff.mustChangePassword = true;
  staff.tokenVersion = Number((staff as unknown as { tokenVersion?: number }).tokenVersion ?? 0) + 1;
  await staff.save();

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'STAFF_PASSWORD_RESET',
    entity: 'Admin',
    entityId: String(staff._id),
    after: { staffCode: staff.staffCode },
  });

  return sanitize(staff);
}
