import mongoose from 'mongoose';
import { PaymentRequest, type PaymentRequestDoc } from '../models/paymentRequest.model';
import { Khata } from '../models/khata.model';
import { Boss } from '../models/boss.model';
import { Staff } from '../models/staff.model';
import { ApiError } from '../utils/ApiError';
import { buildPageMeta } from '../utils/pagination';
import { todayBusinessDate, validateDateStr } from '../utils/date';
import { nextPaymentRequestCode } from './counter.service';
import { writeAuditLog } from './audit.service';
import { recordPayment } from './payment.service';
import type { CurrentAdmin } from '../middleware/auth';

export type PaymentMethod = 'CASH' | 'DIGITAL' | 'OTHER';
export type DigitalChannel = 'ESEWA' | 'KHALTI' | 'BANK' | 'QR';

export interface SubmitPaymentRequestInput {
  khataId: string;
  bossId?: string | null;
  staffId?: string | null;
  amountPaisa: number;
  method: PaymentMethod;
  digitalChannel?: DigitalChannel | null;
  paymentDate?: string;
  reference?: string;
  note?: string;
  sourceOrderId?: string | null;
}

interface ResolvedPayer {
  bossId: mongoose.Types.ObjectId | null;
  staffId: mongoose.Types.ObjectId | null;
  payerNameSnapshot: string;
}

/**
 * Resolves the payer key and snapshot for a proposed payment, mirroring the
 * rules `recordPayment` enforces. Done at submit time so the staff member gets
 * an immediate, actionable error instead of an approval that fails later.
 */
async function resolvePayer(input: SubmitPaymentRequestInput): Promise<ResolvedPayer> {
  const khata = await Khata.findById(input.khataId);
  if (!khata) throw ApiError.notFound('Khata not found.', 'KHATA_NOT_FOUND');

  if (khata.type !== 'OFFICE') {
    if (input.staffId) throw ApiError.badRequest('INDIVIDUAL_HAS_NO_STAFF', 'Individual khatas cannot use office staff balances.');
    if (input.bossId) throw ApiError.badRequest('INDIVIDUAL_HAS_NO_BOSS', 'Individual khatas have no billing groups.');
    return { bossId: null, staffId: null, payerNameSnapshot: khata.displayName };
  }

  if (input.staffId) {
    const staff = await Staff.findOne({ _id: input.staffId, khataId: khata._id });
    if (!staff) throw ApiError.notFound('Staff member not found for this office.', 'STAFF_NOT_FOUND');
    if (input.bossId && String(staff.bossId) !== input.bossId) {
      throw ApiError.conflict('STAFF_BOSS_MISMATCH', 'Selected staff member does not belong to this billing group.');
    }
    return {
      bossId: staff.bossId ?? null,
      staffId: staff._id,
      payerNameSnapshot: `${khata.displayName} — ${staff.name}`,
    };
  }

  if (input.bossId) {
    const boss = await Boss.findOne({ _id: input.bossId, khataId: khata._id });
    if (!boss) throw ApiError.notFound('Boss not found for this office.', 'BOSS_NOT_FOUND');
    return { bossId: boss._id, staffId: null, payerNameSnapshot: `${khata.displayName} — ${boss.name}` };
  }

  if (khata.billingMode === 'DIRECT' || khata.billingMode === 'MIXED') {
    return { bossId: null, staffId: null, payerNameSnapshot: khata.displayName };
  }
  throw ApiError.badRequest('BOSS_REQUIRED', 'Payments for an office must specify the boss/billing group.');
}

