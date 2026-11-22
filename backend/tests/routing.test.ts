import request from 'supertest';
import { createApp } from '../app';
import { todayBusinessDate } from '../utils/date';

/**
 * Regression net for the four list routes the staff portal and the two admin
 * verification queues call.
 *
 * These URLs are copied verbatim from the browser console reports
 * (`/api/customer-requests`, `/api/payment-requests`, `/api/visitor-orders`,
 * `/api/staff-users`) so a future unmounted router, renamed prefix, or
 * dropped query-parameter support fails the suite instead of the UI.
 *
 * Also pins the contract the frontend API client depends on:
 *   - `{ success: true, data: { rows }, meta: { page, limit, total, totalPages } }`
 *   - an empty result is 200 with an empty array, never 404
 *   - `/api/staff` (billing-ledger staff) and `/api/staff-users` (login
 *     accounts) stay two distinct contracts, each served by its own service.
 */
describe('portal list routes: mounting, contract and validation', () => {
  const admin = request.agent(createApp());
  const staff = request.agent(createApp());

  const SETUP_TOKEN = 'test-setup-token';
  const STAFF_USERNAME = 'route.check';
  const STAFF_PASSWORD = 'RouteCheck123!';

  let khataId = '';
  let officeKhataId = '';
  let teaId = '';

  const data = (res: request.Response) => res.body.data;
  const rows = (res: request.Response) => res.body.data.rows;

  // The exact strings the frontend requested when the 404s were reported.
  const BROWSER_URLS = [
    '/api/customer-requests?page=1&limit=20&status=PENDING',
    '/api/payment-requests?page=1&limit=20&status=PENDING',
    '/api/visitor-orders?from=2026-10-01&to=2026-10-19&page=1&limit=25',
    '/api/staff-users?page=1&limit=20',
  ];

  beforeAll(async () => {
    const setup = await admin.post('/api/auth/setup').send({
      setupToken: SETUP_TOKEN,
      name: 'Route Admin',
      email: 'route-admin@test.local',
      password: 'Sup3rSecret!',
    });
    expect(setup.status).toBe(201);

    const tea = await admin.post('/api/items').send({
      name: 'Route Tea',
      category: 'Drinks',
      sellingPricePaisa: 3000,
      costPricePaisa: 1200,
    });
    expect(tea.status).toBe(201);
    teaId = data(tea).item._id;

    const khata = await admin.post('/api/khatas').send({
      type: 'INDIVIDUAL',
      displayName: 'Route Customer',
      startDate: '2026-01-01',
      billingStartDay: 1,
    });
    expect(khata.status).toBe(201);
    khataId = data(khata).khata._id;

    const office = await admin.post('/api/khatas').send({
      type: 'OFFICE',
      displayName: 'Route Office',
      startDate: '2026-01-01',
      billingStartDay: 1,
      billingMode: 'MIXED',
    });
    expect(office.status).toBe(201);
    officeKhataId = data(office).khata._id;

    const account = await admin.post('/api/staff-users').send({
      name: 'Route Checker',
      email: 'route.checker@test.local',
      username: STAFF_USERNAME,
      password: STAFF_PASSWORD,
    });
    expect(account.status).toBe(201);

    const login = await staff.post('/api/auth/login').send({
      identifier: STAFF_USERNAME,
      password: STAFF_PASSWORD,
    });
    expect(login.status).toBe(200);
  });

  describe('every URL reported in the console reaches its router', () => {
    it.each(BROWSER_URLS)('%s is not a 404 for a signed-out caller', async (url) => {
      const res = await request(createApp()).get(url);
      // Authentication first, routing second: a 401 proves the router is
      // mounted and the guard ran; the pre-fix behaviour was 404.
      expect(res.status).toBe(401);
      expect(res.body.code).not.toBe('ROUTE_NOT_FOUND');
    });

    it.each(BROWSER_URLS)('%s returns the shared success envelope', async (url) => {
      const res = await admin.get(url);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(rows(res))).toBe(true);
      expect(res.body.meta).toEqual(
        expect.objectContaining({
          page: expect.any(Number),
          limit: expect.any(Number),
          total: expect.any(Number),
          totalPages: expect.any(Number),
        })
      );
    });

    it('answers a run with no matching records with an empty page, not a 404', async () => {
      const empty = await admin.get('/api/visitor-orders?from=2000-01-01&to=2000-01-31');
      expect(empty.status).toBe(200);
      expect(rows(empty)).toEqual([]);
      expect(empty.body.meta.total).toBe(0);
      // Existing convention (utils/pagination.ts): a page count never drops
      // below one, so the UI still renders a stable "page 1 of 1".
      expect(empty.body.meta.totalPages).toBe(1);

      const noMatch = await admin.get('/api/staff-users?q=definitely-not-a-person');
      expect(noMatch.status).toBe(200);
      expect(rows(noMatch)).toEqual([]);
    });
  });

  describe('query validation', () => {
    it('rejects bad pagination, statuses and dates with 422', async () => {
      const cases = [
        '/api/customer-requests?page=0',
        '/api/customer-requests?limit=1000',
        '/api/customer-requests?status=MAYBE',
        '/api/payment-requests?status=MAYBE',
        '/api/visitor-orders?from=01-10-2026',
        '/api/visitor-orders?from=2026-10-19&to=2026-10-01',
        '/api/orders?from=2026-10-19&to=2026-10-01',
        '/api/analytics/overview?from=2026-10-19&to=2026-10-01',
      ];

      for (const path of cases) {
        const res = await admin.get(path);
        expect({ path, status: res.status }).toEqual({ path, status: 422 });
      }
    });

    it('accepts the boundary values the UI actually sends', async () => {
      const res = await admin.get('/api/visitor-orders?from=2026-10-01&to=2026-10-01&page=1&limit=25');
      expect(res.status).toBe(200);
      expect(data(res).rows).toEqual([]);
    });
  });

  describe('pagination and status filtering', () => {
    it('filters payment requests by status and paginates deterministically', async () => {
      const submitted = await staff.post('/api/payment-requests').send({
        khataId,
        amountPaisa: 4500,
        method: 'CASH',
        reference: 'route-check-slip',
      });
      expect(submitted.status).toBe(201);

      const pending = await admin.get('/api/payment-requests?page=1&limit=20&status=PENDING');
      expect(pending.status).toBe(200);
      expect(rows(pending).map((r: Record<string, unknown>) => r.khataId)).toContain(khataId);
      expect(pending.body.meta.total).toBe(1);

      const approved = await admin.get('/api/payment-requests?status=APPROVED');
      expect(approved.status).toBe(200);
      expect(rows(approved)).toEqual([]);

      const secondPage = await admin.get('/api/payment-requests?page=2&limit=20&status=PENDING');
      expect(secondPage.status).toBe(200);
      expect(rows(secondPage)).toEqual([]);
      expect(secondPage.body.meta.total).toBe(1);
    });

    it('filters customer requests by status', async () => {
      const submitted = await staff.post('/api/customer-requests').send({
        requestType: 'INDIVIDUAL',
        name: 'Route Newcomer',
      });
      expect(submitted.status).toBe(201);

      const pending = await admin.get('/api/customer-requests?page=1&limit=20&status=PENDING');
      expect(pending.status).toBe(200);
      expect(rows(pending).map((r: Record<string, unknown>) => r.name)).toContain('Route Newcomer');

      const rejected = await admin.get('/api/customer-requests?status=REJECTED');
      expect(rows(rejected)).toEqual([]);
    });
  });

  describe('visitor orders respect the date range and server-side totals', () => {
    // Must match the backend's Asia/Kathmandu business date, not UTC — near
    // midnight UTC they are different days and the filter legitimately hides
    // the just-created order.
    const today = todayBusinessDate();

    it('lists a sale inside the range and hides it outside', async () => {
      const created = await staff.post('/api/visitor-orders').send({
        lines: [{ itemId: teaId, quantity: 2 }],
        visitorName: 'Route Walker',
        amountPaidPaisa: 6000,
      });
      expect(created.status).toBe(201);
      const order = data(created).order;
      expect(order.totalPaisa).toBe(6000);
      expect(order.duePaisa).toBe(0);

      const inside = await admin.get(`/api/visitor-orders?from=${today}&to=${today}`);
      expect(inside.status).toBe(200);
      expect(rows(inside).map((r: Record<string, unknown>) => r._id)).toContain(order._id);
      expect(inside.body.meta.total).toBe(1);

      const outside = await admin.get('/api/visitor-orders?from=2001-01-01&to=2001-12-31');
      expect(rows(outside)).toEqual([]);
    });
  });

  describe('/api/staff and /api/staff-users stay separate contracts', () => {
    it('lists billing-ledger staff from /api/staff without login fields', async () => {
      const created = await admin.post('/api/staff').send({
        khataId: officeKhataId,
        name: 'Ledger Person',
        phone: '9800000011',
      });
      expect(created.status).toBe(201);

      const ledger = await admin.get('/api/staff?page=1&limit=100');
      expect(ledger.status).toBe(200);
      const ledgerRow = rows(ledger).find((r: Record<string, unknown>) => r.name === 'Ledger Person');
      expect(ledgerRow).toBeTruthy();
      expect(ledgerRow.khataId).toBe(officeKhataId);
      // Ledger staff are people on a khata, not accounts.
      expect(ledgerRow.staffCode).toBeUndefined();
      expect(ledgerRow.username).toBeUndefined();
      expect(ledgerRow.role).toBeUndefined();

      // /api/staff keeps its own pagination contract too.
      expect(ledger.body.meta.total).toBe(1);
    });

    it('lists login accounts from /api/staff-users and never leaks credentials', async () => {
      const accounts = await admin.get('/api/staff-users?page=1&limit=20');
      expect(accounts.status).toBe(200);
      const account = rows(accounts)[0];
      expect(account.staffCode).toMatch(/^STF-\d{6}$/);
      expect(account.role).toBe('STAFF');
      expect(account.passwordHash).toBeUndefined();
      expect(JSON.stringify(accounts.body)).not.toContain('passwordHash');
      expect(JSON.stringify(accounts.body)).not.toContain(STAFF_PASSWORD);

      // Creating a ledger staff member above must not have produced an account.
      expect(accounts.body.meta.total).toBe(1);
    });

    it('keeps both staff surfaces admin-only', async () => {
      for (const path of ['/api/staff?page=1&limit=100', '/api/staff-users?page=1&limit=20']) {
        const res = await staff.get(path);
        expect({ path, status: res.status }).toEqual({ path, status: 403 });
        expect(res.body.code).toBe('FORBIDDEN_ROLE');
      }
    });
  });

  describe('staff see only their own queue rows', () => {
    it('scopes the read surfaces to the signed-in worker', async () => {
      const mine = await staff.get('/api/payment-requests?page=1&limit=20&status=PENDING');
      expect(mine.status).toBe(200);
      expect(rows(mine).length).toBeGreaterThanOrEqual(1);

      const requests = await staff.get('/api/customer-requests?page=1&limit=20&status=PENDING');
      expect(requests.status).toBe(200);
      expect(rows(requests).length).toBeGreaterThanOrEqual(1);

      const visits = await staff.get('/api/visitor-orders?page=1&limit=25');
      expect(visits.status).toBe(200);

      // No admin-only order listing leaks into the portal surface.
      const orders = await staff.get('/api/orders?page=1&limit=20');
      expect(orders.status).toBe(200);
      expect(orders.body.meta.total).toBe(0);
    });
  });
});
