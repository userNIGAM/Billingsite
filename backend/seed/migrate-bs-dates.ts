/**
 * One-time AD business-date migration / corrective audit.
 *
 * Safe usage:
 *   npm run migrate:bs-dates -- --dry-run
 *   npm run migrate:bs-dates -- --apply --backup
 *
 * Default is dry-run. `--apply` is mandatory for writes and `--backup` copies
 * every affected collection before changing it. Each converted document
 * receives an internal migration marker, making retries idempotent.
 *
 * IMPORTANT: YYYY-MM-DD strings are ambiguous when the year is 2000-2034
 * because that value can be either an AD date or a BS date. This script does
 * NOT guess for ambiguous values. It reports them for manual review unless
 * --assume-ad is explicitly provided.
 */
import mongoose from 'mongoose';
import { env } from '../config/env';
import { adToBs, validateDateStr } from '../utils/date';

type Mapping = { collection: string; fields: string[] };

const mappings: Mapping[] = [
  { collection: 'consumptiontransactions', fields: ['businessDate'] },
  { collection: 'dailyconsumptions', fields: ['businessDate'] },
  { collection: 'payments', fields: ['paymentDate'] },
  { collection: 'paymentrequests', fields: ['paymentDate'] },
  { collection: 'bills', fields: ['businessDate', 'periodStart', 'periodEnd', 'lineItems.*.businessDate'] },
  { collection: 'monthlysummaries', fields: ['periodKey', 'periodStart', 'periodEnd'] },
  { collection: 'expenses', fields: ['businessDate'] },
  { collection: 'khatas', fields: ['startDate', 'endDate'] },
  { collection: 'bosses', fields: ['startDate', 'endDate'] },
  { collection: 'staff', fields: ['startDate', 'endDate'] },
  { collection: 'customerrequests', fields: ['startDate'] },
  { collection: 'stafforders', fields: ['businessDate'] },
  { collection: 'temporaryvisitororders', fields: ['businessDate', 'retentionDeleteAfter'] },
  { collection: 'stockmovements', fields: ['businessDate'] },
];

const VERSION = 'bs-business-date-v1';
const isApply = process.argv.includes('--apply');
const isBackup = process.argv.includes('--backup');
const assumeAd = process.argv.includes('--assume-ad');
const isDryRun = !isApply;

function isDateStr(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}
function isMonthStr(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}$/.test(value);
}

function getPath(source: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((value, part) => {
    if (part === '*') return value;
    return value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined;
  }, source);
}

function convertedValue(value: unknown, source: string, failures: string[], ambiguous: string[]): unknown {
  if (value === null || value === undefined || value === '') return value;

  if (isMonthStr(value)) {
    const year = Number(value.slice(0, 4));
    const adCandidate = year >= 1900 && year <= 2034;
    const bsCandidate = validateDateStr(`${value}-01`);
    if (adCandidate && bsCandidate) {
      ambiguous.push(`${source}: ${value} (ambiguous AD/BS month)`);
      if (!assumeAd) return value;
    }
    if (adCandidate) {
      try { return adToBs(`${value}-01`).slice(0, 7); } catch (error) {
        failures.push(`${source}: ${error instanceof Error ? error.message : String(error)}`);
        return value;
      }
    }
    if (bsCandidate) return value;
    failures.push(`${source}: unsupported or invalid month ${value}`);
    return value;
  }

  if (!isDateStr(value)) return value;

  const year = Number(value.slice(0, 4));
  const adCandidate = year >= 1900 && year <= 2034;
  const bsCandidate = validateDateStr(value);

  if (adCandidate && bsCandidate) {
    ambiguous.push(`${source}: ${value} (ambiguous: valid BS date and also looks like AD year range)`);
    if (!assumeAd) return value;
  }

  if (adCandidate) {
    try {
      const converted = adToBs(value);
      if (!validateDateStr(converted)) throw new Error(`converter returned ${converted}`);
      return converted;
    } catch (error) {
      failures.push(`${source}: ${error instanceof Error ? error.message : String(error)}`);
      return value;
    }
  }

  if (bsCandidate) return value; // already canonical BS

  failures.push(`${source}: unsupported or invalid date ${value}`);
  return value;
}

async function backupCollection(name: string, suffix: string): Promise<void> {
  const db = mongoose.connection.db!;
  const backupName = `${name}_ad_backup_${suffix}`;
  if (await db.listCollections({ name: backupName }).hasNext()) return;
  await db.collection(name).aggregate([{ $match: {} }, { $out: backupName }]).toArray();
  console.log(`Backup created: ${backupName}`);
}

async function main(): Promise<void> {
  await mongoose.connect(env.mongodbUri);
  const db = mongoose.connection.db!;
  const suffix = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  let inspected = 0;
  let affected = 0;
  let converted = 0;
  const failures: string[] = [];
  const ambiguous: string[] = [];

  try {
    console.log(`Mode: ${isDryRun ? 'DRY RUN (no writes)' : 'APPLY'}${assumeAd ? ' [assume-ad]' : ''}`);
    for (const mapping of mappings) {
      if (!(await db.listCollections({ name: mapping.collection }).hasNext())) {
        console.log(`Skip missing collection: ${mapping.collection}`);
        continue;
      }
      if (isApply && isBackup) await backupCollection(mapping.collection, suffix);

      const collection = db.collection(mapping.collection);
      const cursor = collection.find({ bsMigrationVersion: { $ne: VERSION } });
      let collectionAffected = 0;
      while (await cursor.hasNext()) {
        const document = await cursor.next();
        if (!document) continue;
        inspected += 1;
        const set: Record<string, unknown> = {};
        for (const field of mapping.fields) {
          if (field.includes('.*.')) {
            const [arrayName, childPath] = field.split('.*.');
            const rows = Array.isArray(document[arrayName]) ? document[arrayName] : [];
            rows.forEach((row, index) => {
              const value = getPath(row as Record<string, unknown>, childPath);
              const next = convertedValue(value, `${mapping.collection}/${document._id}.${field}[${index}]`, failures, ambiguous);
              if (next !== value) set[`${arrayName}.${index}.${childPath}`] = next;
            });
          } else {
            const value = document[field];
            const next = convertedValue(value, `${mapping.collection}/${document._id}.${field}`, failures, ambiguous);
            if (next !== value) set[field] = next;
          }
        }
        if (Object.keys(set).length === 0) continue;
        affected += 1;
        collectionAffected += 1;
        converted += Object.keys(set).length;
        if (isApply) {
          set.bsMigrationVersion = VERSION;
          await collection.updateOne({ _id: document._id }, { $set: set });
        }
      }
      console.log(`${mapping.collection}: ${collectionAffected} documents, ${isApply ? 'written' : 'would convert'}`);
    }

    console.log(JSON.stringify({ inspected, affected, converted, ambiguousCount: ambiguous.length, failuresCount: failures.length, ambiguous, failures }, null, 2));
    if (ambiguous.length > 0 && !assumeAd) {
      console.warn('Ambiguous dates found (valid as both AD-year-range and BS date). Review manually. Rerun with --assume-ad only when you are certain source values are AD.');
    }
    if (failures.length > 0) {
      throw new Error(`Migration stopped with ${failures.length} conversion failures; no guesses were made.`);
    }
    if (isDryRun) console.log('Review the preview, create a backup, then rerun with --apply --backup.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
