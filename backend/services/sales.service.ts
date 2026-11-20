import { DailyConsumption } from '../models/dailyConsumption.model';
import { TemporaryVisitorOrder } from '../models/temporaryVisitorOrder.model';
import { Payment } from '../models/payment.model';
import { Bill } from '../models/bill.model';
import { MonthlySummary } from '../models/monthlySummary.model';
import { buildPageMeta } from '../utils/pagination';
import { dateSeries, endOfMonthDate, monthKey, startOfMonthDate, todayBusinessDate } from '../utils/date';

export interface RangeTotals {
  creditSalesPaisa: number;
  visitorSalesPaisa: number;
  totalSalesPaisa: number;
  verifiedCollectionsPaisa: number;
  visitorPaidPaisa: number;
  visitorDuePaisa: number;
  orderCount: number;
  visitorCount: number;
}

function rangeMatch(field: string, from: string, to: string) {
  return { [field]: { $gte: from, $lte: to } };
}

/**
 * The single place sales from the credit ledger and from temporary visitors
 * are combined. Credit sales come from the DailyConsumption read model (so
 * same-day duplicate taps collapse); visitor sales come from their own
 * collection. Collections are real, non-voided Payments.
 */
export async function rangeTotals(from: string, to: string): Promise<RangeTotals> {
  const [creditAgg, visitorAgg, collectionAgg] = await Promise.all([
    DailyConsumption.aggregate<{ total: number; count: number }>([
      { $match: { businessDate: { $gte: from, $lte: to }, quantity: { $gt: 0 } } },
      { $group: { _id: null, total: { $sum: '$totalPaisa' }, count: { $sum: 1 } } },
    ]),
    TemporaryVisitorOrder.aggregate<{ total: number; paid: number; count: number }>([
      { $match: rangeMatch('businessDate', from, to) },
      { $group: { _id: null, total: { $sum: '$totalPaisa' }, paid: { $sum: '$amountPaidPaisa' }, count: { $sum: 1 } } },
    ]),
    Payment.aggregate<{ total: number }>([
      { $match: { isVoided: false, paymentDate: { $gte: from, $lte: to } } },
      { $group: { _id: null, total: { $sum: '$amountPaisa' } } },
    ]),
  ]);

  const creditSalesPaisa = creditAgg[0]?.total ?? 0;
  const visitorSalesPaisa = visitorAgg[0]?.total ?? 0;
  const visitorPaidPaisa = visitorAgg[0]?.paid ?? 0;
  return {
    creditSalesPaisa,
    visitorSalesPaisa,
    totalSalesPaisa: creditSalesPaisa + visitorSalesPaisa,
    verifiedCollectionsPaisa: collectionAgg[0]?.total ?? 0,
    visitorPaidPaisa,
    visitorDuePaisa: visitorSalesPaisa - visitorPaidPaisa,
    orderCount: creditAgg[0]?.count ?? 0,
    visitorCount: visitorAgg[0]?.count ?? 0,
  };
}

export interface AnalyticsOverview extends RangeTotals {
  from: string;
  to: string;
  outstandingDuesPaisa: number;
  dailySeries: Array<{
    date: string;
    creditSalesPaisa: number;
    visitorSalesPaisa: number;
    collectionsPaisa: number;
  }>;
}

/** Dashboard analytics over a date window, plus a per-day series for charts. */
export async function analyticsOverview(from: string, to: string): Promise<AnalyticsOverview> {
  const [totals, outstanding, creditByDay, visitorByDay, collectionsByDay] = await Promise.all([
    rangeTotals(from, to),
    Bill.aggregate<{ total: number }>([
      { $match: { isVoided: false } },
      { $group: { _id: null, total: { $sum: '$duePaisa' } } },
    ]),
    DailyConsumption.aggregate<{ _id: string; total: number }>([
      { $match: { businessDate: { $gte: from, $lte: to }, quantity: { $gt: 0 } } },
      { $group: { _id: '$businessDate', total: { $sum: '$totalPaisa' } } },
    ]),
    TemporaryVisitorOrder.aggregate<{ _id: string; total: number }>([
      { $match: rangeMatch('businessDate', from, to) },
      { $group: { _id: '$businessDate', total: { $sum: '$totalPaisa' } } },
    ]),
    Payment.aggregate<{ _id: string; total: number }>([
      { $match: { isVoided: false, paymentDate: { $gte: from, $lte: to } } },
      { $group: { _id: '$paymentDate', total: { $sum: '$amountPaisa' } } },
    ]),
  ]);

  const creditMap = new Map(creditByDay.map((r) => [r._id, r.total]));
  const visitorMap = new Map(visitorByDay.map((r) => [r._id, r.total]));
  const collectionMap = new Map(collectionsByDay.map((r) => [r._id, r.total]));

  const dailySeries = dateSeries(from, to).map((date) => ({
    date,
    creditSalesPaisa: creditMap.get(date) ?? 0,
    visitorSalesPaisa: visitorMap.get(date) ?? 0,
    collectionsPaisa: collectionMap.get(date) ?? 0,
  }));

  return { from, to, outstandingDuesPaisa: outstanding[0]?.total ?? 0, ...totals, dailySeries };
}

/**
 * Computes and upserts the immutable monthly totals for a period. `finalize`
 * marks it as done; the retention job finalizes a month just before it prunes
 * that month's temporary-visitor detail so nothing historical is lost.
 */
export async function generateMonthlySummary(periodKey: string, finalize = false) {
  const periodStart = startOfMonthDate(periodKey);
  const periodEnd = endOfMonthDate(periodKey);
  const totals = await rangeTotals(periodStart, periodEnd);

  const summary = await MonthlySummary.findOneAndUpdate(
    { periodKey },
    {
      $set: {
        periodStart,
        periodEnd,
        totalSalesPaisa: totals.totalSalesPaisa,
        creditSalesPaisa: totals.creditSalesPaisa,
        temporaryVisitorSalesPaisa: totals.visitorSalesPaisa,
        temporaryVisitorPaidPaisa: totals.visitorPaidPaisa,
        verifiedCollectionsPaisa: totals.verifiedCollectionsPaisa,
        orderCount: totals.orderCount,
        temporaryVisitorCount: totals.visitorCount,
        generatedAt: new Date(),
        ...(finalize ? { isFinalized: true, finalizedAt: new Date() } : {}),
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  ).lean();

  return summary;
}

export async function listMonthlySummaries(params: { page: number; limit: number }) {
  const [rows, total] = await Promise.all([
    MonthlySummary.find().sort({ periodKey: -1 }).skip((params.page - 1) * params.limit).limit(params.limit).lean(),
    MonthlySummary.countDocuments(),
  ]);
  return {
    rows: rows.map((r) => ({
      ...r,
      _id: String(r._id),
    })),
    meta: buildPageMeta(total, params.page, params.limit),
  };
}

/** Default analytics window: the current calendar month to date. */
export function currentMonthRange(): { from: string; to: string; periodKey: string } {
  const periodKey = monthKey();
  return { from: startOfMonthDate(periodKey), to: todayBusinessDate(), periodKey };
}
