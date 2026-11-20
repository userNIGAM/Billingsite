import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import { currentAdminInfo } from '../middleware/auth';
import { ApiError } from '../utils/ApiError';
import { recordVisitorOrder, listVisitorOrders, getVisitorOrder } from '../services/visitorOrder.service';

export const create = asyncHandler(async (req: Request, res: Response) => {
  const order = await recordVisitorOrder(req.body, currentAdminInfo(req));
  sendSuccess(res, { order }, 201);
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const isStaff = req.admin?.role === 'STAFF';
  const result = await listVisitorOrders({
    businessDate: req.query.businessDate as string | undefined,
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
    recordedBy: isStaff ? req.admin?._id : (req.query.recordedBy as string | undefined),
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 20),
  });
  sendSuccess(res, { rows: result.rows }, 200, result.meta);
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  const order = await getVisitorOrder(req.params.id);
  if (req.admin?.role === 'STAFF' && order.recordedBy !== req.admin._id) {
    throw ApiError.forbidden('You can only view your own visitor orders.', 'FORBIDDEN_ORDER');
  }
  sendSuccess(res, { order });
});
