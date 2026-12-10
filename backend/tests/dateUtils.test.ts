import {
  adToBs,
  bsToAd,
  addDays,
  endOfMonthDate,
  formatBusinessDate,
  formatDualDate,
  startOfMonthDate,
  validateDateStr,
} from '../utils/date';

describe('Bikram Sambat business dates', () => {
  it('converts reported reference dates correctly (English <-> BS)', () => {
    expect(adToBs('2026-12-04')).toBe('2083-08-18');
    expect(bsToAd('2083-08-18')).toBe('2026-12-04');
    expect(formatBusinessDate('2083-08-18')).toBe(
      'Mangsir 18, 2083 BS (2083-08-18) | December 4, 2026 (2026-12-04)'
    );

    expect(adToBs('2026-12-07')).toBe('2083-08-21');
    expect(bsToAd('2083-08-21')).toBe('2026-12-07');
    expect(formatDualDate('2083-08-21')).toContain('Mangsir 21, 2083 BS');
    expect(formatDualDate('2083-08-21')).toContain('December 7, 2026');
    expect(formatDualDate('2083-08-21')).not.toContain(' AD');
    expect(formatDualDate('2083-08-21')).not.toMatch(/\bAD\b/);
  });

  it('converts known boundaries accurately', () => {
    expect(adToBs('2024-04-13')).toBe('2081-01-01');
    expect(adToBs('2026-04-14')).toBe('2083-01-01');
    expect(bsToAd('2081-01-01')).toBe('2024-04-13');
  });

  it('round-trips English->BS->English for representative dates', () => {
    const samples = ['2026-01-15', '2024-02-29', '2026-04-13', '2026-04-14', '2026-12-04', '2026-12-07'];
    for (const ad of samples) {
      expect(bsToAd(adToBs(ad))).toBe(ad);
    }
  });

  it('round-trips BS->English->BS for representative BS dates', () => {
    const samples = ['2080-12-30', '2081-01-01', '2082-04-01', '2083-08-18', '2083-08-21'];
    for (const bs of samples) {
      if (!validateDateStr(bs)) continue;
      expect(adToBs(bsToAd(bs))).toBe(bs);
    }
  });

  it('handles variable month lengths and month navigation boundaries', () => {
    expect(startOfMonthDate('2083-01')).toBe('2083-01-01');
    const end = endOfMonthDate('2083-01');
    expect(end).toMatch(/^2083-01-\d{2}$/);
    expect(addDays('2083-01-01', 1)).toBe('2083-01-02');
    expect(addDays(end, 1)).toBe('2083-02-01');
  });

  it('rejects malformed, impossible, and unsupported dates', () => {
    expect(validateDateStr('2083-1-01')).toBe(false);
    expect(validateDateStr('2083-13-01')).toBe(false);
    expect(validateDateStr('2083-08-32')).toBe(false);
    expect(validateDateStr('1999-01-01')).toBe(false); // outside supported range
    expect(validateDateStr('2091-01-01')).toBe(false); // outside supported range
    expect(() => adToBs('2026-02-30')).toThrow();
    expect(() => adToBs('2026-13-01')).toThrow();
    expect(() => bsToAd('not-a-date')).toThrow();
  });

  it('does not confuse English-looking strings that are also valid BS strings by silently converting them', () => {
    // 2026-12-07 is a valid BS date string (Chaitra 7, 2026 BS) in this dataset.
    expect(validateDateStr('2026-12-07')).toBe(true);
    expect(formatBusinessDate('2026-12-07')).toContain('Chaitra 7, 2026 BS');
    expect(formatBusinessDate('2026-12-07')).toContain('(2026-12-07)');
  });
});
