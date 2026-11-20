import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import { currentAdminInfo } from '../middleware/auth';
import { ApiError } from '../utils/ApiError';
import {
  submitCustomerRequest,
  listCustomerRequests,
  getCustomerRequest,
  approveCustomerRequest,
  rejectCustomerRequest,
} from '../services/customerRequest.service';

export const submit = asyncHandler(async (req: Request, res: Response) => {
  const request = await submitCustomerRequest(req.body, currentAdminInfo(req));
  sendSuccess(res, { request }, 201);
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const isStaff = req.admin?.role === 'STAFF';
  const result = await listCustomerRequests({
    status: req.query.status as string | undefined,
    requestType: req.query.requestType as string | undefined,
    submittedBy: isStaff ? req.admin?._id : (req.query.submittedBy as string | undefined),
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 20),
  });
  sendSuccess(res, { rows: result.rows }, 200, result.meta);
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  const request = await getCustomerRequest(req.params.id);
  if (req.admin?.role === 'STAFF' && request.submittedBy !== req.admin._id) {
    throw ApiError.forbidden('You can only view your own requests.', 'FORBIDDEN_REQUEST');
  }
  sendSuccess(res, { request });
});

export const approve = asyncHandler(async (req: Request, res: Response) => {
  const request = await approveCustomerRequest(req.params.id, currentAdminInfo(req), req.body.decisionReason);
  sendSuccess(res, { request });
});

export const reject = asyncHandler(async (req: Request, res: Response) => {
  const request = await rejectCustomerRequest(req.params.id, currentAdminInfo(req), req.body.decisionReason);
  sendSuccess(res, { request });
});
