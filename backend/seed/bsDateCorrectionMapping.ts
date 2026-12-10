/**
 * Reviewed correction mapping format (manual owner-confirmed only).
 */
import { validateDateStr } from '../utils/date';
import { BUSINESS_DATE_MAPPINGS } from './bsDateAudit';

export type ReviewedCorrection = {
  collection: string;
  documentId: string;
  fieldPath: string;
  originalStoredValue: string;
  confirmedIntendedBsDate: string; // canonical BS YYYY-MM-DD or YYYY-MM
  evidenceSource: string;
  reviewerConfirmed: boolean;
  reviewerName?: string;
  reviewedAt?: string;
  notes?: string;
};

export type CorrectionMappingFile = {
  version: 1;
  generatedFromAuditExport?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  corrections: ReviewedCorrection[];
};

export function allowedFieldPaths(): Set<string> {
  const out = new Set<string>();
  for (const m of BUSINESS_DATE_MAPPINGS) {
    for (const f of m.fields) out.add(`${m.collection}::${f}`);
  }
  return out;
}

export function normalizeFieldPath(fieldPath: string): string {
  // convert lineItems.0.businessDate -> lineItems.*.businessDate for validation
  return fieldPath.replace(/\.(\d+)\./g, '.*.');
}

export function validateMappingFile(input: unknown): { ok: true; value: CorrectionMappingFile } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') return { ok: false, errors: ['Mapping file must be a JSON object.'] };
  const obj = input as Record<string, unknown>;
  if (obj.version !== 1) errors.push('version must be 1');
  if (!Array.isArray(obj.corrections)) errors.push('corrections must be an array');
  const corrections = Array.isArray(obj.corrections) ? (obj.corrections as unknown[]) : [];
  const allowed = allowedFieldPaths();
  const seen = new Set<string>();

  corrections.forEach((raw, i) => {
    const p = `corrections[${i}]`;
    if (!raw || typeof raw !== 'object') { errors.push(`${p} must be an object`); return; }
    const c = raw as Record<string, unknown>;
    const reqStr = (k: string) => typeof c[k] === 'string' && (c[k] as string).trim().length > 0;
    for (const k of ['collection','documentId','fieldPath','originalStoredValue','confirmedIntendedBsDate','evidenceSource']) {
      if (!reqStr(k)) errors.push(`${p}.${k} is required`);
    }
    if (c.reviewerConfirmed !== true) errors.push(`${p}.reviewerConfirmed must be true (explicit owner confirmation required)`);
    const collection = String(c.collection || '');
    const fieldPath = String(c.fieldPath || '');
    const norm = `${collection}::${normalizeFieldPath(fieldPath)}`;
    if (collection && fieldPath && !allowed.has(norm)) errors.push(`${p} unknown collection/fieldPath: ${collection}.${fieldPath}`);
    const id = String(c.documentId || '');
    const key = `${collection}::${id}::${fieldPath}::${String(c.originalStoredValue ?? '')}`;
    if (seen.has(key)) errors.push(`${p} duplicate mapping entry for same collection/document/field/original value`);
    seen.add(key);
    const confirmed = String(c.confirmedIntendedBsDate || '');
    if (confirmed) {
      if (/^\d{4}-\d{2}$/.test(confirmed)) {
        if (!validateDateStr(`${confirmed}-01`)) errors.push(`${p}.confirmedIntendedBsDate invalid/unsupported BS month: ${confirmed}`);
      } else if (!validateDateStr(confirmed)) {
        errors.push(`${p}.confirmedIntendedBsDate invalid/unsupported BS date: ${confirmed}`);
      }
    }
    if (typeof c.originalStoredValue === 'string' && !/^\d{4}-\d{2}(-\d{2})?$/.test(c.originalStoredValue)) {
      errors.push(`${p}.originalStoredValue must be YYYY-MM-DD or YYYY-MM`);
    }
  });

  if (errors.length) return { ok: false, errors };
  return { ok: true, value: obj as unknown as CorrectionMappingFile };
}
