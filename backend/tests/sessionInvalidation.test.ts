import request from 'supertest';
import { createApp } from '../app';

describe('session invalidation', () => {
  const admin = request.agent(createApp());
  const admin2 = request.agent(createApp());
  const staffA = request.agent(createApp());
  const staffB = request.agent(createApp());

  const SETUP_TOKEN = 'test-setup-token';
  let staffId = '';

  const data = (res: request.Response) => res.body.data;

  beforeAll(async () => {
    const setup = await admin.post('/api/auth/setup').send({
      setupToken: SETUP_TOKEN,
      name: 'Session Admin',
      email: 'session-admin@test.local',
      password: 'Sup3rSecret!',
    });
    expect(setup.status).toBe(201);

    const staffRes = await admin.post('/api/staff-users').send({
      name: 'Session Staff',
      email: 'session-staff@test.local',
      username: 'session.staff',
      password: 'StaffPass123!',
    });
    expect(staffRes.status).toBe(201);
    staffId = data(staffRes).staff._id;
  });

  it('admin self password change invalidates other sessions but keeps current', async () => {
    const login1 = await admin.post('/api/auth/login').send({ identifier: 'session-admin@test.local', password: 'Sup3rSecret!' });
    expect(login1.status).toBe(200);
    const login2 = await admin2.post('/api/auth/login').send({ identifier: 'session-admin@test.local', password: 'Sup3rSecret!' });
    expect(login2.status).toBe(200);

    const changed = await admin.post('/api/me/change-password').send({ currentPassword: 'Sup3rSecret!', newPassword: 'Sup3rSecret!2' });
    expect(changed.status).toBe(200);

    const meCurrent = await admin.get('/api/me');
    expect(meCurrent.status).toBe(200);

    const meOther = await admin2.get('/api/me');
    expect(meOther.status).toBe(401);
  });

  it('staff reset password invalidates existing sessions', async () => {
    const loginA = await staffA.post('/api/auth/login').send({ identifier: 'session.staff', password: 'StaffPass123!' });
    expect(loginA.status).toBe(200);
    const loginB = await staffB.post('/api/auth/login').send({ identifier: 'session.staff', password: 'StaffPass123!' });
    expect(loginB.status).toBe(200);

    const reset = await admin.post(`/api/staff-users/${staffId}/reset-password`).send({ password: 'ResetPass123!' });
    expect(reset.status).toBe(200);

    expect((await staffA.get('/api/me')).status).toBe(401);
    expect((await staffB.get('/api/me')).status).toBe(401);
  });

  it('staff deactivation invalidates existing session', async () => {
    const login = await staffA.post('/api/auth/login').send({ identifier: 'session.staff', password: 'ResetPass123!' });
    expect(login.status).toBe(200);

    const deactivate = await admin.patch(`/api/staff-users/${staffId}/status`).send({ employmentStatus: 'INACTIVE' });
    expect(deactivate.status).toBe(200);

    const me = await staffA.get('/api/me');
    expect(me.status).toBe(403);
    expect(me.body.code).toBe('ACCOUNT_DISABLED');
  });
});
