import dotenv from 'dotenv';
import path from 'path';
import mongoose from 'mongoose';
import '../models';
import { Khata } from '../models/khata.model';
import { Boss } from '../models/boss.model';
import { Staff } from '../models/staff.model';
import { nextKhataCode } from '../services/counter.service';
import { normalizeSearch } from '../utils/pagination';
import { todayBusinessDate } from '../utils/date';

// Manual seed authorization requires:
//   SEED_MONGODB_URI (or the application's MONGODB_URI loaded from backend/.env),
//   SEED_EXPECTED_DATABASE_NAME, SEED_APPROVED_MONGODB_HOSTS, and
//   --confirm-seed=<database-name>.
// The explicit SEED_MONGODB_URI always wins. If it is absent, the existing
// application URI (MONGODB_URI) is used — there is no fallback to any other
// database URI. See the README seed instructions.
const ADDRESS = 'Birtamode';
const PHONE = '9800000000';

interface StaffSpec {
  name: string;
  boss?: string;
  responsibility: 'OFFICE' | 'SELF';
}

interface OfficeSpec {
  name: string;
  billingMode: 'DIRECT' | 'GROUPS' | 'MIXED';
  bosses?: string[];
  staff?: StaffSpec[];
}

export const officeSpecs: OfficeSpec[] = [
  { name: 'Frontlines', billingMode: 'DIRECT' },
  { name: 'NB', billingMode: 'GROUPS', bosses: ['manoj', 'rita'] },
  { name: 'HR', billingMode: 'GROUPS', bosses: ['suman katwal'] },
  {
    name: 'Soundlince',
    billingMode: 'MIXED',
    bosses: ['Raju Sir'],
    staff: [
      { name: 'nishant dahal', boss: 'Raju Sir', responsibility: 'SELF' },
      { name: 'dipak sir', boss: 'Raju Sir', responsibility: 'SELF' },
      { name: 'samikshya', boss: 'Raju Sir', responsibility: 'SELF' },
      { name: 'kishor sir', boss: 'Raju Sir', responsibility: 'SELF' },
      { name: 'Lila sir', boss: 'Raju Sir', responsibility: 'SELF' },
      { name: 'hem sir', boss: 'Raju Sir', responsibility: 'OFFICE' },
      { name: 'bhawani sir', boss: 'Raju Sir', responsibility: 'OFFICE' },
      { name: 'krishna sir', boss: 'Raju Sir', responsibility: 'OFFICE' },
      { name: 'sabin sir', boss: 'Raju Sir', responsibility: 'OFFICE' },
    ],
  },
  { name: 'Alliance', billingMode: 'GROUPS', bosses: ['Santosh dhakal'] },
  { name: 'D Proton', billingMode: 'DIRECT' },
  { name: 'Suva laxmi Diagnostic', billingMode: 'MIXED', bosses: ['Lab ko sir'], staff: [
    { name: 'Amita', boss: 'Lab ko sir', responsibility: 'SELF' },
    { name: 'Rojina Bhattarai', boss: 'Lab ko sir', responsibility: 'SELF' },
  ] },
  { name: 'Siddha Global', billingMode: 'GROUPS', bosses: ['Santosh'] },
  { name: 'habtoor', billingMode: 'MIXED', bosses: ['habtoor'], staff: [
    { name: 'neha', boss: 'habtoor', responsibility: 'SELF' },
    { name: 'samjhana', boss: 'habtoor', responsibility: 'SELF' },
    { name: 'anita adhikari', boss: 'habtoor', responsibility: 'SELF' },
    { name: 'champa pokhrel', boss: 'habtoor', responsibility: 'SELF' },
  ] },
  { name: 'National exports', billingMode: 'GROUPS', bosses: ['prakash', 'Mohan Dahal', 'Suraj Kamati'] },
  { name: 'AlNasar Manpower', billingMode: 'GROUPS', bosses: ['Roshan Upreti'] },
  { name: 'Sharon', billingMode: 'MIXED', staff: [
    { name: 'Asmit', responsibility: 'SELF' },
    { name: 'kritika', responsibility: 'SELF' },
    { name: 'yogesh', responsibility: 'SELF' },
  ] },
  { name: 'Honesty', billingMode: 'DIRECT' },
  { name: 'manaslu', billingMode: 'DIRECT' },
  { name: 'sunlight', billingMode: 'GROUPS', bosses: ['srijana mam'] },
  { name: 'royal and partner', billingMode: 'DIRECT' },
  { name: 'rhythm', billingMode: 'DIRECT' },
  { name: 'Inter', billingMode: 'MIXED', staff: [{ name: 'staff', responsibility: 'SELF' }] },
  { name: 'Bon Manpower', billingMode: 'DIRECT' },
  { name: 'Rajdhani Manpower', billingMode: 'DIRECT' },
  { name: 'AS Pawan bhai', billingMode: 'DIRECT' },
  { name: 'Grand suite', billingMode: 'MIXED', bosses: ['sandesh sir'], staff: [
    { name: 'suzu', boss: 'sandesh sir', responsibility: 'SELF' },
  ] },
  { name: 'HK Manpower', billingMode: 'MIXED', bosses: ['kedar sir'], staff: [
    { name: 'Anita', boss: 'kedar sir', responsibility: 'OFFICE' },
    { name: 'Rostika', boss: 'kedar sir', responsibility: 'OFFICE' },
  ] },
  { name: 'Golf star', billingMode: 'MIXED', staff: [{ name: 'susmita', responsibility: 'SELF' }] },
  { name: 'Asia orentitation', billingMode: 'MIXED', staff: [{ name: 'rita', responsibility: 'SELF' }] },
  { name: 'world ways', billingMode: 'MIXED', staff: [{ name: 'mohin', responsibility: 'SELF' }] },
  { name: 'Grand', billingMode: 'MIXED', staff: [
    { name: 'Anuja grand', responsibility: 'SELF' },
    { name: 'pren grand', responsibility: 'SELF' },
    { name: 'Tika grand', responsibility: 'SELF' },
    { name: 'santosh grand', responsibility: 'SELF' },
    { name: 'arjun grand', responsibility: 'SELF' },
    { name: 'rebecca grand', responsibility: 'SELF' },
    { name: 'Ranju grand', responsibility: 'SELF' },
  ] },
];

