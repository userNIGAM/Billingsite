import mongoose from 'mongoose';
import '../models';
import { createKhata } from '../services/khata.service';
import { createBoss, createStaff } from '../services/office.service';
import type { CurrentAdmin } from '../middleware/auth';

/**
 * A staff member's financial responsibility must be an explicit decision.
 * Belonging to a boss (or to the office pool) must never silently turn into an
 * OFFICE liability — that would move a personal due onto the office ledger.
 */
const admin: CurrentAdmin = {
  adminId: new mongoose.Types.ObjectId().toString(),
  adminName: 'Responsibility Test Admin',
  role: 'ADMIN',
  ip: '',
  userAgent: '',
};

async function newOffice(displayName: string) {
  const { khata } = await createKhata(
    { type: 'OFFICE', displayName, startDate: '2026-01-01', billingMode: 'MIXED' },
    admin
  );
  return String(khata._id);
}

describe('staff billing responsibility', () => {
  beforeEach(async () => {
    const collections = mongoose.connection.collections;
    for (const key of Object.keys(collections)) {
      if (key === 'admins') continue;
      await collections[key].deleteMany({});
    }
  });

  it('does not default a boss-less staff member to OFFICE', async () => {
    const khataId = await newOffice('Responsibility Pool Office');
    const staff = await createStaff(
      { khataId, name: 'Pool Person', startDate: '2026-01-01' },
      admin
    );
    expect(staff.bossId).toBeNull();
    expect(staff.billingResponsibility).toBe('SELF');
  });

  it('does not infer OFFICE from boss membership', async () => {
    const khataId = await newOffice('Responsibility Boss Office');
    const boss = await createBoss(
      { khataId, name: 'Responsibility Boss', startDate: '2026-01-01' },
      admin
    );
    const staff = await createStaff(
      { khataId, bossId: String(boss._id), name: 'Boss Group Person', startDate: '2026-01-01' },
      admin
    );
    expect(String(staff.bossId)).toBe(String(boss._id));
    expect(staff.billingResponsibility).toBe('SELF');
  });

  it('keeps an explicitly chosen OFFICE responsibility', async () => {
    const khataId = await newOffice('Responsibility Explicit Office');
    const boss = await createBoss(
      { khataId, name: 'Explicit Boss', startDate: '2026-01-01' },
      admin
    );
    const staff = await createStaff(
      {
        khataId,
        bossId: String(boss._id),
        name: 'Explicit Office Person',
        billingResponsibility: 'OFFICE',
        startDate: '2026-01-01',
      },
      admin
    );
    expect(staff.billingResponsibility).toBe('OFFICE');
  });
});