function serialize(doc: PaymentRequestDoc | (Record<string, unknown> & { _id: unknown })) {
  const p = doc as unknown as Record<string, unknown>;
  return {
    _id: String(p._id),
    requestCode: String(p.requestCode ?? ''),
    khataId: String(p.khataId ?? ''),
    bossId: p.bossId ? String(p.bossId) : null,
    staffId: p.staffId ? String(p.staffId) : null,
    payerNameSnapshot: (p.payerNameSnapshot as string) ?? '',
    amountPaisa: Number(p.amountPaisa ?? 0),
    method: String(p.method ?? ''),
    digitalChannel: (p.digitalChannel as string | null) ?? null,
    paymentDate: String(p.paymentDate ?? ''),
    reference: (p.reference as string) ?? '',
    note: (p.note as string) ?? '',
    sourceOrderId: p.sourceOrderId ? String(p.sourceOrderId) : null,
    status: String(p.status ?? 'PENDING'),
    submittedBy: p.submittedBy ? String(p.submittedBy) : null,
    submittedByNameSnapshot: (p.submittedByNameSnapshot as string) ?? '',
    reviewedByNameSnapshot: (p.reviewedByNameSnapshot as string) ?? '',
    reviewedAt: (p.reviewedAt as Date | null) ?? null,
    decisionReason: (p.decisionReason as string) ?? '',
    paymentId: p.paymentId ? String(p.paymentId) : null,
    createdAt: (p.createdAt as Date | null) ?? null,
  };
}

/** Staff (or admin) submits evidence of a payment for admin verification. */
export async function submitPaymentRequest(input: SubmitPaymentRequestInput, admin: CurrentAdmin) {
  const payer = await resolvePayer(input);

  const paymentDate = input.paymentDate ?? todayBusinessDate();
  if (!validateDateStr(paymentDate)) {
    throw ApiError.validation('paymentDate must be a valid YYYY-MM-DD date.');
  }

  const requestCode = await nextPaymentRequestCode();
  const request = await PaymentRequest.create({
    requestCode,
    khataId: input.khataId,
    bossId: payer.bossId,
    staffId: payer.staffId,
    payerNameSnapshot: payer.payerNameSnapshot,
    amountPaisa: input.amountPaisa,
    method: input.method,
    digitalChannel: input.digitalChannel ?? null,
    paymentDate,
    reference: input.reference ?? '',
    note: input.note ?? '',
    sourceOrderId: input.sourceOrderId ?? null,
    status: 'PENDING',
    submittedBy: admin.adminId || null,
    submittedByNameSnapshot: admin.adminName,
  });

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'PAYMENT_REQUEST_SUBMITTED',
    entity: 'PaymentRequest',
    entityId: String(request._id),
    after: { requestCode, amountPaisa: input.amountPaisa, method: input.method, khataId: input.khataId },
  });

  return serialize(request);
}

export async function listPaymentRequests(params: {
  status?: string;
  submittedBy?: string;
  khataId?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = {};
  if (params.status) filter.status = params.status;
  if (params.submittedBy) filter.submittedBy = params.submittedBy;
  if (params.khataId) filter.khataId = params.khataId;

  const [rows, total] = await Promise.all([
    PaymentRequest.find(filter).sort({ createdAt: -1 }).skip((params.page - 1) * params.limit).limit(params.limit).lean(),
    PaymentRequest.countDocuments(filter),
  ]);

  return { rows: rows.map(serialize), meta: buildPageMeta(total, params.page, params.limit) };
}

export async function getPaymentRequest(id: string) {
  const request = await PaymentRequest.findById(id).lean();
  if (!request) throw ApiError.notFound('Payment request not found.', 'PAYMENT_REQUEST_NOT_FOUND');
  return serialize(request);
}

/**
 * Admin edits a still-pending request before approving ("override then
 * approve"). The financial posting itself stays FIFO at approval time.
 */
export async function updatePaymentRequest(
  id: string,
  patch: Partial<Pick<SubmitPaymentRequestInput, 'amountPaisa' | 'method' | 'digitalChannel' | 'paymentDate' | 'reference' | 'note'>>,
  admin: CurrentAdmin
) {
  const request = await PaymentRequest.findById(id);
  if (!request) throw ApiError.notFound('Payment request not found.', 'PAYMENT_REQUEST_NOT_FOUND');
  if (request.status !== 'PENDING') {
    throw ApiError.conflict('REQUEST_NOT_PENDING', 'Only pending payment requests can be edited.');
  }

  if (patch.paymentDate !== undefined && !validateDateStr(patch.paymentDate)) {
    throw ApiError.validation('paymentDate must be a valid YYYY-MM-DD date.');
  }

  const before = serialize(request);
  for (const key of ['amountPaisa', 'method', 'digitalChannel', 'paymentDate', 'reference', 'note'] as const) {
    if (patch[key] !== undefined) request.set(key, patch[key]);
  }
  await request.save();

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'PAYMENT_REQUEST_EDITED',
    entity: 'PaymentRequest',
    entityId: String(request._id),
    before,
    after: serialize(request),
  });

  return serialize(request);
}

