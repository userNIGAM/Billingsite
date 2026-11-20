import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import { currentAdminInfo } from '../middleware/auth';
import { ApiError } from '../utils/ApiError';
import {
  submitPaymentRequest,
  listPaymentRequests,
  getPaymentRequest,
  updatePaymentRequest,
  approvePaymentRequest,
  rejectPaymentRequest,
  cancelPaymentRequest,
} from '../services/paymentRequest.service';

export const submit = asyncHandler(async (req: Request, res: Response) => {
  const request = await submitPaymentRequest(req.body, currentAdminInfo(req));
  sendSuccess(res, { request }, 201);
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const isStaff = req.admin?.role === 'STAFF';
  const result = await listPaymentRequests({
    status: req.query.status as string | undefined,
    khataId: req.query.khataId as string | undefined,
    submittedBy: isStaff ? req.admin?._id : (req.query.submittedBy as string | undefined),
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 20),
  });
  sendSuccess(res, { rows: result.rows }, 200, result.meta);
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  const request = await getPaymentRequest(req.params.id);
  if (req.admin?.role === 'STAFF' && request.submittedBy !== req.admin._id) {
    throw ApiError.forbidden('You can only view your own requests.', 'FORBIDDEN_REQUEST');
  }
  sendSuccess(res, { request });
});

export const edit = asyncHandler(async (req: Request, res: Response) => {
  const request = await updatePaymentRequest(req.params.id, req.body, currentAdminInfo(req));
  sendSuccess(res, { request });
});

export const approve = asyncHandler(async (req: Request, res: Response) => {
  const request = await approvePaymentRequest(req.params.id, currentAdminInfo(req), req.body.decisionReason);
  sendSuccess(res, { request });
});

export const reject = asyncHandler(async (req: Request, res: Response) => {
  const request = await rejectPaymentRequest(req.params.id, currentAdminInfo(req), req.body.decisionReason);
  sendSuccess(res, { request });
});

export const cancel = asyncHandler(async (req: Request, res: Response) => {
  const request = await cancelPaymentRequest(req.params.id, currentAdminInfo(req));
  sendSuccess(res, { request });
});
