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
  it('converts the reported reference date correctly (AD <-> BS)', () => {
    expect(adToBs('2026-12-07')).toBe('2083-08-21');
    expect(bsToAd('2083-08-21')).toBe('2026-12-07');
    expect(formatBusinessDate('2083-08-21')).toBe('2083-08-21 BS (Mangsir 21) | 2026-12-07 AD');
    expect(formatDualDate('2083-08-21')).toContain('Mangsir 21');
  });

  it('converts known boundaries accurately', () => {
    expect(adToBs('2024-04-13')).toBe('2081-01-01');
    expect(adToBs('2026-04-14')).toBe('2083-01-01');
    expect(bsToAd('2081-01-01')).toBe('2024-04-13');
  });

  it('handles variable month lengths and month navigation boundaries', () => {
    expect(startOfMonthDate('2083-01')).toBe('2083-01-01');
    const end = endOfMonthDate('2083-01');
    expect(end).toMatch(/^2083-01-\d{2}$/);
    expect(addDays('2083-01-01', 1)).toBe('2083-01-02');
    expect(addDays(end, 1).startsWith('2083-02-01')).toBe(true);
  });

  it('rejects malformed, impossible, and unsupported dates', () => {
    expect(validateDateStr('2083-1-01')).toBe(false);
    expect(validateDateStr('2083-13-01')).toBe(false);
    expect(validateDateStr('1999-01-01')).toBe(false); // outside supported range
    expect(() => adToBs('2026-02-30')).toThrow();
    expect(() => bsToAd('not-a-date')).toThrow();
  });

  it('does not confuse AD-looking strings that are also valid BS strings by silently converting them', () => {
    // 2026-12-07 is a valid BS date string (Chaitra 7, 2026 BS) in this dataset.
    expect(validateDateStr('2026-12-07')).toBe(true);
    expect(formatBusinessDate('2026-12-07')).toContain('2026-12-07 BS');
  });
});
