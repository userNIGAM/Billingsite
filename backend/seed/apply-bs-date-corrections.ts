/**
 * SAFE correction tool for reviewed BS business-date mappings.
 *
 * Usage:
 *   npx tsx seed/apply-bs-date-corrections.ts --mapping ./reviewed.json --dry-run
 *   npx tsx seed/apply-bs-date-corrections.ts --mapping ./reviewed.json --apply --backup
 *
 * Default: dry-run. No writes without --apply. --backup required for --apply.
 * Refuses ambiguous/unreviewed corrections. Requires explicit reviewed mapping file.
 */
import fs from 'fs';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { validateDateStr } from '../utils/date';
import { validateMappingFile, type ReviewedCorrection } from './bsDateCorrectionMapping';

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const argVal = (flag: string) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };

function getPathValue(source: any, fieldPath: string): unknown {
  return fieldPath.split('.').reduce((v: any, part: string) => (v == null ? undefined : v[part]), source);
}
function setPathUpdate(fieldPath: string) { return fieldPath; } // dot path works for Mongo updates

async function backupCollections(db: mongoose.mongo.Db, collections: string[], suffix: string) {
  for (const name of collections) {
    const backupName = `${name}_bsdate_backup_${suffix}`;
    if (await db.listCollections({ name: backupName }).hasNext()) continue;
    await db.collection(name).aggregate([{ $match: {} }, { $out: backupName }]).toArray();
    console.log(`Backup created: ${backupName}`);
  }
}

async function main() {
  const mappingPath = argVal('--mapping');
  const apply = has('--apply');
  const backup = has('--backup');
  const dryRun = !apply;
  const assumeAd = has('--assume-ad');

  if (assumeAd) {
    throw new Error('Refusing --assume-ad. Bulk AD assumption is disabled; provide an explicit reviewed mapping file.');
  }
  if (!mappingPath) throw new Error('Missing --mapping <reviewed-mapping.json>');
  if (apply && !backup) throw new Error('Refusing --apply without --backup. Take backup first.');

  const raw = JSON.parse(fs.readFileSync(mappingPath, 'utf8').replace(/^\uFEFF/, ''));
  const validated = validateMappingFile(raw);
  if (!validated.ok) {
    console.error(JSON.stringify({ ok: false, errors: validated.errors }, null, 2));
    throw new Error(`Invalid mapping file (${validated.errors.length} errors)`);
  }
  const mapping = validated.value;
  if (mapping.corrections.length === 0) {
    console.log(JSON.stringify({ ok: true, dryRun, message: 'No corrections provided. Nothing to do.' }, null, 2));
    return;
  }

  await mongoose.connect(env.mongodbUri);
  const db = mongoose.connection.db!;
  const suffix = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const report: any = { ok: false, dryRun, databaseName: db.databaseName, mappingPath, total: mapping.corrections.length, applied: 0, skippedAlreadyCorrect: 0, rejected: 0, results: [] as any[] };

  try {
    const collections = Array.from(new Set(mapping.corrections.map((c) => c.collection)));
    if (apply) await backupCollections(db, collections, suffix);

    for (const c of mapping.corrections as ReviewedCorrection[]) {
      const collection = db.collection(c.collection);
      const objId = mongoose.isValidObjectId(c.documentId) ? new mongoose.Types.ObjectId(c.documentId) : null;
      const doc = (objId ? await collection.findOne({ _id: objId } as any) : null)
        ?? await collection.findOne({ _id: c.documentId as any } as any);
      if (!doc) {
        report.rejected++; report.results.push({ status: 'rejected', reason: 'document_not_found', ...c });
        continue;
      }
      const current = getPathValue(doc, c.fieldPath);
      if (current !== c.originalStoredValue) {
        if (current === c.confirmedIntendedBsDate) {
          report.skippedAlreadyCorrect++; report.results.push({ status: 'skipped_already_correct', current, ...c });
          continue;
        }
        report.rejected++; report.results.push({ status: 'rejected', reason: 'original_value_mismatch', current, ...c });
        continue;
      }
      const confirmed = c.confirmedIntendedBsDate;
      const valid = /^\d{4}-\d{2}$/.test(confirmed) ? validateDateStr(`${confirmed}-01`) : validateDateStr(confirmed);
      if (!valid) { report.rejected++; report.results.push({ status: 'rejected', reason: 'invalid_confirmed_bs_date', ...c }); continue; }
      if (c.reviewerConfirmed !== true || !c.evidenceSource?.trim()) { report.rejected++; report.results.push({ status: 'rejected', reason: 'missing_confirmation_or_evidence', ...c }); continue; }

      if (!apply) {
        report.applied++; report.results.push({ status: 'would_apply', current, ...c });
        continue;
      }

      const markerPath = `bsDateCorrectionAudit.${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
      const update: any = { $set: { [setPathUpdate(c.fieldPath)]: confirmed, bsDateCorrectionVersion: 'reviewed-mapping-v1' }, $push: { bsDateCorrectionLog: { at: new Date(), fieldPath: c.fieldPath, from: c.originalStoredValue, to: confirmed, evidenceSource: c.evidenceSource, reviewerName: c.reviewerName || mapping.reviewedBy || null, reviewedAt: c.reviewedAt || mapping.reviewedAt || null, mappingPath } } };
      // use $set for log marker safely
      delete update.$set[markerPath];
      const filter: any = { _id: (doc as any)._id, [c.fieldPath]: c.originalStoredValue };
      const res = await collection.updateOne(filter, update);
      if (res.modifiedCount === 1) {
        report.applied++; report.results.push({ status: 'applied', from: c.originalStoredValue, to: confirmed, ...c });
      } else {
        report.rejected++; report.results.push({ status: 'rejected', reason: 'concurrent_change_or_no_match', ...c });
      }
    }

    report.ok = report.rejected === 0;
    const outPath = mappingPath.replace(/\.json$/i, '') + (dryRun ? '.dry-run-report.json' : '.apply-report.json');
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ ...report, results: undefined, resultCount: report.results.length, reportPath: outPath }, null, 2));
    if (report.rejected > 0) process.exitCode = 2;
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
