/**
 * Read-only human-review export for ambiguous/suspicious/invalid business dates.
 *
 * Usage:
 *   npx tsx seed/export-bs-date-review.ts
 *   npx tsx seed/export-bs-date-review.ts --out ./tmp/date-review
 *
 * READ ONLY. No DB writes. No corrections.
 */
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { adToBs, bsToAd, toBusinessDate, validateDateStr } from '../utils/date';
import { BUSINESS_DATE_MAPPINGS, classifyDateValue, isDateStr, isMonthStr } from './bsDateAudit';

type Row = Record<string, string | number | boolean | null>;

function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
function toCsv(rows: Row[], columns: string[]): string {
  const header = columns.map(csvEscape).join(',');
  const lines = rows.map((r) => columns.map((c) => csvEscape(r[c] ?? '')).join(','));
  return [header, ...lines].join('\n') + '\n';
}
function asString(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}
function iso(v: unknown): string {
  return v instanceof Date ? v.toISOString() : asString(v);
}
function safeBsToAd(value: string): string { try { return bsToAd(value); } catch { return ''; } }
function safeAdToBs(value: string): string { try { return adToBs(value); } catch { return ''; } }

function contextFor(doc: Record<string, unknown>, collection: string): Record<string, unknown> {
  const pick = (...keys: string[]) => {
    const out: Record<string, unknown> = {};
    for (const k of keys) if (doc[k] !== undefined && doc[k] !== null && doc[k] !== '') out[k] = doc[k];
    return out;
  };
  switch (collection) {
    case 'consumptiontransactions':
      return pick('transactionCode','khataId','consumerType','consumerId','consumerNameSnapshot','consumerContextSnapshot','itemId','itemNameSnapshot','servingLabel','quantity','totalPaisa','businessDate','createdAt');
    case 'dailyconsumptions':
      return pick('khataId','consumerId','consumerType','consumerNameSnapshot','consumerContextSnapshot','itemId','itemNameSnapshot','servingLabel','quantity','totalPaisa','businessDate');
    case 'payments':
      return pick('paymentCode','khataId','bossId','staffId','payerNameSnapshot','amountPaisa','paymentDate','method','reference','createdAt');
    case 'paymentrequests':
      return pick('khataId','payerNameSnapshot','amountPaisa','paymentDate','reference','status','createdAt');
    case 'bills':
      return pick('billNumber','khataId','bossId','staffId','scope','payerNameSnapshot','periodStart','periodEnd','businessDate','createdAt');
    case 'monthlysummaries':
      return pick('periodKey','periodStart','periodEnd');
    case 'expenses':
      return pick('expenseCode','description','amountPaisa','businessDate','categoryId','createdAt');
    case 'khatas':
      return pick('khataCode','type','displayName','phone','status','startDate','endDate','createdAt');
    case 'bosses':
      return pick('khataId','name','phone','status','startDate','endDate','createdAt');
    case 'staffs':
      return pick('khataId','bossId','name','phone','status','startDate','endDate','createdAt');
    case 'customerrequests':
      return pick('name','phone','requestType','status','startDate','createdAt');
    case 'stafforders':
      return pick('orderCode','staffNameSnapshot','khataId','businessDate','status','createdAt');
    case 'temporaryvisitororders':
      return pick('orderCode','visitorLabel','businessDate','status','retentionDeleteAfter','createdAt');
    case 'stockmovements':
      return pick('inventoryItemId','movementType','quantity','businessDate','createdAt');
    default:
      return {};
  }
}

