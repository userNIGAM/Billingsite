import mongoose from 'mongoose';
import { DailyConsumption } from '../models/dailyConsumption.model';
import { Bill } from '../models/bill.model';
import { Payment } from '../models/payment.model';
import { Expense } from '../models/expense.model';
import { Khata } from '../models/khata.model';
import { ConsumptionTransaction } from '../models/consumptionTransaction.model';
import { TemporaryVisitorOrder } from '../models/temporaryVisitorOrder.model';
import { allOpeningBalancePaisa, unbilledOpeningByKhata } from './opening.service';
import { businessNow, startOfMonthDate, endOfMonthDate, todayBusinessDate, dateSeries } from '../utils/date';

function monthRange() {
  const now = businessNow();
  const key = now.format('YYYY-MM');
  return { from: startOfMonthDate(key), to: endOfMonthDate(key) };
}

async function sumDailyInRange(from: string, to: string): Promise<number> {
  const rows = await DailyConsumption.aggregate<{ total: number }>([
    { $match: { businessDate: { $gte: from, $lte: to }, quantity: { $gt: 0 } } },
    { $group: { _id: null, total: { $sum: '$totalPaisa' } } },
  ]);
  return rows[0]?.total ?? 0;
}

async function sumExpensesInRange(from: string, to: string): Promise<number> {
  const rows = await Expense.aggregate<{ total: number }>([
    { $match: { businessDate: { $gte: from, $lte: to } } },
    { $group: { _id: null, total: { $sum: '$amountPaisa' } } },
  ]);
  return rows[0]?.total ?? 0;
}

async function collectionsInRange(from: string, to: string) {
  const rows = await Payment.aggregate<{ _id: string; total: number }>([
    {
      $match: {
        paymentDate: { $gte: from, $lte: to },
        isVoided: false,
      },
    },
    { $group: { _id: '$method', total: { $sum: '$amountPaisa' } } },
  ]);
  const map = new Map(rows.map((r) => [r._id, r.total]));
  return {
    cash: map.get('CASH') ?? 0,
    digital: map.get('DIGITAL') ?? 0,
    other: map.get('OTHER') ?? 0,
    total: rows.reduce((a, r) => a + r.total, 0),
  };
}

async function seriesInRange(from: string, to: string): Promise<Array<{ date: string; salesPaisa: number; expensePaisa: number }>> {
  const [salesRows, expenseRows] = await Promise.all([
    DailyConsumption.aggregate<{ _id: string; total: number }>([
      { $match: { businessDate: { $gte: from, $lte: to }, quantity: { $gt: 0 } } },
      { $group: { _id: '$businessDate', total: { $sum: '$totalPaisa' } } },
    ]),
    Expense.aggregate<{ _id: string; total: number }>([
      { $match: { businessDate: { $gte: from, $lte: to } } },
      { $group: { _id: '$businessDate', total: { $sum: '$amountPaisa' } } },
    ]),
  ]);

  const sales = new Map(salesRows.map((r) => [r._id, r.total]));
  const expenses = new Map(expenseRows.map((r) => [r._id, r.total]));

  return dateSeries(from, to).map((date) => ({
    date,
    salesPaisa: sales.get(date) ?? 0,
    expensePaisa: expenses.get(date) ?? 0,
  }));
}

async function topItems(from: string, to: string, limit = 5) {
  const rows = await DailyConsumption.aggregate([
    { $match: { businessDate: { $gte: from, $lte: to }, quantity: { $gt: 0 } } },
    {
      $group: {
        _id: {
          itemId: '$itemId',
          itemName: '$itemNameSnapshot',
          servingKey: { $ifNull: ['$servingKey', { $ifNull: ['$servingSize', 'FULL'] }] },
        },
        name: { $first: '$itemNameSnapshot' },
        servingKey: { $first: { $ifNull: ['$servingKey', { $ifNull: ['$servingSize', 'FULL'] }] } },
        servingLabel: { $first: { $ifNull: ['$servingLabel', ''] } },
        servingUnit: { $first: { $ifNull: ['$servingUnit', ''] } },
        servingSize: { $first: { $ifNull: ['$servingSize', 'FULL'] } },
        quantity: { $sum: '$quantity' },
        revenue: { $sum: '$totalPaisa' },
        cost: { $sum: { $multiply: [{ $ifNull: ['$unitCostPaisa', 0] }, '$quantity'] } },
      },
    },
    { $sort: { revenue: -1 } },
    { $limit: limit },
  ]);
  return rows;
}

