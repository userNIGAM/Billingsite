import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import { currentAdminInfo } from '../middleware/auth';
import { ApiError } from '../utils/ApiError';
import { todayBusinessDate } from '../utils/date';
import {
  recordConsumption,
  voidConsumption,
  listConsumptions,
  getDailyConsumption,
} from '../services/consumption.service';

export const create = asyncHandler(async (req: Request, res: Response) => {
  if (req.admin?.role === 'STAFF' && (req.body.businessDate ?? todayBusinessDate()) !== todayBusinessDate()) {
    throw ApiError.forbidden('Staff can record Khaja only for today.', 'STAFF_CURRENT_DAY_ONLY');
  }
  const result = await recordConsumption(req.body, currentAdminInfo(req));
  sendSuccess(res, { transaction: result }, 201);
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const result = await listConsumptions({
    date: req.query.date as string | undefined,
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
    khataId: req.query.khataId as string | undefined,
    bossId: req.query.bossId as string | undefined,
    staffId: req.query.staffId as string | undefined,
    consumerId: req.query.consumerId as string | undefined,
    itemId: req.query.itemId as string | undefined,
    entryType: req.query.entryType as 'ORDER' | 'REVERSAL' | undefined,
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 20),
  });
  sendSuccess(res, result.rows, 200, result.meta);
});

export const voidTx = asyncHandler(async (req: Request, res: Response) => {
  const result = await voidConsumption(req.params.id, req.body.reason, currentAdminInfo(req));
  sendSuccess(res, result);
});

export const daily = asyncHandler(async (req: Request, res: Response) => {
  const rows = await getDailyConsumption({
    date: req.query.date as string | undefined,
    khataId: req.query.khataId as string | undefined,
    bossId: req.query.bossId as string | undefined,
  });
  sendSuccess(res, { rows });
});
