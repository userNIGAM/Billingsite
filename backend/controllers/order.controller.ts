import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import { currentAdminInfo } from '../middleware/auth';
import { ApiError } from '../utils/ApiError';
import { recordOrder, listOrders, getOrder, staffSummary } from '../services/order.service';

export const summary = asyncHandler(async (req: Request, res: Response) => {
  const data = await staffSummary(req.admin?._id ?? '');
  sendSuccess(res, data);
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const result = await recordOrder(req.body, currentAdminInfo(req));
  sendSuccess(res, result, result.duplicate ? 200 : 201);
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  // Staff only ever see the orders they themselves recorded.
  const isStaff = req.admin?.role === 'STAFF';
  const result = await listOrders({
    recordedBy: isStaff ? req.admin?._id : (req.query.recordedBy as string | undefined),
    khataId: req.query.khataId as string | undefined,
    consumerId: req.query.consumerId as string | undefined,
    businessDate: req.query.businessDate as string | undefined,
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 20),
  });
  sendSuccess(res, { rows: result.rows }, 200, result.meta);
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  const order = await getOrder(req.params.id);
  // A staff member may only open an order they recorded.
  if (req.admin?.role === 'STAFF' && order.recordedBy !== req.admin._id) {
    throw ApiError.forbidden('You can only view your own orders.', 'FORBIDDEN_ORDER');
  }
  sendSuccess(res, { order });
});