export const individualNames: string[] = [
  'kushal rai', 'arjun dai', 'Khem Dulal', 'chandra budathoki', 'Bibek Bhai',
  'chandra dd', 'manisha worldways', 'prashant bhattarai', 'Suraj sir',
  'dipak tiwari', 'global', 'Umesh subedi', 'Bipana rai (HR)',
  'manish Adhikari', 'khagendra rijal', 'bhupal bhattarai', 'khem nepal',
  'anmol', 'CN Bhandari', 'Diwash Shrestha', 'Sound system',
  'Ram Budathoki', 'sunkoshi sir', 'Guransh', 'Safa garney buini',
  'sound system driver', 'sushil bhattarai', 'Dawa Tamanag',
];

function conflict(message: string): never {
  throw new Error(`Seed conflict: ${message}`);
}

interface SeedPlan {
  offices: Array<{
    spec: OfficeSpec;
    id: mongoose.Types.ObjectId;
    exists: boolean;
    bosses: Array<{ name: string; id: mongoose.Types.ObjectId; exists: boolean }>;
    staff: Array<{ spec: StaffSpec; id: mongoose.Types.ObjectId; bossId: mongoose.Types.ObjectId | null; exists: boolean }>;
  }>;
  individuals: Array<{ name: string; id: mongoose.Types.ObjectId; exists: boolean }>;
}

function oneMatch<T>(matches: T[], label: string): T | undefined {
  if (matches.length > 1) conflict(`Multiple existing records match ${label}.`);
  return matches[0];
}

