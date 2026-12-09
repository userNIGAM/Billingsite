import bcrypt from 'bcryptjs';
import { Admin } from '../models/admin.model';
import { writeAuditLog } from '../services/audit.service';

export async function seedAdmin(input: { name: string; email: string; password: string }): Promise<string> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const { password } = input;

  if (!name || !email || !password) {
    throw new Error('ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD must be set before seeding.');
  }
  if (password.length < 8 || password.length > 100) {
    throw new Error('ADMIN_PASSWORD must be between 8 and 100 characters.');
  }

  const existing = await Admin.findOne({ email });
  if (existing) {
    if (!(await bcrypt.compare(password, existing.passwordHash))) {
      throw new Error(`Admin ${email} already exists with a different password; refusing to overwrite it.`);
    }
    return String(existing._id);
  }

  if ((await Admin.countDocuments()) > 0) {
    throw new Error('An admin account already exists; refusing to create another admin.');
  }

  const admin = await Admin.create({
    name,
    email,
    passwordHash: await bcrypt.hash(password, 12),
    role: 'ADMIN',
    isActive: true,
  });

  await writeAuditLog({
    action: 'ADMIN_CREATED',
    entity: 'Admin',
    entityId: String(admin._id),
    after: { name: admin.name, email: admin.email },
  });

  return String(admin._id);
}
