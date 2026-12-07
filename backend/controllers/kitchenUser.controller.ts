import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import { currentAdminInfo } from '../middleware/auth';
import {
  createKitchenUser,
  listKitchenUsers,
  getKitchenUser,
  updateKitchenUser,
  setKitchenUserStatus,
  resetKitchenPassword,
} from '../services/kitchenUser.service';

export const create = asyncHandler(async (req: Request, res: Response) => {
  const kitchen = await createKitchenUser(req.body, currentAdminInfo(req));
  sendSuccess(res, { kitchen }, 201);
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const result = await listKitchenUsers({
    q: req.query.q as string | undefined,
    employmentStatus: req.query.employmentStatus as string | undefined,
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 20),
  });
  sendSuccess(res, { rows: result.rows }, 200, result.meta);
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  const kitchen = await getKitchenUser(req.params.id);
  sendSuccess(res, { kitchen });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const kitchen = await updateKitchenUser(req.params.id, req.body, currentAdminInfo(req));
  sendSuccess(res, { kitchen });
});

export const changeStatus = asyncHandler(async (req: Request, res: Response) => {
  const kitchen = await setKitchenUserStatus(req.params.id, req.body.employmentStatus, currentAdminInfo(req));
  sendSuccess(res, { kitchen });
});

export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const kitchen = await resetKitchenPassword(req.params.id, req.body.password, currentAdminInfo(req));
  sendSuccess(res, { kitchen });
});