export async function preflightSeedCatalog(session?: mongoose.ClientSession): Promise<SeedPlan> {
  const [khatas, bosses, staff] = await Promise.all([
    Khata.find({}).session(session ?? null).lean(),
    Boss.find({}).session(session ?? null).lean(),
    Staff.find({}).session(session ?? null).lean(),
  ]);
  const offices: SeedPlan['offices'] = [];

  for (const spec of officeSpecs) {
    const sameName = khatas.filter((row) => row.displayName === spec.name);
    const office = oneMatch(sameName, `office "${spec.name}"`);
    if (office && office.type !== 'OFFICE') conflict(`"${spec.name}" exists as a non-office khata.`);
    if (office && office.billingMode !== spec.billingMode) {
      conflict(`${spec.name} has billingMode ${office.billingMode ?? 'null'}, expected ${spec.billingMode}`);
    }
    if (office && (office.openingBalancePaisa ?? 0) !== 0) {
      conflict(`${spec.name} already has openingBalancePaisa ${office.openingBalancePaisa}`);
    }
    if (office && (office.defaultStaffBillingResponsibility ?? 'SELF') !== 'SELF') {
      conflict(`${spec.name} defaults staff billing to ${office.defaultStaffBillingResponsibility}, expected SELF.`);
    }

    const officeId = office?._id ?? new mongoose.Types.ObjectId();
    const plannedBosses: SeedPlan['offices'][number]['bosses'] = [];
    for (const bossName of spec.bosses ?? []) {
      const matches = bosses.filter((row) => String(row.khataId) === String(officeId) && row.name === bossName);
      const existing = oneMatch(matches, `boss "${bossName}" at "${spec.name}"`);
      if (existing && (existing.openingBalancePaisa ?? 0) !== 0) {
        conflict(`Boss "${bossName}" already has openingBalancePaisa ${existing.openingBalancePaisa}`);
      }
      plannedBosses.push({
        name: bossName,
        id: existing?._id ?? new mongoose.Types.ObjectId(),
        exists: Boolean(existing),
      });
    }

    const plannedStaff: SeedPlan['offices'][number]['staff'] = [];
    for (const specStaff of spec.staff ?? []) {
      const matches = staff.filter((row) => String(row.khataId) === String(officeId) && row.name === specStaff.name);
      const existing = oneMatch(matches, `staff "${specStaff.name}" at "${spec.name}"`);
      const bossId = specStaff.boss
        ? plannedBosses.find((boss) => boss.name === specStaff.boss)?.id ?? null
        : null;
      if (specStaff.boss && !bossId) conflict(`Boss "${specStaff.boss}" was not declared for "${specStaff.name}".`);
      if (existing) {
        if (String(existing.bossId ?? '') !== String(bossId ?? '')) {
          conflict(`Staff "${specStaff.name}" is assigned to a different boss.`);
        }
        if ((existing.billingResponsibility ?? 'SELF') !== specStaff.responsibility) {
          conflict(`Staff "${specStaff.name}" has responsibility ${existing.billingResponsibility}, expected ${specStaff.responsibility}`);
        }
        if ((existing.openingBalancePaisa ?? 0) !== 0) {
          conflict(`Staff "${specStaff.name}" already has openingBalancePaisa ${existing.openingBalancePaisa}`);
        }
      }
      plannedStaff.push({
        spec: specStaff,
        id: existing?._id ?? new mongoose.Types.ObjectId(),
        bossId,
        exists: Boolean(existing),
      });
    }
    offices.push({
      spec,
      id: officeId,
      exists: Boolean(office),
      bosses: plannedBosses,
      staff: plannedStaff,
    });
  }

  const individuals: SeedPlan['individuals'] = [];
  for (const name of individualNames) {
    const sameName = khatas.filter((row) => row.displayName === name);
    const existing = oneMatch(sameName, `individual "${name}"`);
    if (existing && existing.type !== 'INDIVIDUAL') conflict(`"${name}" exists as a non-individual khata.`);
    if (existing && (existing.openingBalancePaisa ?? 0) !== 0) {
      conflict(`Individual "${name}" already has openingBalancePaisa ${existing.openingBalancePaisa}`);
    }
    individuals.push({
      name,
      id: existing?._id ?? new mongoose.Types.ObjectId(),
      exists: Boolean(existing),
    });
  }
  return { offices, individuals };
}

