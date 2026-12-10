/**
 * Shared read-only business-date audit definitions.
 *
 * Canonical business-date fields only. Technical timestamps (createdAt/updatedAt/
 * receivedAt/voidedAt/login/audit timestamps) are intentionally excluded.
 */
import { adToBs, bsToAd, toBusinessDate, validateDateStr } from '../utils/date';

export type DateFieldMapping = {
  collection: string; // actual MongoDB collection name
  model?: string;
  fields: string[]; // supports nested array path like lineItems.*.businessDate
  hasCreatedAtContext?: boolean; // context only, never source-of-truth
};

export const BUSINESS_DATE_MAPPINGS: DateFieldMapping[] = [
  { collection: 'consumptiontransactions', model: 'ConsumptionTransaction', fields: ['businessDate'], hasCreatedAtContext: true },
  { collection: 'dailyconsumptions', model: 'DailyConsumption', fields: ['businessDate'], hasCreatedAtContext: false },
  { collection: 'payments', model: 'Payment', fields: ['paymentDate'], hasCreatedAtContext: true },
  { collection: 'paymentrequests', model: 'PaymentRequest', fields: ['paymentDate'], hasCreatedAtContext: true },
  { collection: 'bills', model: 'Bill', fields: ['businessDate', 'periodStart', 'periodEnd', 'lineItems.*.businessDate'], hasCreatedAtContext: true },
  { collection: 'monthlysummaries', model: 'MonthlySummary', fields: ['periodKey', 'periodStart', 'periodEnd'], hasCreatedAtContext: false },
  { collection: 'expenses', model: 'Expense', fields: ['businessDate'], hasCreatedAtContext: true },
  { collection: 'khatas', model: 'Khata', fields: ['startDate', 'endDate'], hasCreatedAtContext: true },
  { collection: 'bosses', model: 'Boss', fields: ['startDate', 'endDate'], hasCreatedAtContext: true },
  { collection: 'staffs', model: 'Staff', fields: ['startDate', 'endDate'], hasCreatedAtContext: true },
  { collection: 'customerrequests', model: 'CustomerRequest', fields: ['startDate'], hasCreatedAtContext: true },
  { collection: 'stafforders', model: 'StaffOrder', fields: ['businessDate'], hasCreatedAtContext: true },
  { collection: 'temporaryvisitororders', model: 'TemporaryVisitorOrder', fields: ['businessDate', 'retentionDeleteAfter'], hasCreatedAtContext: true },
  { collection: 'stockmovements', model: 'StockMovement', fields: ['businessDate'], hasCreatedAtContext: true },
];

export type ValueKind =
  | 'valid_bs'
  | 'invalid_bs'
  | 'ambiguous_ad_or_bs'
  | 'suspicious_pattern'
  | 'manual_review';

export type AuditFinding = {
  collection: string;
  id: string;
  fieldPath: string;
  storedValue: unknown;
  kind: Exclude<ValueKind, 'valid_bs'>;
  bsInterpretationAdEquivalent?: string;
  adInterpretationBsEquivalent?: string;
  createdAt?: string;
  createdAtKathmanduAd?: string;
  createdAtKathmanduBs?: string;
  storedEqualsCreatedAtAdLocal?: boolean;
  notes: string[];
  context?: Record<string, unknown>;
};

export type AuditTotals = {
  collectionsInspected: number;
  collectionsMissing: number;
  recordsInspected: number;
  dateValuesInspected: number;
  validBs: number;
  invalidBs: number;
  ambiguousAdOrBs: number;
  suspiciousPattern: number;
  manualReview: number;
};

export function isDateStr(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
}
export function isMonthStr(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);
}
function isValidAdDateStr(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d, 12));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}
function createdAtContext(doc: Record<string, unknown>) {
  const createdAt = doc.createdAt instanceof Date ? doc.createdAt : null;
  if (!createdAt) return {};
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(createdAt);
  const get = (t: string) => parts.find((p) => p.type === t)?.value;
  const createdAtKathmanduAd = `${get('year')}-${get('month')}-${get('day')}`;
  let createdAtKathmanduBs: string | undefined;
  try { createdAtKathmanduBs = toBusinessDate(createdAt); } catch { /* ignore */ }
  return { createdAt: createdAt.toISOString(), createdAtKathmanduAd, createdAtKathmanduBs };
}

