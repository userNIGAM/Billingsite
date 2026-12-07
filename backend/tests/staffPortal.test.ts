import request from 'supertest';
import { createApp } from '../app';
import { Khata } from '../models/khata.model';
import { DailyConsumption } from '../models/dailyConsumption.model';
import { ConsumptionTransaction } from '../models/consumptionTransaction.model';
import { Payment } from '../models/payment.model';
import { PaymentRequest } from '../models/paymentRequest.model';
import { TemporaryVisitorOrder } from '../models/temporaryVisitorOrder.model';
import { MonthlySummary } from '../models/monthlySummary.model';
import { StaffOrder } from '../models/staffOrder.model';
import { addDays, monthKey, startOfMonthDate, todayBusinessDate } from '../utils/date';

/**
 * The staff portal end to end:
 *
 *  - an admin provisions a login account and a worker signs in with it,
 *  - role guards keep staff inside their own work,
 *  - a multi-item order writes real consumption through the existing engine
 *    and is idempotent on a retried submit,
 *  - staff money only enters the ledger when an admin approves the request,
 *    exactly once,
 *  - new customers are proposed by staff and created only on approval,
 *  - temporary visitors never touch the credit ledger,
 *  - retention freezes a month before it prunes the settled detail.
 */
describe('staff portal, verification queues and retention', () => {
  const admin = request.agent(createApp());
  const staff = request.agent(createApp());

  const SETUP_TOKEN = 'test-setup-token';
  const STAFF_USERNAME = 'rita.canteen';
  const STAFF_PASSWORD = 'StaffPass123!';

  let staffId = '';
  let teaId = '';
  let riceId = '';
  let khataId = '';
  let orderId = '';
  let orderRequestId = '';
  let visitCodeToday = '';
  let pendingCustomerRequestId = '';

  const data = (res: request.Response) => res.body.data;

  beforeAll(async () => {
    const setup = await admin.post('/api/auth/setup').send({
      setupToken: SETUP_TOKEN,
      name: 'Portal Admin',
      email: 'portal-admin@test.local',
      password: 'Sup3rSecret!',
    });
    expect(setup.status).toBe(201);

    const tea = await admin.post('/api/items').send({
      name: 'Portal Tea',
      category: 'Drinks',
      sellingPricePaisa: 2500,
    });
    expect(tea.status).toBe(201);
    teaId = data(tea).item._id;

    const rice = await admin.post('/api/items').send({
      name: 'Portal Rice',
      category: 'Food',
      sellingPricePaisa: 6000,
    });
    expect(rice.status).toBe(201);
    riceId = data(rice).item._id;

    const khata = await admin.post('/api/khatas').send({
      type: 'INDIVIDUAL',
      displayName: 'Portal Customer',
      startDate: '2026-01-01',
      billingStartDay: 1,
    });
    expect(khata.status).toBe(201);
    khataId = data(khata).khata._id;
  });

  describe('staff account provisioning and login', () => {
    it('creates a staff login account with a staff code', async () => {
      const res = await admin.post('/api/staff-users').send({
        name: 'Rita Canteen',
        email: 'rita@test.local',
        username: STAFF_USERNAME,
        password: STAFF_PASSWORD,
        jobTitle: 'Counter Server',
      });
      expect(res.status).toBe(201);
      const staffUser = data(res).staff;
      staffId = staffUser._id;
      expect(staffUser.role).toBe('STAFF');
      expect(staffUser.username).toBe(STAFF_USERNAME);
      expect(staffUser.staffCode).toMatch(/^STF-\d{6}$/);
      expect(staffUser.passwordHash).toBeUndefined();
    });

    it('rejects a duplicate username or email with a clear conflict code', async () => {
      const dupeUsername = await admin.post('/api/staff-users').send({
        name: 'Another Person',
        email: 'other@test.local',
        username: STAFF_USERNAME,
        password: STAFF_PASSWORD,
      });
      expect(dupeUsername.status).toBe(409);
      expect(dupeUsername.body.code).toBe('USERNAME_TAKEN');

      const dupeEmail = await admin.post('/api/staff-users').send({
        name: 'Another Person',
        email: 'rita@test.local',
        username: 'other.person',
        password: STAFF_PASSWORD,
      });
      expect(dupeEmail.status).toBe(409);
      expect(dupeEmail.body.code).toBe('EMAIL_TAKEN');
    });

    it('signs a worker in with username or staff code and reports their role', async () => {
      const wrong = await staff.post('/api/auth/login').send({
        identifier: STAFF_USERNAME,
        password: 'wrong-password',
      });
      expect(wrong.status).toBe(401);

      const byUsername = await staff.post('/api/auth/login').send({
        identifier: STAFF_USERNAME,
        password: STAFF_PASSWORD,
      });
      expect(byUsername.status).toBe(200);
      expect(data(byUsername).admin.role).toBe('STAFF');
      expect(data(byUsername).admin.mustChangePassword).toBe(false);

      const me = await staff.get('/api/me');
      expect(me.status).toBe(200);
      expect(data(me).admin.role).toBe('STAFF');
      expect(data(me).admin.username).toBe(STAFF_USERNAME);
      expect(data(me).admin.staffCode).toMatch(/^STF-\d{6}$/);
    });

    it('refuses a disabled account', async () => {
      const disabled = await admin.patch(`/api/staff-users/${staffId}/status`).send({
        employmentStatus: 'INACTIVE',
      });
      expect(disabled.status).toBe(200);
      expect(data(disabled).staff.isActive).toBe(false);

      const login = await request.agent(createApp()).post('/api/auth/login').send({
        identifier: STAFF_USERNAME,
        password: STAFF_PASSWORD,
      });
      expect(login.status).toBe(403);
      expect(login.body.code).toBe('ACCOUNT_DISABLED');

      // An existing session is re-checked against the DB on every request.
      const blocked = await staff.get('/api/orders');
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe('ACCOUNT_DISABLED');

      const enabled = await admin.patch(`/api/staff-users/${staffId}/status`).send({
        employmentStatus: 'ACTIVE',
      });
      expect(enabled.status).toBe(200);

      // Status changes bump tokenVersion (session invalidation), so re-login.
      const relogin = await staff.post('/api/auth/login').send({
        identifier: STAFF_USERNAME,
        password: STAFF_PASSWORD,
      });
      expect(relogin.status).toBe(200);
    });
  });

  describe('role guards', () => {
    it('keeps staff out of the admin-only prefixes', async () => {
      for (const path of ['/api/khatas', '/api/analytics/overview', '/api/retention/runs', '/api/staff-users']) {
        const res = await staff.get(path);
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('FORBIDDEN_ROLE');
      }
    });

    it('blocks admin-only mutations while leaving menu and customer reads open', async () => {
      const itemCreate = await staff.post('/api/items').send({
        name: 'Unauthorized Item',
        category: 'Food',
        sellingPricePaisa: 1000,
      });
      expect(itemCreate.status).toBe(403);

      const paymentCreate = await staff.post('/api/payments').send({
        khataId,
        amountPaisa: 100,
        method: 'CASH',
      });
      expect(paymentCreate.status).toBe(403);

      const menu = await staff.get('/api/items');
      expect(menu.status).toBe(200);

      const search = await staff.get('/api/customers/search?q=Portal');
      expect(search.status).toBe(200);
      expect(search.body.data.customers.length).toBeGreaterThan(0);

      const orders = await staff.get('/api/orders');
      expect(orders.status).toBe(200);
      expect(orders.body.data.rows).toHaveLength(0);
    });
  });

  describe('multi-item order entry', () => {
    it('records one order with several items through the consumption engine', async () => {
      const res = await staff.post('/api/orders').send({
        consumerType: 'INDIVIDUAL',
        consumerId: khataId,
        lines: [
          { itemId: teaId, quantity: 2 },
          { itemId: riceId, quantity: 1 },
        ],
        clientRequestId: 'staff-order-req-1',
        paidImmediately: true,
        payment: { amountPaisa: 11000, method: 'CASH' },
      });
      expect(res.status).toBe(201);
      const { order, duplicate } = data(res);
      orderId = order._id;
      orderRequestId = order.paymentRequestId;
      expect(duplicate).toBe(false);
      expect(order.orderCode).toMatch(/^ORD-\d{4}-\d+$/);
      expect(order.totalPaisa).toBe(11000);
      expect(order.lines).toHaveLength(2);
      expect(order.lines.every((l: Record<string, unknown>) => l.transactionId)).toBe(true);
      expect(order.paymentRequestId).toBeTruthy();
      expect(order.recordedBy).toBe(staffId);

      const cells = await DailyConsumption.find({ consumerId: khataId }).lean();
      expect(cells).toHaveLength(2);
      const txCount = await ConsumptionTransaction.countDocuments({ consumerId: khataId });
      expect(txCount).toBe(2);

      const pr = await PaymentRequest.findById(orderRequestId).lean();
      expect(pr?.status).toBe('PENDING');
      expect(pr?.submittedBy?.toString()).toBe(staffId);
      expect(pr?.amountPaisa).toBe(11000);
    });

    it('is idempotent when the same submit is retried', async () => {
      const res = await staff.post('/api/orders').send({
        consumerType: 'INDIVIDUAL',
        consumerId: khataId,
        lines: [
          { itemId: teaId, quantity: 2 },
          { itemId: riceId, quantity: 1 },
        ],
        clientRequestId: 'staff-order-req-1',
        paidImmediately: true,
        payment: { amountPaisa: 11000, method: 'CASH' },
      });
      expect(res.status).toBe(200);
      expect(data(res).duplicate).toBe(true);
      expect(data(res).order._id).toBe(orderId);

      expect(await StaffOrder.countDocuments({})).toBe(1);
      expect(await ConsumptionTransaction.countDocuments({ consumerId: khataId })).toBe(2);
      expect(await PaymentRequest.countDocuments({ sourceOrderId: orderId })).toBe(1);
    });

    it('summarizes the worker own day for the portal home', async () => {
      const res = await staff.get('/api/orders/summary');
      expect(res.status).toBe(200);
      expect(data(res).todayOrderCount).toBe(1);
      expect(data(res).todaySalesPaisa).toBe(11000);
      expect(data(res).pendingPaymentRequests).toBe(1);
      expect(data(res).recentOrders).toHaveLength(1);
    });

    it('lets staff read only their own orders', async () => {
      const theirOrders = await staff.get('/api/orders');
      expect(theirOrders.body.data.rows).toHaveLength(1);

      // The admin records an order the worker must never see.
      const adminOrder = await admin.post('/api/orders').send({
        consumerType: 'INDIVIDUAL',
        consumerId: khataId,
        lines: [{ itemId: teaId, quantity: 1 }],
      });
      expect(adminOrder.status).toBe(201);
      const adminOrderId = data(adminOrder).order._id;

      const staffAfter = await staff.get('/api/orders');
      expect(staffAfter.body.data.rows).toHaveLength(1);

      const peek = await staff.get(`/api/orders/${adminOrderId}`);
      expect(peek.status).toBe(403);
      expect(peek.body.code).toBe('FORBIDDEN_ORDER');

      const adminSee = await admin.get(`/api/orders/${adminOrderId}`);
      expect(adminSee.status).toBe(200);
    });
  });

  describe('payment verification queue', () => {
    it('lets staff submit and edit but never verify', async () => {
      const ownList = await staff.get('/api/payment-requests');
      expect(ownList.status).toBe(200);
      expect(ownList.body.data.rows).toHaveLength(1);
      expect(ownList.body.data.rows[0].submittedBy).toBe(staffId);

      const approve = await staff.post(`/api/payment-requests/${orderRequestId}/approve`).send({});
      expect(approve.status).toBe(403);
      expect(approve.body.code).toBe('FORBIDDEN_ROLE');

      const edit = await staff.patch(`/api/payment-requests/${orderRequestId}`).send({ amountPaisa: 1 });
      expect(edit.status).toBe(403);
    });

    it('approves exactly once and posts a single real payment', async () => {
      const queue = await admin.get('/api/payment-requests?status=PENDING');
      expect(queue.status).toBe(200);
      expect(queue.body.data.rows.length).toBeGreaterThanOrEqual(1);

      const approved = await admin.post(`/api/payment-requests/${orderRequestId}/approve`).send({
        decisionReason: 'Cash verified at counter',
      });
      expect(approved.status).toBe(200);
      expect(data(approved).request.status).toBe('APPROVED');
      const paymentId = data(approved).request.paymentId;
      expect(paymentId).toBeTruthy();

      const second = await admin.post(`/api/payment-requests/${orderRequestId}/approve`).send({});
      expect(second.status).toBe(409);
      expect(second.body.code).toBe('REQUEST_NOT_PENDING');

      expect(await Payment.countDocuments({ _id: paymentId })).toBe(1);
      const payment = await Payment.findById(paymentId).lean();
      expect(payment?.amountPaisa).toBe(11000);
      expect(payment?.isVoided).toBe(false);
      expect(await Payment.countDocuments({ khataId })).toBe(1);
    });

    it('edits then rejects a pending request without touching money', async () => {
      const submitted = await staff.post('/api/payment-requests').send({
        khataId,
        amountPaisa: 5000,
        method: 'CASH',
        reference: 'counter-slip',
      });
      expect(submitted.status).toBe(201);
      const id = data(submitted).request._id;

      const edited = await admin.patch(`/api/payment-requests/${id}`).send({ amountPaisa: 7000 });
      expect(edited.status).toBe(200);
      expect(data(edited).request.amountPaisa).toBe(7000);

      const rejected = await admin.post(`/api/payment-requests/${id}/reject`).send({
        decisionReason: 'Receipt photo unreadable',
      });
      expect(rejected.status).toBe(200);
      expect(data(rejected).request.status).toBe('REJECTED');

      const again = await admin.post(`/api/payment-requests/${id}/reject`).send({
        decisionReason: 'Receipt photo unreadable',
      });
      expect(again.status).toBe(409);

      // No payment was ever created for it.
      expect(await Payment.countDocuments({ reference: 'counter-slip' })).toBe(0);
      expect(await Payment.countDocuments({ khataId })).toBe(1);
    });

    it('lets the worker withdraw their own still-pending request', async () => {
      const submitted = await staff.post('/api/payment-requests').send({
        khataId,
        amountPaisa: 1500,
        method: 'DIGITAL',
        digitalChannel: 'ESEWA',
        reference: 'esewa-txn',
      });
      expect(submitted.status).toBe(201);
      const id = data(submitted).request._id;

      const cancelled = await staff.post(`/api/payment-requests/${id}/cancel`).send({});
      expect(cancelled.status).toBe(200);
      expect(data(cancelled).request.status).toBe('CANCELLED');
    });
  });

  describe('customer registration approval', () => {
    it('proposes a customer and warns when the name already exists', async () => {
      const dupe = await staff.post('/api/customer-requests').send({
        requestType: 'INDIVIDUAL',
        name: 'Portal Customer',
      });
      expect(dupe.status).toBe(201);
      expect(data(dupe).request.duplicateReference).not.toBe('');
      await admin.post(`/api/customer-requests/${data(dupe).request._id}/reject`).send({
        decisionReason: 'Duplicate of an existing khata',
      });

      const fresh = await staff.post('/api/customer-requests').send({
        requestType: 'INDIVIDUAL',
        name: 'Naya Grahak',
        phone: '9800000009',
      });
      expect(fresh.status).toBe(201);
      expect(data(fresh).request.status).toBe('PENDING');
      expect(data(fresh).request.duplicateReference).toBe('');
      pendingCustomerRequestId = data(fresh).request._id;
    });

    it('is approved only by an admin, creating the real khata', async () => {
      const id = pendingCustomerRequestId;

      const blocked = await staff.post(`/api/customer-requests/${id}/approve`).send({});
      expect(blocked.status).toBe(403);

      const staffQueue = await staff.get('/api/customer-requests?status=PENDING');
      expect(staffQueue.status).toBe(200);
      expect(staffQueue.body.data.rows.map((r: Record<string, unknown>) => r._id)).toContain(id);

      const approved = await admin.post(`/api/customer-requests/${id}/approve`).send({
        decisionReason: 'Walk-in verified',
      });
      expect(approved.status).toBe(200);
      expect(data(approved).request.status).toBe('APPROVED');
      const createdKhataId = data(approved).request.createdKhataId;
      expect(createdKhataId).toBeTruthy();

      const khata = await Khata.findById(createdKhataId).lean();
      expect(khata?.displayName).toBe('Naya Grahak');
      expect(khata?.type).toBe('INDIVIDUAL');

      const again = await admin.post(`/api/customer-requests/${id}/approve`).send({});
      expect(again.status).toBe(409);
    });
  });

  describe('temporary visitors', () => {
    it('sells to a walk-in without touching the credit ledger', async () => {
      const creditCellsBefore = await DailyConsumption.countDocuments({});
      const staffOrdersBefore = await StaffOrder.countDocuments({});

      const res = await staff.post('/api/visitor-orders').send({
        lines: [{ itemId: teaId, quantity: 1 }],
        visitorName: 'Walk-in Guest',
      });
      expect(res.status).toBe(201);
      const order = data(res).order;
      visitCodeToday = order.visitCode;
      expect(order.designation).toBe('TEMPORARY_VISITOR');
      expect(order.totalPaisa).toBe(2500);
      expect(order.duePaisa).toBe(2500);
      // Retention fires only after this month ends.
      expect(order.retentionDeleteAfter > todayBusinessDate()).toBe(true);

      expect(await DailyConsumption.countDocuments({})).toBe(creditCellsBefore);
      expect(await StaffOrder.countDocuments({})).toBe(staffOrdersBefore);
    });

    it('settles a visitor sale in full and lists it for the worker', async () => {
      const list = await staff.get('/api/visitor-orders');
      expect(list.status).toBe(200);
      expect(list.body.data.rows.map((r: Record<string, unknown>) => r.visitCode)).toContain(visitCodeToday);

      const settled = await staff.post('/api/visitor-orders').send({
        lines: [{ itemId: riceId, quantity: 1 }],
        visitorName: 'Walk-in Guest',
        amountPaidPaisa: 6000,
      });
      expect(settled.status).toBe(201);
      expect(data(settled).order.duePaisa).toBe(0);
      expect(data(settled).order.amountPaidPaisa).toBe(6000);
    });
  });

  describe('analytics and retention', () => {
    it('reports credit and visitor sales separately', async () => {
      const res = await admin.get('/api/analytics/overview');
      expect(res.status).toBe(200);
      const overview = data(res);
      // 11000 (worker's multi-item order) + 2500 (the admin's own order).
      expect(overview.creditSalesPaisa).toBe(11000 + 2500);
      expect(overview.visitorSalesPaisa).toBe(2500 + 6000);
      expect(overview.totalSalesPaisa).toBe(overview.creditSalesPaisa + overview.visitorSalesPaisa);
      expect(overview.verifiedCollectionsPaisa).toBe(11000);
      expect(overview.dailySeries.length).toBeGreaterThan(0);
    });

    it('freezes a completed month before pruning, and never prunes a receivable', async () => {
      const prevMonthLastDay = addDays(startOfMonthDate(monthKey()), -1);
      const prevMonthKey = monthKey(prevMonthLastDay);
      const cutoff = startOfMonthDate(monthKey());

      await TemporaryVisitorOrder.create({
        visitCode: 'TV-RETENTION-SETTLED',
        businessDate: prevMonthLastDay,
        visitorName: 'Old Settled Guest',
        totalPaisa: 3000,
        amountPaidPaisa: 3000,
        duePaisa: 0,
        retentionDeleteAfter: cutoff,
      });
      await TemporaryVisitorOrder.create({
        visitCode: 'TV-RETENTION-OWING',
        businessDate: prevMonthLastDay,
        visitorName: 'Old Owing Guest',
        totalPaisa: 3000,
        amountPaidPaisa: 1000,
        duePaisa: 2000,
        retentionDeleteAfter: cutoff,
      });

      const dry = await admin.post('/api/retention/run').send({ dryRun: true });
      expect(dry.status).toBe(200);
      // Only the settled, past-cutoff row is even a candidate; the owing row
      // and this month's visitor rows never enter the scan.
      expect(data(dry).visitorOrdersScanned).toBeGreaterThanOrEqual(1);
      expect(data(dry).visitorOrdersDeleted).toBe(0);
      expect(data(dry).summarizedMonths).toContain(prevMonthKey);
      expect(await MonthlySummary.countDocuments({ periodKey: prevMonthKey })).toBe(0);
      expect(await TemporaryVisitorOrder.countDocuments({})).toBe(4);

      const real = await admin.post('/api/retention/run').send({ dryRun: false });
      expect(real.status).toBe(200);
      expect(data(real).visitorOrdersDeleted).toBeGreaterThanOrEqual(1);

      expect(await TemporaryVisitorOrder.countDocuments({ visitCode: 'TV-RETENTION-SETTLED' })).toBe(0);
      expect(await TemporaryVisitorOrder.countDocuments({ visitCode: 'TV-RETENTION-OWING' })).toBe(1);
      // Still-settled-eligible or not, this month's visitor rows are untouched.
      expect(await TemporaryVisitorOrder.countDocuments({ visitCode: visitCodeToday })).toBe(1);

      const summary = await MonthlySummary.findOne({ periodKey: prevMonthKey }).lean();
      expect(summary?.isFinalized).toBe(true);
      expect(summary?.temporaryVisitorSalesPaisa).toBe(6000);
      expect(summary?.temporaryVisitorPaidPaisa).toBe(4000);

      const runs = await admin.get('/api/retention/runs');
      expect(runs.status).toBe(200);
      expect(runs.body.data.rows.length).toBeGreaterThanOrEqual(2);
      expect(runs.body.data.rows[0].status).toBe('SUCCESS');
    });

    it('exposes the frozen month through the analytics monthly endpoint', async () => {
      const res = await admin.get('/api/analytics/monthly');
      expect(res.status).toBe(200);
      expect(res.body.data.rows.map((r: Record<string, unknown>) => r.periodKey)).toContain(monthKey(addDays(startOfMonthDate(monthKey()), -1)));
    });
  });

  describe('self-service password lifecycle', () => {
    it('requires the current password and rejects reusing it', async () => {
      const wrongCurrent = await staff.post('/api/me/change-password').send({
        currentPassword: 'not-my-password',
        newPassword: 'BrandNewPass456!',
      });
      expect(wrongCurrent.status).toBe(401);

      const sameAsOld = await staff.post('/api/me/change-password').send({
        currentPassword: STAFF_PASSWORD,
        newPassword: STAFF_PASSWORD,
      });
      expect(sameAsOld.status).toBe(422);
    });

    it('lets an admin reset a password and forces a change at next login', async () => {
      const reset = await admin.post(`/api/staff-users/${staffId}/reset-password`).send({
        password: 'ResetPass999!',
      });
      expect(reset.status).toBe(200);
      expect(data(reset).staff.mustChangePassword).toBe(true);

      const oldPasswordLogin = await request.agent(createApp()).post('/api/auth/login').send({
        identifier: STAFF_USERNAME,
        password: STAFF_PASSWORD,
      });
      expect(oldPasswordLogin.status).toBe(401);

      const newPasswordLogin = await request.agent(createApp()).post('/api/auth/login').send({
        identifier: STAFF_USERNAME,
        password: 'ResetPass999!',
      });
      expect(newPasswordLogin.status).toBe(200);
      expect(data(newPasswordLogin).admin.mustChangePassword).toBe(true);

      // Admin reset invalidated existing sessions (tokenVersion bump). Re-login with reset password.
      const reloginAfterReset = await staff.post('/api/auth/login').send({
        identifier: STAFF_USERNAME,
        password: 'ResetPass999!',
      });
      expect(reloginAfterReset.status).toBe(200);

      // Replace the temp password: the flag clears. Password change also rotates tokenVersion,
      // so this session receives a fresh cookie and remains valid.
      const changed = await staff.post('/api/me/change-password').send({
        currentPassword: 'ResetPass999!',
        newPassword: 'WorkingPass777!',
      });
      expect(changed.status).toBe(200);

      const me = await staff.get('/api/me');
      expect(me.status).toBe(200);
      expect(data(me).admin.mustChangePassword).toBe(false);
    });
  });
});
