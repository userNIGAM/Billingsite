import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import NepaliDate from 'nepali-date-converter';
import { env } from '../config/env';

dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * Business dates are Bikram Sambat calendar values. Technical timestamps stay
 * native UTC Date values; only their Kathmandu calendar day is converted here.
 *
 * The converter package contains the verified variable-length BS calendar
 * dataset (currently BS 2000–2090). Never replace this with an AD offset.
 */
const TZ = env.timezone || 'Asia/Kathmandu';
const BS_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function businessNow(): dayjs.Dayjs {
  return dayjs().tz(TZ);
}

function bsFromKathmanduParts(date: dayjs.Dayjs): NepaliDate {
  return NepaliDate.fromAD(new Date(Date.UTC(date.year(), date.month(), date.date(), 12)));
}

function parseBs(value: string): NepaliDate | null {
  if (!BS_DATE_RE.test(value)) return null;
  try {
    const parsed = new NepaliDate(value);
    return parsed.format('YYYY-MM-DD') === value ? parsed : null;
  } catch {
    return null;
  }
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

/** Convert an AD date-only value to BS without UTC midnight shifting it. */
export function adDateToBusinessDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid AD date: ${value}`);
  const [, year, month, date] = match;
  const candidate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(date), 12));
  if (
    candidate.getUTCFullYear() !== Number(year) ||
    candidate.getUTCMonth() !== Number(month) - 1 ||
    candidate.getUTCDate() !== Number(date)
  ) {
    throw new Error(`Invalid AD date: ${value}`);
  }
  return NepaliDate.fromAD(candidate)
    .format('YYYY-MM-DD');
}

/** Convert a canonical BS date to its AD date-only counterpart. */
export function businessDateToAd(value: string): string {
  const bs = parseBs(value);
  if (!bs) throw new Error(`Invalid BS date: ${value}`);
  const ad = bs.getAD();
  return `${ad.year}-${String(ad.month + 1).padStart(2, '0')}-${String(ad.date).padStart(2, '0')}`;
}

export function validateDateStr(value: string): boolean {
  return parseBs(value) !== null;
}

export function formatBusinessDate(value: string): string {
  const bs = parseBs(value);
  if (!bs) return value;
  return `${bs.format('YYYY-MM-DD')} (${bs.format('MMMM')} ${bs.getDate()}, ${bs.getYear()})`;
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
