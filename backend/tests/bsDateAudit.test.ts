import { classifyDateValue } from '../seed/bsDateAudit';
import { validateMappingFile } from '../seed/bsDateCorrectionMapping';

describe('BS date audit classification', () => {
  it('classifies valid unambiguous BS date as valid', () => {
    const r = classifyDateValue({ collection: 'khatas', id: '1', fieldPath: 'startDate', value: '2083-08-18', doc: {} });
    expect(r.kind).toBe('valid_bs');
  });

  it('classifies ambiguous English/BS date (2026-12-07) as manual review', () => {
    const r = classifyDateValue({ collection: 'consumptiontransactions', id: '1', fieldPath: 'businessDate', value: '2026-12-07', doc: { createdAt: new Date('2026-12-07T00:00:00Z') }, hasCreatedAtContext: true });
    expect(r.kind).toBe('ambiguous_ad_or_bs');
    expect(['2083-08-21','2082-08-21','2084-08-22']).toContain(r.finding?.adInterpretationBsEquivalent);
    expect(r.finding?.bsInterpretationAdEquivalent).toBe('1970-03-20');
    expect(r.finding?.notes.join(' ')).toContain('Manual review');
  });

  it('classifies invalid BS date', () => {
    const r = classifyDateValue({ collection: 'payments', id: '1', fieldPath: 'paymentDate', value: '2083-13-40', doc: {} });
    expect(r.kind).toBe('invalid_bs');
  });

  it('marks ambiguous English-year-range values as manual review with English->BS candidate', () => {
    const r = classifyDateValue({ collection: 'bills', id: '1', fieldPath: 'periodEnd', value: '2026-12-07', doc: {} });
    expect(r.kind).toBe('ambiguous_ad_or_bs');
    expect(r.finding?.adInterpretationBsEquivalent).toBe('2083-08-21');
  });
});

describe('reviewed correction mapping validation', () => {
  const base = {
    version: 1,
    corrections: [{
      collection: 'khatas',
      documentId: '507f1f77bcf86cd799439011',
      fieldPath: 'startDate',
      originalStoredValue: '2026-10-18',
      confirmedIntendedBsDate: '2083-07-01',
      evidenceSource: 'Owner register page 1',
      reviewerConfirmed: true,
    }],
  };

  it('accepts a valid reviewed mapping', () => {
    const r = validateMappingFile(base);
    expect(r.ok).toBe(true);
  });

  it('rejects missing confirmation', () => {
    const bad = structuredClone(base); bad.corrections[0].reviewerConfirmed = false;
    const r = validateMappingFile(bad);
    expect(r.ok).toBe(false);
  });

  it('rejects duplicate mappings', () => {
    const bad = structuredClone(base); bad.corrections.push({ ...bad.corrections[0] });
    const r = validateMappingFile(bad);
    expect(r.ok).toBe(false);
  });

  it('rejects invalid BS date', () => {
    const bad = structuredClone(base); bad.corrections[0].confirmedIntendedBsDate = '2083-13-99';
    const r = validateMappingFile(bad);
    expect(r.ok).toBe(false);
  });

  it('rejects unknown collection/field path', () => {
    const bad = structuredClone(base); bad.corrections[0].fieldPath = 'nopeDate';
    const r = validateMappingFile(bad);
    expect(r.ok).toBe(false);
  });

  it('accepts nested lineItems field path index normalization', () => {
    const ok = structuredClone(base);
    ok.corrections[0].collection = 'bills';
    ok.corrections[0].fieldPath = 'lineItems.0.businessDate';
    ok.corrections[0].originalStoredValue = '2026-11-20';
    ok.corrections[0].confirmedIntendedBsDate = '2083-08-04';
    const r = validateMappingFile(ok);
    expect(r.ok).toBe(true);
  });
});
