import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import { currentAdminInfo } from '../middleware/auth';
import { todayBusinessDate } from '../utils/date';
import { ApiError } from '../utils/ApiError';
import { recordPayment, listPayments, getPayment, voidPayment } from '../services/payment.service';

export const create = asyncHandler(async (req: Request, res: Response) => {
  // Staff may record only money received on the current business day. Admins
  // retain the ability to backfill a historical receipt.
  if (req.admin?.role === 'STAFF' && req.body.paymentDate !== todayBusinessDate()) {
    throw ApiError.forbidden('Staff can record payments only for today.', 'STAFF_CURRENT_DAY_ONLY');
  }
  const payment = await recordPayment(req.body, currentAdminInfo(req));
  sendSuccess(res, { payment }, 201);
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const isStaff = req.admin?.role === 'STAFF';
  const result = await listPayments({
    khataId: req.query.khataId as string | undefined,
    bossId: req.query.bossId as string | undefined,
    staffId: req.query.staffId as string | undefined,
    method: req.query.method as string | undefined,
    isVoided: req.query.isVoided === undefined ? undefined : req.query.isVoided === 'true',
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
    createdBy: isStaff ? req.admin?._id : (req.query.createdBy as string | undefined),
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 20),
  });
  sendSuccess(res, result.rows, 200, result.meta);
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  const payment = await getPayment(req.params.id);
  if (req.admin?.role === 'STAFF' && String(payment.createdBy ?? '') !== req.admin._id) {
    throw ApiError.forbidden('You can only view your own payments.', 'FORBIDDEN_PAYMENT');
  }
  sendSuccess(res, { payment });
});

export const voidPaymentTx = asyncHandler(async (req: Request, res: Response) => {
  const result = await voidPayment(req.params.id, req.body.reason, currentAdminInfo(req));
  sendSuccess(res, result);
});