async function writeSeedPlan(plan: SeedPlan, session: mongoose.ClientSession) {
  const summary = {
    officesCreated: 0, officesSkipped: 0,
    bossesCreated: 0, bossesSkipped: 0,
    staffCreated: 0, staffSkipped: 0,
    individualsCreated: 0, individualsSkipped: 0,
  };
  const startDate = todayBusinessDate();
  for (const office of plan.offices) {
    if (office.exists) summary.officesSkipped++;
    else {
      await Khata.create([{
        _id: office.id,
        khataCode: await nextKhataCode(session),
        type: 'OFFICE',
        displayName: office.spec.name,
        searchName: normalizeSearch(office.spec.name),
        phone: PHONE,
        address: ADDRESS,
        status: 'ACTIVE',
        startDate,
        billingStartDay: 1,
        billingMode: office.spec.billingMode,
        defaultStaffBillingResponsibility: 'SELF',
        openingBalancePaisa: 0,
      }], { session });
      summary.officesCreated++;
    }
    for (const boss of office.bosses) {
      if (boss.exists) summary.bossesSkipped++;
      else {
        await Boss.create([{
          _id: boss.id,
          khataId: office.id,
          name: boss.name,
          searchName: normalizeSearch(boss.name),
          phone: PHONE,
          address: ADDRESS,
          openingBalancePaisa: 0,
          isDefault: false,
          status: 'ACTIVE',
          startDate,
        }], { session });
        summary.bossesCreated++;
      }
    }
    for (const person of office.staff) {
      if (person.exists) summary.staffSkipped++;
      else {
        await Staff.create([{
          _id: person.id,
          khataId: office.id,
          bossId: person.bossId,
          billingResponsibility: person.spec.responsibility,
          openingBalancePaisa: 0,
          name: person.spec.name,
          searchName: normalizeSearch(person.spec.name),
          phone: PHONE,
          address: ADDRESS,
          status: 'ACTIVE',
          startDate,
        }], { session });
        summary.staffCreated++;
      }
    }
  }
  for (const individual of plan.individuals) {
    if (individual.exists) summary.individualsSkipped++;
    else {
      await Khata.create([{
        _id: individual.id,
        khataCode: await nextKhataCode(session),
        type: 'INDIVIDUAL',
        displayName: individual.name,
        searchName: normalizeSearch(individual.name),
        phone: PHONE,
        address: ADDRESS,
        status: 'ACTIVE',
        startDate,
        billingStartDay: 1,
        openingBalancePaisa: 0,
      }], { session });
      summary.individualsCreated++;
    }
  }
  return summary;
}

