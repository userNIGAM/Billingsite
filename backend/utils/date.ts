import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import NepaliDate from 'nepali-date-converter';
import { env } from '../config/env';

dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * Business dates are canonical Bikram Sambat calendar strings (YYYY-MM-DD).
 * Technical timestamps remain UTC Date values; only their Kathmandu calendar
 * day is converted for business grouping/display.
 *
 * Conversion uses nepali-date-converter's BS calendar dataset (BS 2000-2090).
 * Never replace this with a fixed AD<->BS offset.
 */
const TZ = env.timezone || 'Asia/Kathmandu';
const BS_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BS_MONTHS_EN = [
  'Baisakh', 'Jestha', 'Ashadh', 'Shrawan', 'Bhadra', 'Ashwin',
  'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra',
] as const;
const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

export const SUPPORTED_BS_YEAR_MIN = 2000;
export const SUPPORTED_BS_YEAR_MAX = 2090;

export function businessNow(): dayjs.Dayjs {
  return dayjs().tz(TZ);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatAdIso(year: number, month1: number, day: number): string {
  return `${year}-${pad2(month1)}-${pad2(day)}`;
}

function formatEnglishLong(year: number, month1: number, day: number): string {
  const m = EN_MONTHS[month1 - 1];
  return m ? `${m} ${day}, ${year}` : formatAdIso(year, month1, day);
}

function bsFromKathmanduParts(date: dayjs.Dayjs): NepaliDate {
  return NepaliDate.fromAD(new Date(Date.UTC(date.year(), date.month(), date.date(), 12)));
}

function parseBs(value: string): NepaliDate | null {
  if (!BS_DATE_RE.test(value)) return null;
  try {
    const parsed = new NepaliDate(value);
    if (parsed.format('YYYY-MM-DD') !== value) return null;
    const year = parsed.getYear();
    if (year < SUPPORTED_BS_YEAR_MIN || year > SUPPORTED_BS_YEAR_MAX) return null;
    return parsed;
  } catch {
    return null;
  }
}

function assertSupportedBs(value: string, bs: NepaliDate): void {
  const year = bs.getYear();
  if (year < SUPPORTED_BS_YEAR_MIN || year > SUPPORTED_BS_YEAR_MAX) {
    throw new Error(`BS date outside supported range (${SUPPORTED_BS_YEAR_MIN}-${SUPPORTED_BS_YEAR_MAX}): ${value}`);
  }
}

export function validateDateStr(value: string): boolean {
  return parseBs(value) !== null;
}

/** Gregorian/English date-only string -> canonical BS date-only string. */
export function adToBs(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid English date: ${value}`);
  const [, ys, ms, ds] = match;
  const year = Number(ys);
  const month = Number(ms);
  const day = Number(ds);
  const candidate = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    throw new Error(`Invalid English date: ${value}`);
  }
  const bs = NepaliDate.fromAD(candidate);
  const out = bs.format('YYYY-MM-DD');
  assertSupportedBs(out, bs);
  return out;
}

/** Canonical BS date-only string -> Gregorian/English date-only string (derived). */
export function bsToAd(value: string): string {
  const bs = parseBs(value);
  if (!bs) throw new Error(`Invalid BS date: ${value}`);
  const ad = bs.getAD();
  return formatAdIso(ad.year, ad.month + 1, ad.date);
}

// Backward-compatible names used across the codebase.
export function adDateToBusinessDate(value: string): string {
  return adToBs(value);
}
export function businessDateToAd(value: string): string {
  return bsToAd(value);
}

/** Today's BS business date in Asia/Kathmandu. */
export function todayBusinessDate(): string {
  return bsFromKathmanduParts(businessNow()).format('YYYY-MM-DD');
}

/** Convert a technical instant to the BS date on the Kathmandu wall clock. */
export function toBusinessDate(date: string | Date): string {
  const local = dayjs(date).tz(TZ);
  return bsFromKathmanduParts(local).format('YYYY-MM-DD');
}

export function formatADDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return value;
  return formatEnglishLong(Number(m[1]), Number(m[2]), Number(m[3]));
}

export function formatBSDate(value: string): string {
  const bs = parseBs(value);
  if (!bs) return value;
  const monthName = BS_MONTHS_EN[bs.getMonth()] || bs.format('MMMM');
  return `${monthName} ${bs.getDate()}, ${bs.getYear()} BS`;
}

/** Dual display: canonical BS first, English/Gregorian second (same calendar day). */
export function formatDualDate(bsValue: string): string {
  const bs = parseBs(bsValue);
  if (!bs) return bsValue;
  const ad = bs.getAD();
  const bsMonth = BS_MONTHS_EN[bs.getMonth()] || bs.format('MMMM');
  const adText = formatEnglishLong(ad.year, ad.month + 1, ad.date);
  return `${bsMonth} ${bs.getDate()}, ${bs.getYear()} BS (${bs.format('YYYY-MM-DD')}) | ${adText} (${formatAdIso(ad.year, ad.month + 1, ad.date)})`;
}

export function formatBusinessDate(value: string): string {
  return formatDualDate(value);
}

export function monthKey(value?: string | Date): string {
  const date = value === undefined
    ? todayBusinessDate()
    : value instanceof Date
      ? toBusinessDate(value)
      : value;
  const bs = parseBs(date);
  if (!bs) throw new Error(`Invalid BS date: ${date}`);
  return bs.format('YYYY-MM');
}

export function startOfMonthDate(key: string): string {
  const [year, month] = key.split('-').map(Number);
  const result = new NepaliDate(year, month - 1, 1);
  return result.format('YYYY-MM-DD');
}

export function endOfMonthDate(key: string): string {
  const [year, month] = key.split('-').map(Number);
  const next = new NepaliDate(year, month, 1);
  next.setDate(0);
  return next.format('YYYY-MM-DD');
}

export function addDays(value: string, days: number): string {
  const bs = parseBs(value);
  if (!bs) throw new Error(`Invalid BS date: ${value}`);
  bs.setDate(bs.getDate() + days);
  return bs.format('YYYY-MM-DD');
}

export function dateSeries(start: string, end: string): string[] {
  if (!validateDateStr(start) || !validateDateStr(end) || start > end) return [];
  const out: string[] = [];
  let cursor = start;
  for (let guard = 0; cursor <= end && guard < 10000; guard += 1) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return out;
}

export function isBeforeOrEqual(a: string, b: string): boolean {
  return a <= b;
}

export function isAfterOrEqual(a: string, b: string): boolean {
  return a >= b;
}
