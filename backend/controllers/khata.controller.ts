import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import { currentAdminInfo } from '../middleware/auth';
import {
  createKhata,
  listKhatas,
  getKhataDetail,
  updateKhata,
  changeKhataStatus,
  archiveKhata,
  khataSummary,
} from '../services/khata.service';
import { searchAccounts, khataLedgerSummary } from '../services/account.service';

export const create = asyncHandler(async (req: Request, res: Response) => {
  // createKhata already returns { khata, defaultBossId, duePaisa } — wrapping it
  // again produced data.khata.khata instead of data.khata.
  const result = await createKhata(req.body, currentAdminInfo(req));
  sendSuccess(res, result, 201);
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const q = req.query.q as string | undefined;
  const type = req.query.type as string | undefined;
  const status = req.query.status as string | undefined;
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);

  const result = await listKhatas({ q, type, status, page, limit });
  sendSuccess(res, result.rows, 200, result.meta);
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  const result = await getKhataDetail(req.params.id);
  sendSuccess(res, result);
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const khata = await updateKhata(req.params.id, req.body, currentAdminInfo(req));
  sendSuccess(res, { khata });
});

export const changeStatus = asyncHandler(async (req: Request, res: Response) => {
  const khata = await changeKhataStatus(req.params.id, req.body.status, currentAdminInfo(req));
  sendSuccess(res, { khata });
});

export const archive = asyncHandler(async (req: Request, res: Response) => {
  const khata = await archiveKhata(req.params.id, currentAdminInfo(req));
  sendSuccess(res, { khata });
});

export const summary = asyncHandler(async (req: Request, res: Response) => {
  const result = await khataSummary(req.params.id, req.query.from as string | undefined, req.query.to as string | undefined);
  sendSuccess(res, result);
});

/**
 * Unified account search across individuals, offices, bosses and staff.
 * Declared before `/:id` in the router so "search" is never captured as an id.
 */
export const search = asyncHandler(async (req: Request, res: Response) => {
  const q = (req.query.q as string | undefined) ?? '';
  const includeOffline = req.query.includeOffline !== 'false';
  const limit = Number(req.query.limit ?? 12);
  const accounts = await searchAccounts(q, { includeOffline, limit });
  sendSuccess(res, { accounts });
});

/** Whole-ledger totals for the order/payment/bill tabs. */
export const ledgerSummary = asyncHandler(async (req: Request, res: Response) => {
  const result = await khataLedgerSummary(req.params.id, {
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
    itemId: req.query.itemId as string | undefined,
    bossId: req.query.bossId as string | undefined,
    staffId: req.query.staffId as string | undefined,
    consumerId: req.query.consumerId as string | undefined,
  });
  sendSuccess(res, result);
});