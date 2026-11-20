import mongoose from 'mongoose';
import { CustomerRequest, CUSTOMER_REQUEST_TYPES, type CustomerRequestDoc } from '../models/customerRequest.model';
import { Khata } from '../models/khata.model';
import { Staff } from '../models/staff.model';
import { ApiError } from '../utils/ApiError';
import { buildPageMeta, normalizeSearch } from '../utils/pagination';
import { todayBusinessDate, validateDateStr } from '../utils/date';
import { nextCustomerRequestCode } from './counter.service';
import { writeAuditLog } from './audit.service';
import { createKhata } from './khata.service';
import { createStaff } from './office.service';
import type { CurrentAdmin } from '../middleware/auth';

export type CustomerRequestType = (typeof CUSTOMER_REQUEST_TYPES)[number];

export interface SubmitCustomerRequestInput {
  requestType: CustomerRequestType;
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  officeKhataId?: string | null;
  bossId?: string | null;
  billingMode?: 'DIRECT' | 'GROUPS' | 'MIXED' | null;
  billingStartDay?: number | null;
  startDate?: string;
}

function serialize(doc: CustomerRequestDoc | (Record<string, unknown> & { _id: unknown })) {
  const r = doc as unknown as Record<string, unknown>;
  return {
    _id: String(r._id),
    requestCode: String(r.requestCode ?? ''),
    requestType: String(r.requestType ?? ''),
    name: String(r.name ?? ''),
    phone: (r.phone as string) ?? '',
    address: (r.address as string) ?? '',
    notes: (r.notes as string) ?? '',
    officeKhataId: r.officeKhataId ? String(r.officeKhataId) : null,
    bossId: r.bossId ? String(r.bossId) : null,
    billingMode: (r.billingMode as string | null) ?? null,
    billingStartDay: r.billingStartDay == null ? null : Number(r.billingStartDay),
    startDate: (r.startDate as string) ?? '',
    status: String(r.status ?? 'PENDING'),
    duplicateReference: (r.duplicateReference as string) ?? '',
    submittedBy: r.submittedBy ? String(r.submittedBy) : null,
    submittedByNameSnapshot: (r.submittedByNameSnapshot as string) ?? '',
    reviewedByNameSnapshot: (r.reviewedByNameSnapshot as string) ?? '',
    reviewedAt: (r.reviewedAt as Date | null) ?? null,
    decisionReason: (r.decisionReason as string) ?? '',
    createdKhataId: r.createdKhataId ? String(r.createdKhataId) : null,
    createdStaffId: r.createdStaffId ? String(r.createdStaffId) : null,
    createdAt: (r.createdAt as Date | null) ?? null,
  };
}

/**
 * Best-effort duplicate detection: an exact-name match on an existing khata or
 * billing staff is surfaced to the admin as a warning, never auto-rejected
 * (two people genuinely can share a name).
 */
async function findDuplicateReference(name: string): Promise<string> {
  const searchName = normalizeSearch(name);
  const [khata, staff] = await Promise.all([
    Khata.findOne({ searchName }).select('khataCode displayName type').lean(),
    Staff.findOne({ searchName }).select('name').lean(),
  ]);
  if (khata) {
    return `${khata.type === 'OFFICE' ? 'Office' : 'Customer'} ${khata.khataCode} “${khata.displayName}” already exists`;
  }
  if (staff) return `A billing staff member named “${staff.name}” already exists`;
  return '';
}

export async function submitCustomerRequest(input: SubmitCustomerRequestInput, admin: CurrentAdmin) {
  if (input.requestType === 'EMPLOYEE' && !input.officeKhataId) {
    throw ApiError.validation('A new employee must belong to an office.');
  }

  const duplicateReference = await findDuplicateReference(input.name);
  const requestCode = await nextCustomerRequestCode();

  const request = await CustomerRequest.create({
    requestCode,
    requestType: input.requestType,
    name: input.name,
    phone: input.phone ?? '',
    address: input.address ?? '',
    notes: input.notes ?? '',
    officeKhataId: input.officeKhataId ?? null,
    bossId: input.bossId ?? null,
    billingMode: input.requestType === 'OFFICE' ? input.billingMode ?? 'MIXED' : null,
    billingStartDay: input.billingStartDay ?? null,
    startDate: input.startDate ?? '',
    status: 'PENDING',
    duplicateReference,
    submittedBy: admin.adminId || null,
    submittedByNameSnapshot: admin.adminName,
  });

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'CUSTOMER_REQUEST_SUBMITTED',
    entity: 'CustomerRequest',
    entityId: String(request._id),
    after: { requestCode, requestType: input.requestType, name: input.name },
  });

  return serialize(request);
}