export function databaseNameFromUri(uri: string): string | null {
  const authority = uri.match(/^mongodb(?:\+srv)?:\/\/([^/?#]+)(?:\/([^?#]*))?(?:\?[^#]*)?$/i);
  if (!authority) return null;
  const database = authority[2]?.split('/')[0];
  if (!database) return null;
  try {
    return decodeURIComponent(database);
  } catch {
    return null;
  }
}

export function hostsFromUri(uri: string): string[] | null {
  const match = uri.match(/^mongodb(?:\+srv)?:\/\/([^/?#]+)(?:\/[^?#]*)?(?:\?[^#]*)?$/i);
  if (!match) return null;
  const authority = match[1].slice(match[1].lastIndexOf('@') + 1);
  try {
    return authority.split(',').map((host) => {
      const hostname = new URL(`http://${host}`).hostname.toLowerCase();
      return hostname.startsWith('[') && hostname.endsWith(']')
        ? hostname.slice(1, -1)
        : hostname;
    });
  } catch {
    return null;
  }
}

/** `backend/.env`, resolved from this file rather than the caller's cwd. */
export function backendEnvPath(): string {
  return path.resolve(__dirname, '..', '.env');
}

/** Load the backend's existing .env without overriding already-set variables. */
export function loadBackendEnv(): void {
  dotenv.config({ path: backendEnvPath() });
}

/**
 * Pick the seed URI: an explicit SEED_MONGODB_URI wins, otherwise use the
 * application's existing MONGODB_URI. No other variable is ever consulted.
 */
export function seedUriFromEnv(
  seedUri: string | undefined,
  applicationUri: string | undefined
): string | undefined {
  const explicit = seedUri?.trim();
  if (explicit) return explicit;
  const application = applicationUri?.trim();
  return application || undefined;
}

export interface ResolveSeedTargetOptions {
  seedUri?: string;
  applicationUri?: string;
  confirmation?: string;
  expectedDatabase?: string;
  approvedHosts?: string;
  nodeEnv?: string;
}

/**
 * Resolve and fully validate the target before mongoose.connect is called.
 * The returned URI is never logged by the caller.
 */
export function resolveSeedTarget(options: ResolveSeedTargetOptions): { uri: string; dbName: string } {
  const uri = seedUriFromEnv(options.seedUri, options.applicationUri);
  if (!uri) throw new Error('SEED_MONGODB_URI or MONGODB_URI is required.');
  const dbName = validateSeedTarget(
    uri,
    options.confirmation,
    options.expectedDatabase,
    options.approvedHosts,
    options.nodeEnv
  );
  return { uri, dbName };
}

export function validateSeedTarget(
  uri: string | undefined,
  confirmation: string | undefined,
  expectedDatabase: string | undefined,
  approvedHosts: string | undefined,
  nodeEnv: string | undefined
) {
  if (!uri) throw new Error('SEED_MONGODB_URI is required.');
  if (!confirmation) throw new Error('Missing --confirm-seed=<database-name> explicit opt-in.');
  if (!expectedDatabase?.trim()) throw new Error('SEED_EXPECTED_DATABASE_NAME is required.');
  if (!approvedHosts?.trim()) throw new Error('SEED_APPROVED_MONGODB_HOSTS is required.');
  if (nodeEnv?.toLowerCase() === 'production') throw new Error('Refusing seed in NODE_ENV=production.');
  const dbName = databaseNameFromUri(uri);
  if (!dbName) throw new Error('The MongoDB URI must include an explicit database name.');
  if (dbName !== expectedDatabase || confirmation !== expectedDatabase) {
    throw new Error('URI database name, SEED_EXPECTED_DATABASE_NAME, and --confirm-seed must match exactly.');
  }
  // Refuse the old/production Atlas names and the MongoDB system databases.
  // `khata` and `test` are the known pre-migration targets from earlier work.
  const reserved = new Set(['khata', 'test', 'admin', 'local', 'config']);
  if (reserved.has(dbName.toLowerCase()) || /old|legacy|production|prod|live|render/i.test(dbName)) {
    throw new Error(`Refusing to seed database name "${dbName}" because it is reserved, old, or production-like.`);
  }
  const uriHosts = hostsFromUri(uri);
  const approved = approvedHosts.split(',').map((host) => host.trim().toLowerCase()).filter(Boolean);
  if (!uriHosts?.length || approved.length === 0) {
    throw new Error('MongoDB URI host and SEED_APPROVED_MONGODB_HOSTS must be valid.');
  }
  const normalize = (hosts: string[]) => [...new Set(hosts)].sort();
  if (JSON.stringify(normalize(uriHosts)) !== JSON.stringify(normalize(approved))) {
    throw new Error('MongoDB URI hosts do not exactly match SEED_APPROVED_MONGODB_HOSTS.');
  }
  return dbName;
}

async function assertTransactionSupport() {
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB connection is not ready.');
  const hello = await db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== 'isdbgrid') {
    throw new Error('Target MongoDB does not support transactions; no seed writes were made.');
  }
}

export async function seedKhataCatalog() {
  await assertTransactionSupport();
  const session = await mongoose.startSession();
  let summary: Awaited<ReturnType<typeof writeSeedPlan>> | undefined;
  try {
    await session.withTransaction(async () => {
      const plan = await preflightSeedCatalog(session);
      summary = await writeSeedPlan(plan, session);
    });
  } finally {
    await session.endSession();
  }
  if (!summary) throw new Error('Seed transaction completed without a result.');
  return summary;
}

export interface RunSeedOptions {
  env?: NodeJS.ProcessEnv;
  confirmation?: string;
  log?: (message: string) => void;
}

/**
 * Validate the target first, then connect. Tests exercise the rejection path
 * to prove an invalid/missing URI never reaches mongoose.connect.
 */
export async function runSeed(options: RunSeedOptions = {}) {
  const env = options.env ?? process.env;
  const confirmation = options.confirmation
    ?? process.argv.find((arg) => arg.startsWith('--confirm-seed='))?.split('=').slice(1).join('=');
  const target = resolveSeedTarget({
    seedUri: env.SEED_MONGODB_URI,
    applicationUri: env.MONGODB_URI,
    confirmation,
    expectedDatabase: env.SEED_EXPECTED_DATABASE_NAME,
    approvedHosts: env.SEED_APPROVED_MONGODB_HOSTS,
    nodeEnv: env.NODE_ENV,
  });
  // Show only the database name — never the URI, credentials, or hosts.
  // This is printed before any connection or write.
  (options.log ?? console.log)(`Target database: ${target.dbName}`);
  await mongoose.connect(target.uri);
  try {
    const summary = await seedKhataCatalog();
    (options.log ?? console.log)(`Seed complete: ${JSON.stringify(summary)}`);
    return summary;
  } finally {
    await mongoose.disconnect();
  }
}

async function main() {
  loadBackendEnv();
  await runSeed();
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/seed/seed-khatas.ts')) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Seed failed.';
    console.error(message.replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi, '[redacted MongoDB URI]'));
    process.exitCode = 1;
  });
}
