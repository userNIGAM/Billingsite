import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import { runRetention, listRetentionRuns } from '../services/retention.service';

export const run = asyncHandler(async (req: Request, res: Response) => {
  const result = await runRetention({ dryRun: Boolean(req.body.dryRun) });
  sendSuccess(res, result);
});

export const runs = asyncHandler(async (req: Request, res: Response) => {
  const result = await listRetentionRuns({
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 20),
  });
  sendSuccess(res, { rows: result.rows }, 200, result.meta);
});