async function main() {
  const outArgIdx = process.argv.indexOf('--out');
  const outDir = outArgIdx >= 0 ? process.argv[outArgIdx + 1] : path.resolve(process.cwd(), '../tmp/bs-date-review');
  if (!outDir) throw new Error('Missing --out directory');
  fs.mkdirSync(outDir, { recursive: true });

  await mongoose.connect(env.mongodbUri);
  const db = mongoose.connection.db!;
  const report: any = {
    mode: 'READ_ONLY_EXPORT',
    databaseName: db.databaseName,
    generatedAt: new Date().toISOString(),
    outDir,
    collectionsInspected: [],
    collectionsMissing: [],
    totals: { recordsInspected: 0, dateValuesInspected: 0, validBs: 0, invalidBs: 0, ambiguousAdOrBs: 0, suspiciousPattern: 0, manualReview: 0 },
    byCollection: {},
    files: {},
  };

  const rows: Row[] = [];
  try {
    for (const mapping of BUSINESS_DATE_MAPPINGS) {
      const exists = await db.listCollections({ name: mapping.collection }).hasNext();
      if (!exists) {
        report.collectionsMissing.push(mapping.collection);
        report.byCollection[mapping.collection] = { missing: true };
        continue;
      }
      report.collectionsInspected.push(mapping.collection);
      const stats = { recordsInspected: 0, dateValuesInspected: 0, validBs: 0, invalidBs: 0, ambiguousAdOrBs: 0, suspiciousPattern: 0, manualReview: 0 };
      const cursor = db.collection(mapping.collection).find({});
      while (await cursor.hasNext()) {
        const doc = await cursor.next() as Record<string, unknown> | null;
        if (!doc) continue;
        stats.recordsInspected++; report.totals.recordsInspected++;

        for (const field of mapping.fields) {
          const inspect = (fieldPath: string, value: unknown) => {
            if (value === null || value === undefined || value === '') return;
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
            if (result.kind === 'invalid_bs') { stats.invalidBs++; report.totals.invalidBs++; stats.manualReview++; report.totals.manualReview++; }
            if (result.kind === 'ambiguous_ad_or_bs') { stats.ambiguousAdOrBs++; report.totals.ambiguousAdOrBs++; stats.manualReview++; report.totals.manualReview++; }
            if (result.kind === 'suspicious_pattern') { stats.suspiciousPattern++; report.totals.suspiciousPattern++; stats.manualReview++; report.totals.manualReview++; }

            const stored = asString(value);
            const bsInterpAd = finding.bsInterpretationAdEquivalent || (isDateStr(stored) && validateDateStr(stored) ? safeBsToAd(stored) : '');
            const adInterpBs = finding.adInterpretationBsEquivalent || (isDateStr(stored) ? safeAdToBs(stored) : (isMonthStr(stored) ? safeAdToBs(`${stored}-01`).slice(0,7) : ''));
            const createdAt = finding.createdAt || iso(doc.createdAt);
            const createdAtAd = finding.createdAtKathmanduAd || '';
            const createdAtBs = finding.createdAtKathmanduBs || (doc.createdAt instanceof Date ? (()=>{ try { return toBusinessDate(doc.createdAt as Date); } catch { return ''; } })() : '');

            rows.push({
              review_status: 'NEEDS_OWNER_CONFIRMATION',
              classification: finding.kind,
              collection: mapping.collection,
              document_id: String(doc._id),
              field_path: fieldPath,
              stored_value: stored,
              interpretation_as_bs_value: isDateStr(stored) && validateDateStr(stored) ? stored : (isMonthStr(stored) && validateDateStr(`${stored}-01`) ? stored : ''),
              interpretation_as_bs_to_ad: bsInterpAd,
              interpretation_as_ad_value: isDateStr(stored) || isMonthStr(stored) ? stored : '',
              interpretation_as_ad_to_bs: adInterpBs,
              created_at_utc: createdAt,
              created_at_kathmandu_ad: createdAtAd,
              created_at_kathmandu_bs: createdAtBs,
              stored_equals_created_at_ad_local: finding.storedEqualsCreatedAtAdLocal ? 'YES' : 'NO',
              notes: finding.notes.join(' | '),
              context_json: JSON.stringify(contextFor(doc, mapping.collection)),
            });
          };

          if (field.includes('.*.')) {
            const [arrayName, childPath] = field.split('.*.');
            const arr = Array.isArray(doc[arrayName]) ? (doc[arrayName] as Record<string, unknown>[]) : [];
            arr.forEach((row, idx) => inspect(`${arrayName}.${idx}.${childPath}`, row?.[childPath]));
          } else {
            inspect(field, doc[field]);
          }
        }
      }
      report.byCollection[mapping.collection] = stats;
    }

    const columns = [
      'review_status','classification','collection','document_id','field_path','stored_value',
      'interpretation_as_bs_value','interpretation_as_bs_to_ad','interpretation_as_ad_value','interpretation_as_ad_to_bs',
      'created_at_utc','created_at_kathmandu_ad','created_at_kathmandu_bs','stored_equals_created_at_ad_local',
      'notes','context_json'
    ];

    const detailsPath = path.join(outDir, 'bs-date-review.csv');
    const summaryPath = path.join(outDir, 'bs-date-review-summary.json');
    const byCollectionPath = path.join(outDir, 'bs-date-review-by-collection.csv');
    fs.writeFileSync(detailsPath, toCsv(rows, columns), 'utf8');

    const byCollectionRows: Row[] = Object.entries(report.byCollection).map(([collection, stats]: any) => ({ collection, ...stats }));
    fs.writeFileSync(byCollectionPath, toCsv(byCollectionRows, ['collection','missing','recordsInspected','dateValuesInspected','validBs','invalidBs','ambiguousAdOrBs','suspiciousPattern','manualReview']), 'utf8');
    report.files = { detailsCsv: detailsPath, summaryJson: summaryPath, byCollectionCsv: byCollectionPath };
    report.totals.manualReview = report.totals.invalidBs + report.totals.ambiguousAdOrBs + report.totals.suspiciousPattern;
    fs.writeFileSync(summaryPath, JSON.stringify(report, null, 2), 'utf8');

    console.log(JSON.stringify({ ok: true, databaseName: report.databaseName, outDir, totals: report.totals, files: report.files, collectionsMissing: report.collectionsMissing }, null, 2));
    console.error('Read-only export complete. No data modified.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
