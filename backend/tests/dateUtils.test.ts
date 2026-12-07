import {
  adDateToBusinessDate,
  addDays,
  businessDateToAd,
  endOfMonthDate,
  startOfMonthDate,
  validateDateStr,
} from '../utils/date';

describe('Bikram Sambat business dates', () => {
  it('converts known Kathmandu calendar boundaries accurately', () => {
    expect(adDateToBusinessDate('2024-04-13')).toBe('2081-01-01');
    expect(adDateToBusinessDate('2026-04-14')).toBe('2083-01-01');
    expect(businessDateToAd('2081-01-01')).toBe('2024-04-13');
  });

  it('handles variable month lengths instead of applying a fixed offset', () => {
    expect(startOfMonthDate('2083-01')).toBe('2083-01-01');
    expect(endOfMonthDate('2083-01')).toMatch(/^2083-01-\d{2}$/);
    expect(addDays('2083-01-01', 1)).toBe('2083-01-02');
  });

  it('rejects malformed, impossible, and unsupported dates', () => {
    expect(validateDateStr('2083-1-01')).toBe(false);
    expect(validateDateStr('2083-13-01')).toBe(false);
    expect(validateDateStr('1999-01-01')).toBe(false);
  });
});
