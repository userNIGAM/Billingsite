import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import {
  analyticsOverview,
  listMonthlySummaries,
  generateMonthlySummary,
  currentMonthRange,
} from '../services/sales.service';

export const overview = asyncHandler(async (req: Request, res: Response) => {
  const fallback = currentMonthRange();
  const from = (req.query.from as string | undefined) ?? fallback.from;
  const to = (req.query.to as string | undefined) ?? fallback.to;
  const data = await analyticsOverview(from, to);
  sendSuccess(res, data);
});

export const monthly = asyncHandler(async (req: Request, res: Response) => {
  const result = await listMonthlySummaries({
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 12),
  });
  sendSuccess(res, { rows: result.rows }, 200, result.meta);
});

export const generateMonth = asyncHandler(async (req: Request, res: Response) => {
  const periodKey = (req.body.periodKey as string | undefined) ?? currentMonthRange().periodKey;
  const summary = await generateMonthlySummary(periodKey, true);
  sendSuccess(res, { summary }, 201);
});
