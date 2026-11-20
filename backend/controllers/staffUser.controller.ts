import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import { currentAdminInfo } from '../middleware/auth';
import {
  createStaffUser,
  listStaffUsers,
  getStaffUser,
  updateStaffUser,
  setStaffUserStatus,
  resetStaffPassword,
} from '../services/staffUser.service';

export const create = asyncHandler(async (req: Request, res: Response) => {
  const staff = await createStaffUser(req.body, currentAdminInfo(req));
  sendSuccess(res, { staff }, 201);
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const result = await listStaffUsers({
    q: req.query.q as string | undefined,
    employmentStatus: req.query.employmentStatus as string | undefined,
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 20),
  });
  sendSuccess(res, { rows: result.rows }, 200, result.meta);
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  const staff = await getStaffUser(req.params.id);
  sendSuccess(res, { staff });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const staff = await updateStaffUser(req.params.id, req.body, currentAdminInfo(req));
  sendSuccess(res, { staff });
});

export const changeStatus = asyncHandler(async (req: Request, res: Response) => {
  const staff = await setStaffUserStatus(req.params.id, req.body.employmentStatus, currentAdminInfo(req));
  sendSuccess(res, { staff });
});

export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const staff = await resetStaffPassword(req.params.id, req.body.password, currentAdminInfo(req));
  sendSuccess(res, { staff });
});
