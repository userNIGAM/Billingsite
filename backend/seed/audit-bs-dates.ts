/**
 * Dry-run audit for suspicious BS business dates.
 *
 * Usage:
 *   npx tsx seed/audit-bs-dates.ts
 *
 * Read-only. Does not modify data.
 * Flags records where stored BS businessDate differs from the BS date derived
 * from createdAt (Kathmandu) or where a naive AD->BS year+57/month-day copy
 * pattern is detected. Review manually before any correction.
 */
import mongoose from 'mongoose';
import { env } from '../config/env';
import { adToBs, bsToAd, toBusinessDate, validateDateStr } from '../utils/date';

type Mapping = { collection: string; fields: string[]; createdAt?: boolean };

const mappings: Mapping[] = [
  { collection: 'consumptiontransactions', fields: ['businessDate'], createdAt: true },
  { collection: 'dailyconsumptions', fields: ['businessDate'], createdAt: true },
  { collection: 'payments', fields: ['paymentDate'], createdAt: true },
  { collection: 'paymentrequests', fields: ['paymentDate'], createdAt: true },
  { collection: 'bills', fields: ['businessDate', 'periodStart', 'periodEnd'], createdAt: true },
  { collection: 'expenses', fields: ['businessDate'], createdAt: true },
  { collection: 'stafforders', fields: ['businessDate'], createdAt: true },
  { collection: 'temporaryvisitororders', fields: ['businessDate'], createdAt: true },
];

function naiveYearShiftBs(value: string): string | null {
  // Wrong pattern: AD YYYY-MM-DD was "converted" by adding 56/57 to year and keeping month/day.
  // If stored BS is Y-M-D, possible source AD is (Y-57)-M-D etc.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  for (const off of [56, 57, 58]) {
    const ad = `${y - off}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    try {
      const correct = adToBs(ad);
      if (correct !== value) return `${value} looks like naive year+${off} copy of AD ${ad}; correct BS would be ${correct}`;
    } catch { /* ignore */ }
  }
  return null;
}

async function main() {
  await mongoose.connect(env.mongodbUri);
  const db = mongoose.connection.db!;
  const findings: any[] = [];
  try {
    for (const mapping of mappings) {
      if (!(await db.listCollections({ name: mapping.collection }).hasNext())) continue;
      const cursor = db.collection(mapping.collection).find({});
      while (await cursor.hasNext()) {
        const doc = await cursor.next();
        if (!doc) continue;
        for (const field of mapping.fields) {
          const value = doc[field];
          if (typeof value !== 'string') continue;
          if (!validateDateStr(value)) {
            findings.push({ collection: mapping.collection, id: String(doc._id), field, value, issue: 'invalid/unsupported BS date' });
            continue;
          }
          const naive = naiveYearShiftBs(value);
          if (naive) findings.push({ collection: mapping.collection, id: String(doc._id), field, value, issue: naive, adEquivalent: bsToAd(value) });
          if (mapping.createdAt && doc.createdAt instanceof Date) {
            const createdBs = toBusinessDate(doc.createdAt);
            // only flag large mismatch (> 31 days) to avoid timezone-boundary noise
            const adStored = bsToAd(value);
            const adCreated = bsToAd(createdBs);
            const diffDays = Math.round((new Date(adStored + 'T00:00:00Z').getTime() - new Date(adCreated + 'T00:00:00Z').getTime()) / 86400000);
            if (Math.abs(diffDays) > 31) {
              findings.push({ collection: mapping.collection, id: String(doc._id), field, value, issue: `stored BS differs from createdAt-derived BS by ${diffDays} days`, createdAt: doc.createdAt.toISOString(), createdAtBs: createdBs });
            }
          }
        }
      }
    }
    console.log(JSON.stringify({ findingsCount: findings.length, findings }, null, 2));
    console.log('Read-only audit complete. No data modified.');
  } finally {
    await mongoose.disconnect();
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
