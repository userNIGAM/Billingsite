import bcrypt from 'bcryptjs';
import { Admin } from '../models/admin.model';
import { seedAdmin } from '../seed/seedAdmin';

describe('seedAdmin', () => {
  beforeEach(async () => {
    await Admin.deleteMany({});
  });

  it('creates an admin once and refuses credential or account replacement', async () => {
    const credentials = {
      name: 'Seed Admin',
      email: 'seed-admin@test.local',
      password: 'SeedPassword123!',
    };

    const id = await seedAdmin(credentials);
    const admin = await Admin.findById(id);

    expect(admin).not.toBeNull();
    if (!admin) throw new Error('Seeded admin was not found.');
    expect(admin.role).toBe('ADMIN');
    expect(admin.passwordHash).not.toBe(credentials.password);
    expect(await bcrypt.compare(credentials.password, admin.passwordHash)).toBe(true);
    await expect(seedAdmin(credentials)).resolves.toBe(id);
    await expect(seedAdmin({ ...credentials, password: 'DifferentPass123!' })).rejects.toThrow(
      'refusing to overwrite it'
    );
    await expect(seedAdmin({ ...credentials, email: 'second-admin@test.local' })).rejects.toThrow(
      'refusing to create another admin'
    );
    await expect(Admin.countDocuments()).resolves.toBe(1);
  });
});
