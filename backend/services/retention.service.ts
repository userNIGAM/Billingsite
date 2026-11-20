import { TemporaryVisitorOrder } from '../models/temporaryVisitorOrder.model';
import { Payment } from '../models/payment.model';
import { PaymentRequest } from '../models/paymentRequest.model';
import { RetentionJobRun } from '../models/retentionJobRun.model';
import { buildPageMeta } from '../utils/pagination';
import { addDays, businessNow, monthKey, todayBusinessDate } from '../utils/date';
import { generateMonthlySummary } from './sales.service';
import { logger } from '../utils/logger';

const JOB_NAME = 'RETENTION';

export interface RetentionResult {
  dryRun: boolean;
  summarizedMonths: string[];
  visitorOrdersScanned: number;
  visitorOrdersDeleted: number;
  paidDetailsScanned: number;
  paidDetailsDeleted: number;
}

/**
 * The retention job. Three deliberately-conservative stages:
 *
 *  1. Finalize a monthly summary for every completed month that has temporary
 *     visitor data, so the totals survive even after the detail is pruned.
 *  2. Delete temporary-visitor orders whose month is over AND which are fully
 *     settled (duePaisa === 0). Anything still owing is NEVER deleted — a
 *     receivable must not silently vanish.
 *  3. Prune redundant approved payment-request detail older than 10 days. Only
 *     requests whose real Payment exists, is not voided, and is fully allocated
 *     are eligible: the Payment is the durable financial evidence, so nothing
 *     about what was approved and collected is lost.
 *
 * `dryRun` scans and reports without writing anything.
 */
export async function runRetention(options: { dryRun?: boolean } = {}): Promise<RetentionResult> {
  const dryRun = options.dryRun ?? false;
  const run = await RetentionJobRun.create({ jobName: JOB_NAME, status: 'RUNNING', dryRun });

  const result: RetentionResult = {
    dryRun,
    summarizedMonths: [],
    visitorOrdersScanned: 0,
    visitorOrdersDeleted: 0,
    paidDetailsScanned: 0,
    paidDetailsDeleted: 0,
  };

  try {
    const today = todayBusinessDate();
    const currentMonth = monthKey();

    // Stage 1 — fold completed months into immutable summaries.
    const monthRows = await TemporaryVisitorOrder.aggregate<{ _id: string }>([
      { $group: { _id: { $substrBytes: ['$businessDate', 0, 7] } } },
    ]);
    const completedMonths = monthRows
      .map((r) => r._id)
      .filter((mk) => mk && mk < currentMonth)
      .sort();
    if (!dryRun) {
      for (const mk of completedMonths) {
        await generateMonthlySummary(mk, true);
      }
    }
    result.summarizedMonths = completedMonths;

    // Stage 2 — prune fully-settled temporary visitor detail.
    const visitorFilter = { retentionDeleteAfter: { $lte: today }, duePaisa: 0 };
    result.visitorOrdersScanned = await TemporaryVisitorOrder.countDocuments(visitorFilter);
    if (!dryRun && result.visitorOrdersScanned > 0) {
      const del = await TemporaryVisitorOrder.deleteMany(visitorFilter);
      result.visitorOrdersDeleted = del.deletedCount ?? 0;
    }

    // Stage 3 — prune redundant approved payment-request detail older than 10 days.
    const cutoff = addDays(today, -10);
    const candidates = await PaymentRequest.find({
      status: 'APPROVED',
      paymentId: { $ne: null },
      paymentDate: { $lte: cutoff },
    })
      .select('_id paymentId')
      .lean();

    if (candidates.length > 0) {
      const paymentIds = candidates.map((c) => c.paymentId).filter(Boolean);
      const durable = await Payment.find({
        _id: { $in: paymentIds },
        isVoided: false,
        unallocatedPaisa: 0,
      })
        .select('_id')
        .lean();
      const durableIds = new Set(durable.map((p) => String(p._id)));
      const deletable = candidates.filter((c) => durableIds.has(String(c.paymentId))).map((c) => c._id);

      result.paidDetailsScanned = deletable.length;
      if (!dryRun && deletable.length > 0) {
        const del = await PaymentRequest.deleteMany({ _id: { $in: deletable } });
        result.paidDetailsDeleted = del.deletedCount ?? 0;
      }
    }

    await RetentionJobRun.updateOne(
      { _id: run._id },
      {
        $set: {
          status: 'SUCCESS',
          finishedAt: new Date(),
          scanned: result.visitorOrdersScanned + result.paidDetailsScanned,
          deleted: result.visitorOrdersDeleted + result.paidDetailsDeleted,
          details: result,
        },
      }
    );

    logger.info('Retention job finished', { ...result });
    return result;
  } catch (err) {
    await RetentionJobRun.updateOne(
      { _id: run._id },
      { $set: { status: 'FAILED', finishedAt: new Date(), error: err instanceof Error ? err.message : String(err) } }
    );
    throw err;
  }
}

export async function listRetentionRuns(params: { page: number; limit: number }) {
  const [rows, total] = await Promise.all([
    RetentionJobRun.find().sort({ startedAt: -1 }).skip((params.page - 1) * params.limit).limit(params.limit).lean(),
    RetentionJobRun.countDocuments(),
  ]);
  return {
    rows: rows.map((r) => ({ ...r, _id: String(r._id) })),
    meta: buildPageMeta(total, params.page, params.limit),
  };
}

/**
 * Kicks the retention job once shortly after boot and then roughly daily. The
 * interval is unref'd so it never keeps the process alive, and each run is
 * wrapped so a failure only logs — the scheduler must never crash the server.
 */
export function startRetentionScheduler(): NodeJS.Timeout {
  const run = () => {
    runRetention().catch((err) => logger.error('Scheduled retention job failed', err));
  };
  const bootDelay = setTimeout(run, 30_000);
  bootDelay.unref?.();
  const interval = setInterval(run, 24 * 60 * 60 * 1000);
  interval.unref?.();
  logger.info(`Retention scheduler started (next run ${businessNow().format('YYYY-MM-DD HH:mm')})`);
  return interval;
}
