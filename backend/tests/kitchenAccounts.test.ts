import request from 'supertest';
import { createApp } from '../app';

describe('kitchen account foundation', () => {
  const admin = request.agent(createApp());
  const staff = request.agent(createApp());
  const kitchen = request.agent(createApp());

  const SETUP_TOKEN = 'test-setup-token';
  const STAFF_USERNAME = 'kitchen-staff-user';
  const STAFF_PASSWORD = 'StaffPass123!';
  const KITCHEN_USERNAME = 'kitchen.display1';
  const KITCHEN_PASSWORD = 'KitchenPass123!';

  let staffId = '';
  let kitchenId = '';

  const data = (res: request.Response) => res.body.data;

  beforeAll(async () => {
    const setup = await admin.post('/api/auth/setup').send({
      setupToken: SETUP_TOKEN,
      name: 'Kitchen Admin',
      email: 'kitchen-admin@test.local',
      password: 'Sup3rSecret!',
    });
    expect(setup.status).toBe(201);

    const staffRes = await admin.post('/api/staff-users').send({
      name: 'Staff User',
      email: 'kitchen-staff@test.local',
      username: STAFF_USERNAME,
      password: STAFF_PASSWORD,
    });
    expect(staffRes.status).toBe(201);
    staffId = data(staffRes).staff._id;

    const staffLogin = await staff.post('/api/auth/login').send({ identifier: STAFF_USERNAME, password: STAFF_PASSWORD });
    expect(staffLogin.status).toBe(200);
    expect(data(staffLogin).admin.role).toBe('STAFF');
  });

  it('admin can create a kitchen account and password is never returned', async () => {
    const res = await admin.post('/api/kitchen-users').send({
      name: 'Kitchen Display',
      email: 'kitchen@test.local',
      username: KITCHEN_USERNAME,
      password: KITCHEN_PASSWORD,
      jobTitle: 'Kitchen',
    });
    expect(res.status).toBe(201);
    const user = data(res).kitchen;
    kitchenId = user._id;
    expect(user.role).toBe('KITCHEN');
    expect(user.username).toBe(KITCHEN_USERNAME);
    expect(user.staffCode).toMatch(/^KIT-\d{6}$/);
    expect(user.isActive).toBe(true);
    expect(user.passwordHash).toBeUndefined();
    expect(user.password).toBeUndefined();
  });

  it('rejects duplicate username/email and invalid input', async () => {
    const dupeUser = await admin.post('/api/kitchen-users').send({
      name: 'Another',
      email: 'other-kitchen@test.local',
      username: KITCHEN_USERNAME,
      password: KITCHEN_PASSWORD,
    });
    expect(dupeUser.status).toBe(409);
    expect(dupeUser.body.code).toBe('USERNAME_TAKEN');

    const dupeEmail = await admin.post('/api/kitchen-users').send({
      name: 'Another',
      email: 'kitchen@test.local',
      username: 'other.kitchen',
      password: KITCHEN_PASSWORD,
    });
    expect(dupeEmail.status).toBe(409);
    expect(dupeEmail.body.code).toBe('EMAIL_TAKEN');

    const invalid = await admin.post('/api/kitchen-users').send({
      name: 'A',
      email: 'not-an-email',
      username: 'x',
      password: 'short',
    });
    expect(invalid.status).toBe(422);
  });

  it('only admin can manage kitchen accounts', async () => {
    const endpoints: Array<() => Promise<request.Response>> = [
      () => staff.get('/api/kitchen-users'),
      () => staff.post('/api/kitchen-users').send({ name: 'X', email: 'x@test.local', username: 'xxx123', password: 'Password123!' }),
      () => staff.get(`/api/kitchen-users/${kitchenId}`),
      () => staff.patch(`/api/kitchen-users/${kitchenId}`).send({ name: 'Nope' }),
      () => staff.patch(`/api/kitchen-users/${kitchenId}/status`).send({ employmentStatus: 'INACTIVE' }),
      () => staff.post(`/api/kitchen-users/${kitchenId}/reset-password`).send({ password: 'Password123!' }),
    ];
    for (const call of endpoints) {
      const res = await call();
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    }
  });

  it('kitchen login works and /me reports KITCHEN role', async () => {
    const login = await kitchen.post('/api/auth/login').send({ identifier: KITCHEN_USERNAME, password: KITCHEN_PASSWORD });
    expect(login.status).toBe(200);
    expect(data(login).admin.role).toBe('KITCHEN');
    expect(data(login).admin.passwordHash).toBeUndefined();

    const me = await kitchen.get('/api/me');
    expect(me.status).toBe(200);
    expect(data(me).admin.role).toBe('KITCHEN');
    expect(data(me).admin.username).toBe(KITCHEN_USERNAME);
  });

  it('kitchen cannot access admin-only or staff-only protected routes', async () => {
    const adminOnly = ['/api/khatas', '/api/staff-users', '/api/kitchen-users', '/api/analytics/overview', '/api/retention/runs'];
    for (const path of adminOnly) {
      const res = await kitchen.get(path);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    }

    // Staff-capable shared surfaces are still protected by role in this stage:
    // kitchen must not be treated as staff/admin for management access.
    const createOrder = await kitchen.post('/api/orders').send({
      consumerType: 'INDIVIDUAL',
      consumerId: '000000000000000000000000',
      lines: [],
      clientRequestId: 'k-1',
    });
    // Should be forbidden by role guard policy (not a successful order).
    expect([401, 403, 400]).toContain(createOrder.status);
    expect(createOrder.status).not.toBe(201);
  });

  it('admin can update kitchen account safely without role escalation', async () => {
    const res = await admin.patch(`/api/kitchen-users/${kitchenId}`).send({
      name: 'Kitchen Display Updated',
      phone: '9800000000',
      jobTitle: 'Kitchen Lead',
      role: 'ADMIN', // must be ignored/rejected by schema
      email: 'hacker@test.local',
      username: 'hacker',
      passwordHash: 'x',
    });
    // strict schema should reject unknown keys OR ignore them; either way role/email/username must not change
    if (res.status === 200) {
      const user = data(res).kitchen;
      expect(user.role).toBe('KITCHEN');
      expect(user.name).toBe('Kitchen Display Updated');
      expect(user.email).toBe('kitchen@test.local');
      expect(user.username).toBe(KITCHEN_USERNAME);
      expect(user.passwordHash).toBeUndefined();
    } else {
      expect(res.status).toBe(400);
      const detail = await admin.get(`/api/kitchen-users/${kitchenId}`);
      expect(detail.status).toBe(200);
      expect(data(detail).kitchen.role).toBe('KITCHEN');
      expect(data(detail).kitchen.email).toBe('kitchen@test.local');
    }
  });

  it('kitchen account endpoints do not expose staff/admin records', async () => {
    const detail = await admin.get(`/api/kitchen-users/${staffId}`);
    expect(detail.status).toBe(404);
    const list = await admin.get('/api/kitchen-users');
    expect(list.status).toBe(200);
    const rows = data(list).rows as Array<{ _id: string; role: string }>;
    expect(rows.every((r) => r.role === 'KITCHEN')).toBe(true);
    expect(rows.find((r) => r._id === staffId)).toBeUndefined();
  });

  it('invalid kitchen credentials rejected and inactive account cannot login/use session', async () => {
    const wrong = await request(createApp()).post('/api/auth/login').send({ identifier: KITCHEN_USERNAME, password: 'wrong-pass-123' });
    expect(wrong.status).toBe(401);

    const deactivate = await admin.patch(`/api/kitchen-users/${kitchenId}/status`).send({ employmentStatus: 'INACTIVE' });
    expect(deactivate.status).toBe(200);
    expect(data(deactivate).kitchen.isActive).toBe(false);

    const login = await request(createApp()).post('/api/auth/login').send({ identifier: KITCHEN_USERNAME, password: KITCHEN_PASSWORD });
    expect(login.status).toBe(403);
    expect(login.body.code).toBe('ACCOUNT_DISABLED');

    // Existing session should be rejected on next request.
    const blocked = await kitchen.get('/api/me');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('ACCOUNT_DISABLED');

    const reactivate = await admin.patch(`/api/kitchen-users/${kitchenId}/status`).send({ employmentStatus: 'ACTIVE' });
    expect(reactivate.status).toBe(200);
  });

  it('admin can reset kitchen password and old session is invalidated', async () => {
    const login = await kitchen.post('/api/auth/login').send({ identifier: KITCHEN_USERNAME, password: KITCHEN_PASSWORD });
    expect(login.status).toBe(200);

    const reset = await admin.post(`/api/kitchen-users/${kitchenId}/reset-password`).send({ password: 'NewKitchenPass123!' });
    expect(reset.status).toBe(200);
    expect(data(reset).kitchen.mustChangePassword).toBe(true);
    expect(data(reset).kitchen.passwordHash).toBeUndefined();

    // tokenVersion bump should invalidate existing session
    const oldSession = await kitchen.get('/api/me');
    expect(oldSession.status).toBe(401);

    const relogin = await kitchen.post('/api/auth/login').send({ identifier: KITCHEN_USERNAME, password: 'NewKitchenPass123!' });
    expect(relogin.status).toBe(200);
  });

  it('self-service password change invalidates other sessions, keeps current, and logout clears access', async () => {
    const other = request.agent(createApp());
    const login = await kitchen.post('/api/auth/login').send({ identifier: KITCHEN_USERNAME, password: 'NewKitchenPass123!' });
    expect(login.status).toBe(200);
    const otherLogin = await other.post('/api/auth/login').send({ identifier: KITCHEN_USERNAME, password: 'NewKitchenPass123!' });
    expect(otherLogin.status).toBe(200);

    const changed = await kitchen.post('/api/me/change-password').send({
      currentPassword: 'NewKitchenPass123!',
      newPassword: 'KitchenPass456!',
    });
    expect(changed.status).toBe(200);

    const currentSession = await kitchen.get('/api/me');
    expect(currentSession.status).toBe(200); // rotated cookie
    const otherSession = await other.get('/api/me');
    expect(otherSession.status).toBe(401); // tokenVersion bumped

    const logout = await kitchen.post('/api/auth/logout');
    expect(logout.status).toBe(200);
    const afterLogout = await kitchen.get('/api/me');
    expect(afterLogout.status).toBe(401);
  });
});
