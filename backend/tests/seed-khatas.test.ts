import { Bill } from '../models/bill.model';
import { Boss } from '../models/boss.model';
import { ConsumptionTransaction } from '../models/consumptionTransaction.model';
import { DailyConsumption } from '../models/dailyConsumption.model';
import { Expense } from '../models/expense.model';
import { Khata } from '../models/khata.model';
import { MonthlySummary } from '../models/monthlySummary.model';
import { Payment } from '../models/payment.model';
import { Staff } from '../models/staff.model';
import { StaffOrder } from '../models/staffOrder.model';
import { Counter } from '../models/counter.model';
import path from 'path';
import mongoose from 'mongoose';
import { getKhataDetail } from '../services/khata.service';
import {
  backendEnvPath,
  databaseNameFromUri,
  hostsFromUri,
  individualNames,
  officeSpecs,
  resolveSeedTarget,
  runSeed,
  seedKhataCatalog,
  seedUriFromEnv,
  validateSeedTarget,
} from '../seed/seed-khatas';

describe('seed-khatas catalog', () => {
  // The shared Jest setup resets once per file, but these tests each assume an
  // empty ledger. Clear the business collections before every case so a
  // previously seeded catalog cannot mask a conflict or an aborted write.
  beforeEach(async () => {
    const collections = mongoose.connection.collections;
    for (const key of Object.keys(collections)) {
      if (key === 'admins') continue;
      await collections[key].deleteMany({});
    }
  });

  it('is idempotent and creates exact zero-opening catalogs', async () => {
    const first = await seedKhataCatalog();
    expect(first.officesCreated).toBe(officeSpecs.length);
    expect(first.individualsCreated).toBe(individualNames.length);

    const second = await seedKhataCatalog();
    expect(second.officesCreated).toBe(0);
    expect(second.individualsCreated).toBe(0);
    expect(second.officesSkipped).toBe(officeSpecs.length);
    expect(second.individualsSkipped).toBe(individualNames.length);

    const expectedBosses = officeSpecs.reduce((sum, spec) => sum + (spec.bosses?.length ?? 0), 0);
    const expectedStaff = officeSpecs.reduce((sum, spec) => sum + (spec.staff?.length ?? 0), 0);

    // Pin the agreed migration scope so an accidental catalog edit cannot
    // quietly add or drop people.
    expect(officeSpecs).toHaveLength(27);
    expect(expectedBosses).toBe(15);
    expect(expectedStaff).toBe(32);
    expect(individualNames).toHaveLength(28);

    expect(await Khata.countDocuments({ type: 'OFFICE' })).toBe(officeSpecs.length);
    expect(await Khata.countDocuments({ type: 'INDIVIDUAL' })).toBe(individualNames.length);
    expect(await Khata.countDocuments()).toBe(officeSpecs.length + individualNames.length);
    expect(await Boss.countDocuments()).toBe(expectedBosses);
    expect(await Staff.countDocuments()).toBe(expectedStaff);

    // Names are preserved exactly and every new khata uses the shared
    // Birtamode / 9800000000 contact defaults.
    const officeNames = (await Khata.find({ type: 'OFFICE' }).lean()).map((row) => row.displayName).sort();
    expect(officeNames).toEqual(officeSpecs.map((spec) => spec.name).sort());
    const individualNamesInDb = (await Khata.find({ type: 'INDIVIDUAL' }).lean()).map((row) => row.displayName).sort();
    expect(individualNamesInDb).toEqual([...individualNames].sort());
    const zeroKhatas = await Khata.find({}).lean();
    expect(zeroKhatas.every((row) =>
      row.openingBalancePaisa === 0 && row.address === 'Birtamode' && row.phone === '9800000000'
    )).toBe(true);
    expect(await Boss.countDocuments({ openingBalancePaisa: { $ne: 0 } })).toBe(0);
    expect(await Staff.countDocuments({ openingBalancePaisa: { $ne: 0 } })).toBe(0);

    expect(await Bill.countDocuments()).toBe(0);
    expect(await Payment.countDocuments()).toBe(0);
    expect(await ConsumptionTransaction.countDocuments()).toBe(0);
    expect(await DailyConsumption.countDocuments()).toBe(0);
    expect(await StaffOrder.countDocuments()).toBe(0);
    expect(await Expense.countDocuments()).toBe(0);
    expect(await MonthlySummary.countDocuments()).toBe(0);
  });

  it('maps Soundlince, Alliance, and Grand responsibilities safely', async () => {
    await seedKhataCatalog();

    const soundlince = await Khata.findOne({ displayName: 'Soundlince' }).lean();
    expect(soundlince).not.toBeNull();
    const raju = await Boss.findOne({ khataId: soundlince!._id, name: 'Raju Sir' }).lean();
    expect(raju).not.toBeNull();
    expect(await Staff.findOne({ khataId: soundlince!._id, name: 'nishant dahal' }).lean())
      .toMatchObject({ bossId: raju!._id, billingResponsibility: 'SELF', openingBalancePaisa: 0 });
    expect(await Staff.findOne({ khataId: soundlince!._id, name: 'hem sir' }).lean())
      .toMatchObject({ bossId: raju!._id, billingResponsibility: 'OFFICE', openingBalancePaisa: 0 });

    // Suva Laxmi and Habtoor own their offices independently, and every one
    // of their staff members pays personally (SELF) even while grouped under a
    // boss. Office membership must never turn these into OFFICE liabilities.
    for (const [officeName, staffNames] of [
      ['Suva laxmi Diagnostic', ['Amita', 'Rojina Bhattarai']],
      ['habtoor', ['neha', 'samjhana', 'anita adhikari', 'champa pokhrel']],
    ] as const) {
      const office = await Khata.findOne({ displayName: officeName }).lean();
      expect(office).toMatchObject({ billingMode: 'MIXED', openingBalancePaisa: 0 });
      const staffRows = await Staff.find({ khataId: office!._id }).lean();
      expect(staffRows).toHaveLength(staffNames.length);
      expect(staffRows.map((row) => row.name).sort()).toEqual([...staffNames].sort());
      expect(staffRows.every((row) =>
        row.billingResponsibility === 'SELF'
        && row.openingBalancePaisa === 0
        && row.bossId !== null
      )).toBe(true);
    }

    // HK Manpower remains boss-paid in the ledger snapshot.
    const hk = await Khata.findOne({ displayName: 'HK Manpower' }).lean();
    const hkAnita = await Staff.findOne({ khataId: hk!._id, name: 'Anita' }).lean();
    expect(hkAnita?.bossId).not.toBeNull();
    expect(hkAnita).toMatchObject({ billingResponsibility: 'OFFICE', openingBalancePaisa: 0 });

    const alliance = await Khata.findOne({ displayName: 'Alliance' }).lean();
    expect(alliance).toMatchObject({ billingMode: 'GROUPS', openingBalancePaisa: 0 });
    expect(await Boss.countDocuments({ khataId: alliance!._id, name: 'Santosh dhakal' })).toBe(1);

    const grand = await Khata.findOne({ displayName: 'Grand' }).lean();
    expect(grand).toMatchObject({ billingMode: 'MIXED', openingBalancePaisa: 0 });
    const grandStaff = await Staff.find({ khataId: grand!._id }).lean();
    expect(grandStaff).toHaveLength(7);
    expect(grandStaff.every((row) =>
      row.billingResponsibility === 'SELF'
      && row.bossId === null
      && row.openingBalancePaisa === 0
    )).toBe(true);
  });

  it('keeps Suva Laxmi and Habtoor office and staff balances separate', async () => {
    await seedKhataCatalog();

    for (const [officeName, tag] of [
      ['Suva laxmi Diagnostic', 'SUVA'],
      ['habtoor', 'HABTOOR'],
    ] as const) {
      const office = await Khata.findOne({ displayName: officeName }).lean();
      expect(office).not.toBeNull();
      const staffRows = await Staff.find({ khataId: office!._id }).sort({ name: 1 }).lean();
      const officeDuePaisa = 700;
      const memberDuePaisa = staffRows.reduce((sum, _row, index) => sum + (index + 1) * 100, 0);

      await Bill.collection.insertMany([
        {
          _id: new mongoose.Types.ObjectId(),
          billNumber: `INV-SEED-${tag}-OFFICE`,
          khataId: office!._id,
          bossId: null,
          staffId: null,
          scope: 'OFFICE',
          isVoided: false,
          duePaisa: officeDuePaisa,
          periodStart: '2026-01-01',
          periodEnd: '2026-01-31',
        },
        ...staffRows.map((person, index) => ({
          _id: new mongoose.Types.ObjectId(),
          billNumber: `INV-SEED-${tag}-STAFF-${index + 1}`,
          khataId: office!._id,
          bossId: person.bossId,
          staffId: person._id,
          scope: 'STAFF',
          isVoided: false,
          duePaisa: (index + 1) * 100,
          periodStart: '2026-01-01',
          periodEnd: '2026-01-31',
        })),
      ]);

      const detail = await getKhataDetail(String(office!._id));
      expect(detail.officeOwnedOutstandingPaisa).toBe(officeDuePaisa);
      expect(detail.memberOutstandingPaisa).toBe(memberDuePaisa);
      expect(detail.combinedOutstandingPaisa).toBe(officeDuePaisa + memberDuePaisa);
      // Combined is informational only; it never becomes office-owned debt.
      expect(detail.officeOwnedOutstandingPaisa).not.toBe(detail.combinedOutstandingPaisa);
    }
  });

  it('rejects conflicting responsibility and unsafe database targets', async () => {
    await seedKhataCatalog();
    const grand = await Khata.findOne({ displayName: 'Grand' }).lean();
    await Staff.updateOne(
      { khataId: grand!._id, name: 'Anuja grand' },
      { $set: { billingResponsibility: 'OFFICE' } }
    );
    await expect(seedKhataCatalog()).rejects.toThrow('Seed conflict');

    expect(databaseNameFromUri('mongodb://localhost:27017/canteen-khata-new')).toBe('canteen-khata-new');
    expect(databaseNameFromUri('mongodb://localhost:27017')).toBeNull();
    const uri = 'mongodb://localhost:27017/canteen-khata-new';
    expect(hostsFromUri(uri)).toEqual(['localhost']);
    expect(() => validateSeedTarget(uri, 'canteen-khata-new', 'canteen-khata-new', 'localhost', 'development')).not.toThrow();
    expect(() => validateSeedTarget(uri, 'canteen-khata-new', undefined, 'localhost', 'development')).toThrow('SEED_EXPECTED_DATABASE_NAME');
    expect(() => validateSeedTarget(uri, 'wrong', 'canteen-khata-new', 'localhost', 'development')).toThrow('match exactly');
    expect(() => validateSeedTarget(uri, 'canteen-khata-new', 'canteen-khata-new', 'prod.example.net', 'development')).toThrow('hosts do not exactly match');
    expect(() => validateSeedTarget('mongodb://atlas-prod.example.net:27017/newdb', 'newdb', 'newdb', 'localhost', 'development')).toThrow('hosts do not exactly match');
    expect(() => validateSeedTarget('mongodb://localhost:27017/old-canteen', 'old-canteen', 'old-canteen', 'localhost', 'development')).toThrow('reserved, old, or production-like');
    // The old Atlas targets and MongoDB system databases are always refused.
    for (const blocked of ['khata', 'test', 'admin', 'local', 'config', 'canteen-prod']) {
      expect(() =>
        validateSeedTarget(`mongodb://localhost:27017/${blocked}`, blocked, blocked, 'localhost', 'development')
      ).toThrow('reserved, old, or production-like');
    }
    expect(() => validateSeedTarget(uri, 'canteen-khata-new', 'canteen-khata-new', 'localhost', 'production')).toThrow('NODE_ENV=production');
  });

  it('uses the application MONGODB_URI when the seed-specific URI is absent', () => {
    const applicationUri = 'mongodb://localhost:27017/canteen-khata-new';
    const explicitSeedUri = 'mongodb://localhost:27017/canteen-khata-seed';

    expect(seedUriFromEnv(undefined, applicationUri)).toBe(applicationUri);
    expect(seedUriFromEnv('', applicationUri)).toBe(applicationUri);
    expect(seedUriFromEnv('   ', applicationUri)).toBe(applicationUri);
    expect(seedUriFromEnv(explicitSeedUri, applicationUri)).toBe(explicitSeedUri);
    expect(seedUriFromEnv(undefined, undefined)).toBeUndefined();

    expect(resolveSeedTarget({
      applicationUri,
      confirmation: 'canteen-khata-new',
      expectedDatabase: 'canteen-khata-new',
      approvedHosts: 'localhost',
      nodeEnv: 'development',
    })).toEqual({ uri: applicationUri, dbName: 'canteen-khata-new' });

    // The application URI is read from backend/.env, resolved from this file.
    expect(path.basename(backendEnvPath())).toBe('.env');
    expect(path.dirname(backendEnvPath())).toBe(path.resolve(__dirname, '..'));
  });

  it('rejects a missing or invalid URI before connecting', async () => {
    const connectSpy = jest
      .spyOn(mongoose, 'connect')
      .mockRejectedValue(new Error('connect should not be called'));

    await expect(runSeed({
      env: {},
      confirmation: 'canteen-khata-new',
      log: () => undefined,
    })).rejects.toThrow('SEED_MONGODB_URI or MONGODB_URI is required.');

    await expect(runSeed({
      env: {
        MONGODB_URI: 'not-a-mongodb-uri',
        SEED_EXPECTED_DATABASE_NAME: 'canteen-khata-new',
        SEED_APPROVED_MONGODB_HOSTS: 'localhost',
      },
      confirmation: 'canteen-khata-new',
      log: () => undefined,
    })).rejects.toThrow('explicit database name');

    await expect(runSeed({
      env: {
        MONGODB_URI: 'mongodb://localhost:27017/canteen-khata-new',
        SEED_EXPECTED_DATABASE_NAME: 'canteen-khata-new',
        SEED_APPROVED_MONGODB_HOSTS: 'localhost',
      },
      confirmation: 'different-database',
      log: () => undefined,
    })).rejects.toThrow('must match exactly');

    expect(connectSpy).not.toHaveBeenCalled();
    connectSpy.mockRestore();
  });

  it('detects later preflight conflicts before creating any catalog entries', async () => {
    await Khata.create({
      khataCode: 'KH-900001',
      type: 'OFFICE',
      displayName: 'Grand',
      searchName: 'grand',
      startDate: '2026-01-01',
      billingMode: 'GROUPS',
      openingBalancePaisa: 0,
    });

    await expect(seedKhataCatalog()).rejects.toThrow('billingMode');
    expect(await Khata.countDocuments({ type: 'OFFICE' })).toBe(1);
  });

  it('aborts all seed writes when a transaction fails after earlier inserts', async () => {
    await Counter.create({ _id: 'khata', seq: 1 });
    await Khata.create({
      khataCode: 'KH-000029',
      type: 'INDIVIDUAL',
      displayName: 'Unrelated existing record',
      searchName: 'unrelated existing record',
      startDate: '2026-01-01',
      openingBalancePaisa: 0,
    });

    await expect(seedKhataCatalog()).rejects.toThrow();
    expect(await Khata.countDocuments({ type: 'OFFICE' })).toBe(0);
    expect(await Khata.countDocuments({ displayName: 'Unrelated existing record' })).toBe(1);
    expect(await Counter.findById('khata').then((counter) => counter?.seq)).toBe(1);
  });

  it('reports office, member, and combined balances across more than 100 bills', async () => {
    const khata = await Khata.create({
      khataCode: 'KH-900002',
      type: 'OFFICE',
      displayName: 'Balance isolation office',
      searchName: 'balance isolation office',
      startDate: '2026-01-01',
      billingMode: 'MIXED',
      openingBalancePaisa: 0,
    });
    const memberStaffId = new mongoose.Types.ObjectId();
    const officeBills = Array.from({ length: 105 }, (_, index) => ({
      _id: new mongoose.Types.ObjectId(),
      billNumber: `INV-TEST-${index + 1}`,
      khataId: khata._id,
      bossId: null,
      staffId: null,
      scope: 'OFFICE',
      isVoided: false,
      duePaisa: 100,
      periodStart: `2026-${String(Math.floor(index / 28) + 1).padStart(2, '0')}-${String((index % 28) + 1).padStart(2, '0')}`,
      periodEnd: '2026-12-31',
    }));
    await Bill.collection.insertMany([
      ...officeBills,
      {
        _id: new mongoose.Types.ObjectId(),
        billNumber: 'INV-TEST-STAFF',
        khataId: khata._id,
        bossId: null,
        staffId: memberStaffId,
        scope: 'STAFF',
        isVoided: false,
        duePaisa: 250,
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
      },
    ]);

    const detail = await getKhataDetail(String(khata._id));
    expect(detail.officeOwnedOutstandingPaisa).toBe(10500);
    expect(detail.memberOutstandingPaisa).toBe(250);
    expect(detail.combinedOutstandingPaisa).toBe(10750);
    expect(detail.officeOwnedOutstandingPaisa).not.toBe(detail.combinedOutstandingPaisa);
  });
});
