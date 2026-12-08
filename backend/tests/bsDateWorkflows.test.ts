import request from 'supertest';
import { createApp } from '../app';
import { ConsumptionTransaction } from '../models/consumptionTransaction.model';
import { DailyConsumption } from '../models/dailyConsumption.model';
import { Bill } from '../models/bill.model';
import { Payment } from '../models/payment.model';
import { Expense } from '../models/expense.model';
import { TemporaryVisitorOrder } from '../models/temporaryVisitorOrder.model';
import { Khata } from '../models/khata.model';
import { formatDualDate } from '../utils/date';
import { retentionCutoff } from '../services/visitorOrder.service';

/**
 * Focused verification of the canonical Bikram Sambat business-date path using
 * the reported reference date 2083-08-21 (AD 2026-12-07). All writes go to the
 * mongodb-memory-server replica set from tests/setup.ts — never to a real DB.
 */
describe('BS business-date workflows — 2083-08-21', () => {
  const agent = request.agent(createApp());
  const DATE = '2083-08-21';
  const CHANGED_DATE = '2083-08-22';
  const FROM = '2083-08-01';
  const TO = '2083-08-29';

  let khataId = '';
  let itemId = '';
  let categoryId = '';
  let billId = '';

  beforeAll(async () => {
    const setup = await agent.post('/api/auth/setup').send({
      setupToken: 'test-setup-token',
      name: 'BS Date Admin',
      email: 'bs-date-admin@test.local',
      password: 'Sup3rSecret!',
    });
    expect(setup.status).toBe(201);

    const item = await agent.post('/api/items').send({
      name: 'Verification Rice',
      category: 'Food',
      sellingPricePaisa: 6000,
      unit: 'plate',
    });
    expect(item.status).toBe(201);
    itemId = item.body.data.item._id;

    const khata = await agent.post('/api/khatas').send({
      type: 'INDIVIDUAL',
      displayName: 'BS Date Customer',
      phone: '9800000099',
      address: 'Kathmandu',
      startDate: FROM,
      billingStartDay: 1,
      openingBalancePaisa: 0,
    });
    expect(khata.status).toBe(201);
    khataId = khata.body.data.khata._id;

    const category = await agent.post('/api/expense-categories').send({ name: 'Verification Supplies' });
    expect(category.status).toBe(201);
    categoryId = category.body.data.category._id;
  });

  it('formats the reference date as BS-first dual text', () => {
    expect(formatDualDate(DATE)).toBe(
      'Mangsir 21, 2083 BS (2083-08-21) | December 7, 2026 AD (2026-12-07)'
    );
  });

  it('records consumption on the canonical BS date and groups it for the day', async () => {
    const res = await agent.post('/api/consumption').send({
      consumerType: 'INDIVIDUAL',
      consumerId: khataId,
      itemId,
      quantity: 2,
      businessDate: DATE,
      notes: 'Reference BS date',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.transaction.businessDate).toBe(DATE);
    expect(res.body.data.transaction.totalPaisa).toBe(12000);

    const tx = await ConsumptionTransaction.findOne({ consumerId: khataId, businessDate: DATE }).lean();
    expect(tx?.businessDate).toBe(DATE);

    const cell = await DailyConsumption.findOne({ consumerId: khataId, businessDate: DATE, itemId }).lean();
    expect(cell?.businessDate).toBe(DATE);
    expect(cell?.quantity).toBe(2);
    expect(cell?.totalPaisa).toBe(12000);

    const daily = await agent.get('/api/consumption/daily').query({ date: DATE, khataId });
    expect(daily.status).toBe(200);
    // The daily grouping is keyed by the requested BS date, so the rows carry
    // the consumer/item cells for that day rather than repeating businessDate.
    expect(daily.body.data.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ consumerId: khataId, itemId, quantity: 2 }),
      ])
    );
  });

  it('applies BS ranges to khata summary and ledger totals', async () => {
    const summary = await agent.get(`/api/khatas/${khataId}/summary`).query({ from: FROM, to: TO });
    expect(summary.status).toBe(200);
    expect(summary.body.data.from).toBe(FROM);
    expect(summary.body.data.to).toBe(TO);
    expect(summary.body.data.accruedSalesPaisa).toBe(12000);

    const ledger = await agent.get(`/api/khatas/${khataId}/ledger-summary`).query({ from: FROM, to: TO });
    expect(ledger.status).toBe(200);
    expect(ledger.body.data.orderTotals.quantity).toBe(2);
    expect(ledger.body.data.orderTotals.amountPaisa).toBe(12000);
  });

  it('generates a bill for the BS billing period and freezes BS line dates', async () => {
    const res = await agent.post('/api/bills/generate').send({
      khataId,
      bossId: null,
      periodStart: FROM,
      periodEnd: TO,
    });
    expect(res.status).toBe(201);
    const bill = res.body.data.bill;
    billId = bill._id;
    expect(bill.periodStart).toBe(FROM);
    expect(bill.periodEnd).toBe(TO);
    expect(bill.consumptionTotalPaisa).toBe(12000);
    expect(bill.lineItems).toEqual(
      expect.arrayContaining([expect.objectContaining({ businessDate: DATE, quantity: 2 })])
    );

    const print = await agent.get(`/api/bills/${billId}/print`);
    expect(print.status).toBe(200);
    expect(print.body.data.bill.lineItems[0].businessDate).toBe(DATE);
  });

  it('stores direct and verified payments on the canonical BS date', async () => {
    const direct = await agent.post('/api/payments').send({
      khataId,
      bossId: null,
      amountPaisa: 4000,
      method: 'CASH',
      paymentDate: DATE,
      reference: 'bs-direct-1',
    });
    expect(direct.status).toBe(201);
    expect(direct.body.data.payment.paymentDate).toBe(DATE);

    const requestRes = await agent.post('/api/payment-requests').send({
      khataId,
      amountPaisa: 8000,
      method: 'DIGITAL',
      digitalChannel: 'KHALTI',
      paymentDate: DATE,
      reference: 'bs-verified-1',
    });
    expect(requestRes.status).toBe(201);
    const requestId = requestRes.body.data.request._id;
    expect(requestRes.body.data.request.paymentDate).toBe(DATE);

    const pending = await agent.get('/api/payment-requests?status=PENDING');
    expect(pending.status).toBe(200);
    expect(pending.body.data.rows).toEqual(
      expect.arrayContaining([expect.objectContaining({ _id: requestId, paymentDate: DATE })])
    );

    const approved = await agent.post(`/api/payment-requests/${requestId}/approve`).send({});
    expect(approved.status).toBe(200);

    const verifiedPayment = await Payment.findOne({ reference: 'bs-verified-1' }).lean();
    expect(verifiedPayment?.paymentDate).toBe(DATE);

    const history = await agent.get('/api/payments').query({ from: FROM, to: TO });
    expect(history.status).toBe(200);
    // The payment list returns the page rows directly in `data`.
    expect(history.body.data).toHaveLength(2);
    expect(history.body.data.every((p: { paymentDate: string }) => p.paymentDate === DATE)).toBe(true);

    const bill = await Bill.findById(billId).lean();
    expect(bill?.status).toBe('PAID');
  });

  it('stores expenses and reports them in BS date windows', async () => {
    const expense = await agent.post('/api/expenses').send({
      categoryId,
      itemName: 'Verification Gloves',
      quantity: 10,
      unit: 'pair',
      amountPaisa: 2500,
      supplier: 'KTM Wholesale',
      businessDate: DATE,
      paymentMethod: 'CASH',
    });
    expect(expense.status).toBe(201);
    expect(expense.body.data.expense.businessDate).toBe(DATE);

    const stored = await Expense.findOne({ businessDate: DATE }).lean();
    expect(stored?.businessDate).toBe(DATE);

    const list = await agent.get('/api/expenses').query({ from: FROM, to: TO });
    expect(list.status).toBe(200);
    expect(list.body.data.rows).toHaveLength(1);
    expect(list.body.data.rows[0].businessDate).toBe(DATE);

    const sales = await agent.get('/api/reports/sales').query({ from: FROM, to: TO, groupBy: 'day' });
    expect(sales.status).toBe(200);
    expect(sales.body.data.totalSalesPaisa).toBe(12000);
    expect(sales.body.data.groups).toEqual(
      expect.arrayContaining([expect.objectContaining({ date: DATE, salesPaisa: 12000 })])
    );

    const items = await agent.get('/api/reports/items').query({ from: FROM, to: TO });
    expect(items.status).toBe(200);
    expect(items.body.data.rows[0].revenuePaisa).toBe(12000);

    const expenses = await agent.get('/api/reports/expenses').query({ from: FROM, to: TO });
    expect(expenses.status).toBe(200);
    expect(expenses.body.data.totalExpensePaisa).toBe(2500);
    expect(expenses.body.data.byDay).toEqual(
      expect.arrayContaining([expect.objectContaining({ date: DATE, amountPaisa: 2500 })])
    );

    const collections = await agent.get('/api/reports/collections').query({ from: FROM, to: TO });
    expect(collections.status).toBe(200);
    expect(collections.body.data.totalPaisa).toBe(12000);
  });

  it('feeds dashboard and analytics with BS-dated records', async () => {
    const dashboard = await agent.get('/api/dashboard/overview');
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.todaySalesPaisa).toBe(12000);
    expect(dashboard.body.data.todayExpensesPaisa).toBe(2500);
    expect(dashboard.body.data.collectionsToday.total).toBe(12000);
    expect(dashboard.body.data.salesExpenseSeries).toEqual(
      expect.arrayContaining([expect.objectContaining({ date: DATE, salesPaisa: 12000, expensePaisa: 2500 })])
    );
    expect(dashboard.body.data.recentOrders).toEqual(
      expect.arrayContaining([expect.objectContaining({ businessDate: DATE })])
    );
    expect(dashboard.body.data.recentPayments).toEqual(
      expect.arrayContaining([expect.objectContaining({ paymentDate: DATE })])
    );

    const analytics = await agent.get('/api/analytics/overview').query({ from: DATE, to: DATE });
    expect(analytics.status).toBe(200);
    expect(analytics.body.data.from).toBe(DATE);
    expect(analytics.body.data.to).toBe(DATE);
    expect(analytics.body.data.creditSalesPaisa).toBe(12000);
    expect(analytics.body.data.verifiedCollectionsPaisa).toBe(12000);
    expect(analytics.body.data.dailySeries).toEqual([
      expect.objectContaining({ date: DATE, creditSalesPaisa: 12000, collectionsPaisa: 12000 }),
    ]);
  });

  it('computes retentionDeleteAfter as the first BS day of the following month', async () => {
    expect(retentionCutoff(DATE)).toBe('2083-09-01');

    const res = await agent.post('/api/visitor-orders').send({
      lines: [{ itemId, quantity: 1 }],
      visitorName: 'BS Date Visitor',
      amountPaidPaisa: 6000,
      businessDate: DATE,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.order.businessDate).toBe(DATE);
    expect(res.body.data.order.retentionDeleteAfter).toBe('2083-09-01');

    const stored = await TemporaryVisitorOrder.findOne({ businessDate: DATE }).lean();
    expect(stored?.retentionDeleteAfter).toBe('2083-09-01');
  });

  it('stores a changed date as canonical BS and rejects invalid/unsupported BS dates', async () => {
    const change = await agent.patch(`/api/khatas/${khataId}`).send({ startDate: CHANGED_DATE });
    expect(change.status).toBe(200);
    expect(change.body.data.khata.startDate).toBe(CHANGED_DATE);
    const changed = await Khata.findById(khataId).lean();
    expect(changed?.startDate).toBe(CHANGED_DATE);

    const before = await ConsumptionTransaction.countDocuments({ consumerId: khataId });
    const badDates = [
      '2083-8-21',     // non-padded
      '2083-13-01',    // impossible month
      '2083-08-30',    // BS 2083-08 has 29 days
      '1999-01-01',    // below supported BS range
      '2091-01-01',    // above supported BS range
      'not-a-date',
    ];
    for (const businessDate of badDates) {
      const res = await agent.post('/api/consumption').send({
        consumerType: 'INDIVIDUAL',
        consumerId: khataId,
        itemId,
        quantity: 1,
        businessDate,
      });
      expect({ businessDate, status: res.status }).toEqual({ businessDate, status: 422 });
    }
    expect(await ConsumptionTransaction.countDocuments({ consumerId: khataId })).toBe(before);
  });
});
