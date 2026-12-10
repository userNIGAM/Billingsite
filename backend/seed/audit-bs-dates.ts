/**
 * Read-only BS business-date audit.
 *
 * Usage:
 *   npx tsx seed/audit-bs-dates.ts
 *   npx tsx seed/audit-bs-dates.ts --json
 *
 * READ ONLY: no writes, no migrations, no corrections.
 */
import mongoose from 'mongoose';
import { env } from '../config/env';
import { BUSINESS_DATE_MAPPINGS, classifyDateValue, isDateStr, isMonthStr } from './bsDateAudit';

type Finding = ReturnType<typeof classifyDateValue>['finding'];

async function main() {
  await mongoose.connect(env.mongodbUri);
  const db = mongoose.connection.db!;
  const json = process.argv.includes('--json');
  const report = {
    mode: 'READ_ONLY_AUDIT',
    databaseName: db.databaseName,
    collectionsInspected: [] as string[],
    collectionsMissing: [] as string[],
    totals: {
      collectionsInspected: 0,
      collectionsMissing: 0,
      recordsInspected: 0,
      dateValuesInspected: 0,
      validBs: 0,
      invalidBs: 0,
      ambiguousAdOrBs: 0,
      suspiciousPattern: 0,
      manualReview: 0,
    },
    byCollection: {} as Record<string, any>,
    findings: [] as NonNullable<Finding>[],
  };

  try {
    for (const mapping of BUSINESS_DATE_MAPPINGS) {
      const exists = await db.listCollections({ name: mapping.collection }).hasNext();
      if (!exists) {
        report.collectionsMissing.push(mapping.collection);
        report.totals.collectionsMissing++;
        report.byCollection[mapping.collection] = { missing: true };
        continue;
      }
      report.collectionsInspected.push(mapping.collection);
      report.totals.collectionsInspected++;
      const col = db.collection(mapping.collection);
      const stats = { recordsInspected: 0, dateValuesInspected: 0, validBs: 0, invalidBs: 0, ambiguousAdOrBs: 0, suspiciousPattern: 0, manualReview: 0 };
      const cursor = col.find({});
      while (await cursor.hasNext()) {
        const doc = await cursor.next() as Record<string, unknown> | null;
        if (!doc) continue;
        stats.recordsInspected++; report.totals.recordsInspected++;

        for (const field of mapping.fields) {
          const inspect = (fieldPath: string, value: unknown) => {
            if (value === null || value === undefined || value === '') return;
            if (!(isDateStr(value) || isMonthStr(value) || typeof value === 'string' || typeof value === 'number')) {
              // still count/report unexpected type
            }
            stats.dateValuesInspected++; report.totals.dateValuesInspected++;
            const result = classifyDateValue({
              collection: mapping.collection,
              id: String(doc._id),
              fieldPath,
              value,
              doc,
              hasCreatedAtContext: mapping.hasCreatedAtContext,
            });
            if (result.kind === 'valid_bs') { stats.validBs++; report.totals.validBs++; return; }
            const finding = result.finding!;
            report.findings.push(finding);
            if (result.kind === 'invalid_bs') { stats.invalidBs++; report.totals.invalidBs++; stats.manualReview++; report.totals.manualReview++; }
            else if (result.kind === 'ambiguous_ad_or_bs') { stats.ambiguousAdOrBs++; report.totals.ambiguousAdOrBs++; stats.manualReview++; report.totals.manualReview++; }
            else if (result.kind === 'suspicious_pattern') { stats.suspiciousPattern++; report.totals.suspiciousPattern++; stats.manualReview++; report.totals.manualReview++; }
          };

          if (field.includes('.*.')) {
            const [arrayName, childPath] = field.split('.*.');
            const rows = Array.isArray(doc[arrayName]) ? (doc[arrayName] as Record<string, unknown>[]) : [];
            rows.forEach((row, index) => inspect(`${arrayName}.${index}.${childPath}`, row?.[childPath]));
          } else {
            inspect(field, doc[field]);
          }
        }
      }
      report.byCollection[mapping.collection] = stats;
    }

    // sanity: manualReview should equal invalid+ambiguous+suspicious
    const sum = report.totals.invalidBs + report.totals.ambiguousAdOrBs + report.totals.suspiciousPattern;
    if (sum !== report.totals.manualReview) {
      report.totals.manualReview = sum;
    }

    if (json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(JSON.stringify(report, null, 2));
    }
    console.error('Read-only audit complete. No data modified.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