export async function dashboardSummary() {
  const today = todayBusinessDate();
  const { from, to } = monthRange();
  const weekStart = businessNow().subtract(6, 'day').format('YYYY-MM-DD');

  const [
    todaySales,
    monthSales,
    todayExpenses,
    monthExpenses,
    collectionsToday,
    collectionsMonth,
    series,
    items,
    totalBillDueRows,
    totalOpeningRows,
    allConsumptionRows,
    allOpeningPaisa,
    visitorRows,
    khataCounts,
    grossRows,
    totalOrders,
    totalPaymentsReceivedRows,
    billStatusRows,
    recentOrderRows,
    recentPaymentRows,
    topOutstandingRows,
  ] = await Promise.all([
    sumDailyInRange(today, today),
    sumDailyInRange(from, to),
    sumExpensesInRange(today, today),
    sumExpensesInRange(from, to),
    collectionsInRange(today, today),
    collectionsInRange(from, to),
    seriesInRange(weekStart, today),
    topItems(from, to),
    Bill.aggregate<{ total: number }>([
      { $match: { isVoided: false } },
      { $group: { _id: null, total: { $sum: '$duePaisa' } } },
    ]),
    unbilledOpeningByKhata(),
    // Lifetime receivable inputs. Unlike outstandingDuesPaisa, this includes
    // sales that have not been billed yet and every migrated opening balance.
    DailyConsumption.aggregate<{ total: number }>([
      { $group: { _id: null, total: { $sum: '$totalPaisa' } } },
    ]),
    allOpeningBalancePaisa(),
    TemporaryVisitorOrder.aggregate<{ total: number; paid: number }>([
      {
        $group: {
          _id: null,
          total: { $sum: '$totalPaisa' },
          paid: { $sum: '$amountPaidPaisa' },
        },
      },
    ]),
    Promise.all([
      Khata.countDocuments({ status: 'ACTIVE' }),
      Khata.countDocuments({ type: 'OFFICE', status: 'ACTIVE' }),
      Khata.countDocuments({ type: 'INDIVIDUAL', status: 'ACTIVE' }),
    ]),
    DailyConsumption.aggregate<{ total: number; cost: number; revenueWithCost: number }>([
      { $match: { businessDate: { $gte: from, $lte: to }, quantity: { $gt: 0 } } },
      {
        $group: {
          _id: null,
          total: { $sum: '$totalPaisa' },
          cost: { $sum: { $multiply: [{ $ifNull: ['$unitCostPaisa', 0] }, '$quantity'] } },
          revenueWithCost: { $sum: { $cond: [{ $ifNull: ['$unitCostPaisa', null] }, '$totalPaisa', 0] } },
        },
      },
    ]),
    ConsumptionTransaction.countDocuments({ entryType: 'ORDER', status: 'ACTIVE' }),
    Payment.aggregate<{ total: number }>([
      { $match: { isVoided: false } },
      { $group: { _id: null, total: { $sum: '$amountPaisa' } } },
    ]),
    Bill.aggregate<{ _id: string; count: number }>([
      { $match: { isVoided: false } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    ConsumptionTransaction.find({ entryType: 'ORDER', status: 'ACTIVE' })
      .sort({ createdAt: -1 })
      .limit(8)
      .select('transactionCode consumerType consumerNameSnapshot consumerContextSnapshot itemNameSnapshot servingLabel quantity totalPaisa businessDate createdAt')
      .lean(),
    Payment.find({ isVoided: false })
      .sort({ paymentDate: -1, createdAt: -1 })
      .limit(8)
      .select('paymentCode khataId bossId staffId payerNameSnapshot amountPaisa method digitalChannel paymentDate reference createdAt')
      .lean(),
    outstandingRows(),
  ]);

  const totalBillDue = totalBillDueRows[0]?.total ?? 0;
  const totalOpening = [...totalOpeningRows.values()].reduce((sum, v) => sum + v, 0);
  const outstanding = totalBillDue + totalOpening;

  // Total due is the whole lifetime receivable, including consumption that has
  // not been invoiced yet. Bills are snapshots of that same consumption, so they
  // are deliberately not added here (that would double-count).
  const totalConsumption = allConsumptionRows[0]?.total ?? 0;
  const totalCollected = totalPaymentsReceivedRows[0]?.total ?? 0;
  const visitorDue = Math.max(
    0,
    (visitorRows[0]?.total ?? 0) - (visitorRows[0]?.paid ?? 0)
  );
  const totalDue = Math.max(
    0,
    totalConsumption + allOpeningPaisa + visitorDue - totalCollected
  );

  const [totalActiveKhatas, activeOffices, activeIndividuals] = khataCounts;

  const gross = grossRows[0];
  const revenue = gross?.total ?? 0;
  const cogs = gross?.cost ?? 0;
  const costCoveragePct = revenue > 0 ? Math.round(((gross?.revenueWithCost ?? 0) / revenue) * 100) : 0;
  const grossProfit = revenue - cogs;
  const operatingExpense = monthExpenses;
  const netProfit = grossProfit - operatingExpense;
  const cashSurplus = revenue - operatingExpense;

  const billStatus = { unpaid: 0, partiallyPaid: 0, paid: 0, overpaid: 0, voided: 0 };
  for (const row of billStatusRows) {
    if (row._id === 'UNPAID') billStatus.unpaid = row.count;
    else if (row._id === 'PARTIALLY_PAID') billStatus.partiallyPaid = row.count;
    else if (row._id === 'PAID') billStatus.paid = row.count;
    else if (row._id === 'OVERPAID') billStatus.overpaid = row.count;
  }

  // Recent payments only carry ids; resolve the khata name once for display.
  const recentPaymentKhataIds = [
    ...new Set(recentPaymentRows.map((p) => String(p.khataId)).filter(Boolean)),
  ];
  const recentPaymentKhatas = recentPaymentKhataIds.length
    ? await Khata.find({ _id: { $in: recentPaymentKhataIds } }).select('displayName khataCode').lean()
    : [];
  const khataNameById = new Map(recentPaymentKhatas.map((k) => [String(k._id), k.displayName]));

  return {
    todaySalesPaisa: todaySales,
    monthSalesPaisa: monthSales,
    todayExpensesPaisa: todayExpenses,
    monthExpensesPaisa: monthExpenses,
    outstandingDuesPaisa: outstanding,
    totalDuePaisa: totalDue,
    totalActiveKhatas,
    activeOffices,
    activeIndividuals,
    collectionsToday,
    collectionsMonth,
    totalOrders,
    totalCollectionsPaisa: totalPaymentsReceivedRows[0]?.total ?? 0,
    billStatus,
    recentOrders: recentOrderRows.map((row) => ({
      _id: String(row._id),
      transactionCode: row.transactionCode,
      consumerType: row.consumerType,
      consumerName: row.consumerNameSnapshot,
      consumerContext: row.consumerContextSnapshot ?? '',
      itemName: row.itemNameSnapshot,
      servingLabel: row.servingLabel ?? '',
      quantity: row.quantity,
      totalPaisa: row.totalPaisa,
      businessDate: row.businessDate,
      createdAt: row.createdAt,
    })),
    recentPayments: recentPaymentRows.map((row) => ({
      _id: String(row._id),
      paymentCode: row.paymentCode,
      khataId: String(row.khataId),
      khataName: khataNameById.get(String(row.khataId)) ?? '',
      payerName: row.payerNameSnapshot ?? '',
      amountPaisa: row.amountPaisa,
      method: row.method,
      digitalChannel: row.digitalChannel ?? null,
      paymentDate: row.paymentDate,
      reference: row.reference ?? '',
      createdAt: row.createdAt,
    })),
    topOutstanding: topOutstandingRows.slice(0, 6),
    profitLoss: {
      revenuePaisa: revenue,
      cogsPaisa: cogs,
      costCoveragePct,
      grossProfitEstimated: revenue > 0 && costCoveragePct < 95,
      grossProfitPaisa: grossProfit,
      operatingExpensePaisa: operatingExpense,
      netProfitPaisa: netProfit,
      cashSurplusPaisa: cashSurplus,
    },
    salesExpenseSeries: series,
    topItems: items.map((i) => ({
      itemId: String(i._id.itemId),
      name: i.name,
      servingKey: (i.servingKey ?? 'FULL') as string,
      servingLabel: (i.servingLabel ?? '') as string,
      servingUnit: (i.servingUnit ?? '') as string,
      servingSize: (i.servingSize ?? 'FULL') as 'HALF' | 'FULL',
      quantity: i.quantity,
      revenuePaisa: i.revenue,
      costPaisa: i.cost,
    })),
  };
}

export interface OutstandingRow {
  khataId: string;
  khataName: string;
  type: string;
  status: string;
  duePaisa: number;
  openingBalancePaisa: number;
  lastPaymentDate: string | null;
}

export async function outstandingRows(): Promise<OutstandingRow[]> {
  const [billAgg, khatas, lastPayments] = await Promise.all([
    Bill.aggregate<{ _id: mongoose.Types.ObjectId; due: number }>([
      { $match: { isVoided: false } },
      { $group: { _id: '$khataId', due: { $sum: '$duePaisa' } } },
    ]),
    Khata.find().select('displayName type status openingBalancePaisa').lean(),
    Payment.aggregate([
      { $match: { isVoided: false } },
      { $sort: { paymentDate: -1, createdAt: -1 } },
      { $group: { _id: '$khataId', lastDate: { $first: '$paymentDate' } } },
    ]),
  ]);

  const billDue = new Map(billAgg.map((r) => [String(r._id), r.due]));
  const lastPay = new Map(lastPayments.map((r) => [String(r._id), r.lastDate as string]));
  const openings = await unbilledOpeningByKhata();

  return khatas
    .map((k) => ({
      khataId: String(k._id),
      khataName: k.displayName,
      type: k.type,
      status: k.status,
      openingBalancePaisa: openings.get(String(k._id)) ?? 0,
      duePaisa: (billDue.get(String(k._id)) ?? 0) + (openings.get(String(k._id)) ?? 0),
      lastPaymentDate: lastPay.get(String(k._id)) ?? null,
    }))
    .filter((r) => r.duePaisa > 0)
    .sort((a, b) => b.duePaisa - a.duePaisa);
}