/**
 * Approves a pending request by POSTING the real payment.
 *
 * Exactly-once is guaranteed by an atomic claim: only the caller that flips
 * PENDING→APPROVED proceeds to `recordPayment`. A concurrent second approval
 * loses the claim and gets a 409. If posting then fails, the claim is reverted
 * to PENDING so the admin can retry — money is never double-posted and a
 * failure never silently swallows a real receipt.
 */
export async function approvePaymentRequest(id: string, admin: CurrentAdmin, decisionReason = '') {
  const claimed = await PaymentRequest.findOneAndUpdate(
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
    const existing = await PaymentRequest.findById(id).lean();
    if (!existing) throw ApiError.notFound('Payment request not found.', 'PAYMENT_REQUEST_NOT_FOUND');
    throw ApiError.conflict('REQUEST_NOT_PENDING', `This request is already ${existing.status.toLowerCase()}.`);
  }

  try {
    const payment = await recordPayment(
      {
        khataId: String(claimed.khataId),
        bossId: claimed.bossId ? String(claimed.bossId) : null,
        staffId: claimed.staffId ? String(claimed.staffId) : null,
        amountPaisa: claimed.amountPaisa,
        method: claimed.method as PaymentMethod,
        digitalChannel: (claimed.digitalChannel as DigitalChannel | null) ?? null,
        paymentDate: claimed.paymentDate,
        reference: claimed.reference,
        note: claimed.note || `Payment request ${claimed.requestCode}`,
      },
      admin
    );

    const paymentId = (payment as { _id?: string })._id;
    await PaymentRequest.updateOne({ _id: claimed._id }, { $set: { paymentId: paymentId ?? null } });

    await writeAuditLog({
      adminId: admin.adminId,
      adminNameSnapshot: admin.adminName,
      action: 'PAYMENT_REQUEST_APPROVED',
      entity: 'PaymentRequest',
      entityId: String(claimed._id),
      after: { requestCode: claimed.requestCode, amountPaisa: claimed.amountPaisa, paymentId },
    });

    return { ...serialize(claimed), paymentId: paymentId ?? null };
  } catch (err) {
    // Give the request back so it can be corrected and retried.
    await PaymentRequest.updateOne(
      { _id: claimed._id },
      { $set: { status: 'PENDING', reviewedBy: null, reviewedByNameSnapshot: '', reviewedAt: null } }
    );
    throw err;
  }
}

export async function rejectPaymentRequest(id: string, admin: CurrentAdmin, decisionReason: string) {
  const rejected = await PaymentRequest.findOneAndUpdate(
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
    const existing = await PaymentRequest.findById(id).lean();
    if (!existing) throw ApiError.notFound('Payment request not found.', 'PAYMENT_REQUEST_NOT_FOUND');
    throw ApiError.conflict('REQUEST_NOT_PENDING', `This request is already ${existing.status.toLowerCase()}.`);
  }

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'PAYMENT_REQUEST_REJECTED',
    entity: 'PaymentRequest',
    entityId: String(rejected._id),
    after: { requestCode: rejected.requestCode, decisionReason },
  });

  return serialize(rejected);
}

/** A staff member may withdraw their own still-pending request. */
export async function cancelPaymentRequest(id: string, admin: CurrentAdmin) {
  const cancelled = await PaymentRequest.findOneAndUpdate(
    { _id: id, status: 'PENDING' },
    { $set: { status: 'CANCELLED', reviewedAt: new Date() } },
    { new: true }
  ).lean();

  if (!cancelled) {
    const existing = await PaymentRequest.findById(id).lean();
    if (!existing) throw ApiError.notFound('Payment request not found.', 'PAYMENT_REQUEST_NOT_FOUND');
    throw ApiError.conflict('REQUEST_NOT_PENDING', `This request is already ${existing.status.toLowerCase()}.`);
  }

  await writeAuditLog({
    adminId: admin.adminId,
    adminNameSnapshot: admin.adminName,
    action: 'PAYMENT_REQUEST_CANCELLED',
    entity: 'PaymentRequest',
    entityId: String(cancelled._id),
  });

  return serialize(cancelled);
}