export function classifyDateValue(args: {
  collection: string;
  id: string;
  fieldPath: string;
  value: unknown;
  doc: Record<string, unknown>;
  hasCreatedAtContext?: boolean;
}): { kind: ValueKind; finding?: AuditFinding } {
  const { collection, id, fieldPath, value, doc, hasCreatedAtContext } = args;
  if (value === null || value === undefined || value === '') return { kind: 'valid_bs' }; // optional empty; not counted by caller

  const base = {
    collection,
    id,
    fieldPath,
    storedValue: value,
    ...(hasCreatedAtContext ? createdAtContext(doc) : {}),
  };

  // Month key (YYYY-MM)
  if (isMonthStr(value)) {
    const bsValid = validateDateStr(`${value}-01`);
    const year = Number(value.slice(0, 4));
    const adYearRange = year >= 1900 && year <= 2034;
    const adValid = isValidAdDateStr(`${value}-01`);
    if (!bsValid) {
      return {
        kind: 'invalid_bs',
        finding: { ...base, kind: 'invalid_bs', notes: ['Invalid/unsupported BS month key (expected supported BS YYYY-MM). Manual review required.'] },
      };
    }
    if (adYearRange && adValid) {
      let adInterpretationBsEquivalent: string | undefined;
      try { adInterpretationBsEquivalent = adToBs(`${value}-01`).slice(0, 7); } catch { /* ignore */ }
      return {
        kind: 'ambiguous_ad_or_bs',
        finding: {
          ...base,
          kind: 'ambiguous_ad_or_bs',
          adInterpretationBsEquivalent,
          notes: [
            `Ambiguous month key: ${value} is a valid BS month and also falls in AD year range 2000-2034.`,
            'If interpreted as AD month, BS equivalent is shown for review only (not applied).',
            'Original source not proven. Manual review required; do not auto-correct.',
          ],
        },
      };
    }
    return { kind: 'valid_bs' };
  }

  if (!isDateStr(value)) {
    return {
      kind: 'invalid_bs',
      finding: { ...base, kind: 'invalid_bs', notes: [`Invalid business-date format/type. Expected YYYY-MM-DD string, got ${typeof value}. Manual review required.`] },
    };
  }

  const bsValid = validateDateStr(value);
  const [_yy, _mm, _dd] = value.split('-').map(Number); void _yy; void _mm; void _dd;
  const adValid = isValidAdDateStr(value);
  const year = Number(value.slice(0, 4));
  const adYearRange = year >= 1900 && year <= 2034;

  if (!bsValid) {
    const notes = ['Invalid/unsupported BS date value.'];
    let adInterpretationBsEquivalent: string | undefined;
    if (adValid) {
      try {
        adInterpretationBsEquivalent = adToBs(value);
        notes.push(`Value is a valid AD calendar date; if original source was AD (unverified), BS equivalent would be ${adInterpretationBsEquivalent}.`);
      } catch (e) {
        notes.push(`Value looks like AD date but conversion failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    notes.push('Manual review required. Do not auto-correct.');
    return { kind: 'invalid_bs', finding: { ...base, kind: 'invalid_bs', adInterpretationBsEquivalent, notes } };
  }

  // BS is valid. Gather interpretations.
  const bsInterpretationAdEquivalent = bsToAd(value);
  let adInterpretationBsEquivalent: string | undefined;
  if (adValid) {
    try { adInterpretationBsEquivalent = adToBs(value); } catch { /* ignore */ }
  }

  // Suspicious pattern note (context only). Do NOT auto-correct.
  let naiveShiftNote: string | null = null;
  let naiveShiftAdSource: string | undefined;
  let naiveShiftBsCorrect: string | undefined;
  // No automatic suspicious classification for normal valid BS dates; ambiguous-range case handled below.
  const ctx = hasCreatedAtContext ? createdAtContext(doc) : {};
  const storedEqualsCreatedAtAdLocal = Boolean(ctx.createdAtKathmanduAd && ctx.createdAtKathmanduAd === value);

  if (naiveShiftNote) {
    return {
      kind: 'suspicious_pattern',
      finding: {
        ...base,
        ...ctx,
        storedEqualsCreatedAtAdLocal,
        kind: 'suspicious_pattern',
        bsInterpretationAdEquivalent,
        adInterpretationBsEquivalent: adInterpretationBsEquivalent || naiveShiftBsCorrect,
        notes: [
          naiveShiftNote,
          ...(naiveShiftAdSource && naiveShiftBsCorrect ? [`Candidate correction (unverified): AD  => BS .`] : []),
          `BS interpretation (stored as-is): ${value} BS => ${bsInterpretationAdEquivalent} AD.`,
          ...(adInterpretationBsEquivalent ? [`AD interpretation (if original was AD): ${value} AD => ${adInterpretationBsEquivalent} BS.`] : []),
          ...(storedEqualsCreatedAtAdLocal ? ['Context only: stored value equals createdAt AD local date in Kathmandu; this is an indicator, not proof of original business date.'] : []),
          'Original source date not verified. Manual review required; do not auto-correct.',
        ],
      },
    };
  }

  if (adYearRange && adValid) {
    return {
      kind: 'ambiguous_ad_or_bs',
      finding: {
        ...base,
        ...ctx,
        storedEqualsCreatedAtAdLocal,
        kind: 'ambiguous_ad_or_bs',
        bsInterpretationAdEquivalent,
        adInterpretationBsEquivalent: adInterpretationBsEquivalent || naiveShiftBsCorrect,
        notes: [
          `Ambiguous AD/BS: ${value} is a valid BS date (BS ${value} => AD ${bsInterpretationAdEquivalent}) and also a valid AD calendar date in 2000-2034 range.`,
          ...(adInterpretationBsEquivalent ? [`If original source was AD ${value} (unverified), correct BS would be ${adInterpretationBsEquivalent}.`] : []),
          ...(storedEqualsCreatedAtAdLocal ? ['Context only: stored value equals createdAt AD local date in Kathmandu; indicator only, not proof.'] : []),
          'Original source not proven. Manual review required; do not auto-correct.',
        ],
      },
    };
  }

  return { kind: 'valid_bs' };
}