export async function listCustomerRequests(params: {
  status?: string;
  requestType?: string;
  submittedBy?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = {};
  if (params.status) filter.status = params.status;
  if (params.requestType) filter.requestType = params.requestType;
  if (params.submittedBy) filter.submittedBy = params.submittedBy;

  const [rows, total] = await Promise.all([
    CustomerRequest.find(filter).sort({ createdAt: -1 }).skip((params.page - 1) * params.limit).limit(params.limit).lean(),
    CustomerRequest.countDocuments(filter),
  ]);
  return { rows: rows.map(serialize), meta: buildPageMeta(total, params.page, params.limit) };
}

export async function getCustomerRequest(id: string) {
  const request = await CustomerRequest.findById(id).lean();
  if (!request) throw ApiError.notFound('Customer request not found.', 'CUSTOMER_REQUEST_NOT_FOUND');
  return serialize(request);
}

/**
 * Approving creates the real customer/office/employee via the existing
 * services, so all downstream rules (codes, billing modes, searchName) stay in
 * one place. The claim is atomic; a failure reverts to PENDING for a retry.
 */
export async function approveCustomerRequest(id: string, admin: CurrentAdmin, decisionReason = '') {
  const claimed = await CustomerRequest.findOneAndUpdate(
    { _id: id, status: 'PENDING' },
    {
      $set: {
        status: 'APPROVED',
        reviewedBy: admin.adminId || null,
        reviewedByNameSnapshot: admin.adminName,
        reviewedAt: new Date(),
        decisionReason,
      },
    },
    { new: true }
  ).lean();

  if (!claimed) {
    const existing = await CustomerRequest.findById(id).lean();
    if (!existing) throw ApiError.notFound('Customer request not found.', 'CUSTOMER_REQUEST_NOT_FOUND');
    throw ApiError.conflict('REQUEST_NOT_PENDING', `This request is already ${existing.status.toLowerCase()}.`);
  }

  const startDate = claimed.startDate && validateDateStr(claimed.startDate) ? claimed.startDate : todayBusinessDate();

  try {
    let createdKhataId: string | null = null;
    let createdStaffId: string | null = null;

    if (claimed.requestType === 'INDIVIDUAL') {
      const { khata } = await createKhata(
        {
          type: 'INDIVIDUAL',
          displayName: claimed.name,
          phone: claimed.phone,
          address: claimed.address,
          startDate,
          notes: claimed.notes,
        },
        admin
      );
      createdKhataId = String(khata._id);
    } else if (claimed.requestType === 'OFFICE') {
      const { khata } = await createKhata(
        {
          type: 'OFFICE',
          displayName: claimed.name,
          phone: claimed.phone,
          address: claimed.address,
          startDate,
          billingMode: claimed.billingMode ?? 'MIXED',
          billingStartDay: claimed.billingStartDay ?? undefined,
          notes: claimed.notes,
        },
        admin
      );
      createdKhataId = String(khata._id);
    } else {
      const staff = await createStaff(
        {
          khataId: String(claimed.officeKhataId),
          bossId: claimed.bossId ? String(claimed.bossId) : undefined,
          name: claimed.name,
          phone: claimed.phone,
          address: claimed.address,
          startDate,
          notes: claimed.notes,
        },
        admin
      );
      createdStaffId = String(staff._id);
    }

    await CustomerRequest.updateOne(
      { _id: claimed._id },
      {
        $set: {
          createdKhataId: createdKhataId ? new mongoose.Types.ObjectId(createdKhataId) : null,
          createdStaffId: createdStaffId ? new mongoose.Types.ObjectId(createdStaffId) : null,
        },
      }
    );

    await writeAuditLog({
      adminId: admin.adminId,
      adminNameSnapshot: admin.adminName,
      action: 'CUSTOMER_REQUEST_APPROVED',
      entity: 'CustomerRequest',
      entityId: String(claimed._id),
      after: { requestCode: claimed.requestCode, createdKhataId, createdStaffId },
    });

    return { ...serialize(claimed), createdKhataId, createdStaffId };
  } catch (err) {
    await CustomerRequest.updateOne(
      { _id: claimed._id },
      { $set: { status: 'PENDING', reviewedBy: null, reviewedByNameSnapshot: '', reviewedAt: null } }
    );
    throw err;
  }
}

export async function rejectCustomerRequest(id: string, admin: CurrentAdmin, decisionReason: string) {
  const rejected = await CustomerRequest.findOneAndUpdate(
    { _id: id, status: 'PENDING' },
    {
      $set: {
        status: 'REJECTED',
        reviewedBy: admin.adminId || null,
        reviewedByNameSnapshot: admin.adminName,
        reviewedAt: new Date(),
        decisionReason,
      },
    },
    { new: true }
  ).lean();

  if (!rejected) {
    const existing = await CustomerRequest.findById(id).lean();
    if (!existing) throw ApiError.notFound('Customer request not found.', 'CUSTOMER_REQUEST_NOT_FOUND');
    throw ApiError.conflict('REQUEST_NOT_PENDING', `This request is already ${existing.status.toLowerCase()}.`);
  }

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'CUSTOMER_REQUEST_REJECTED',
    entity: 'CustomerRequest',
    entityId: String(rejected._id),
    after: { requestCode: rejected.requestCode, decisionReason },
  });

  return serialize(rejected);
}
