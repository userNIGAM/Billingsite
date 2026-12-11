import NepaliDate from 'nepali-date-converter';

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

function parseBs(value: string): NepaliDate | null {
  if (!BS_DATE_RE.test(value)) return null;
  try {
    const parsed = new NepaliDate(value);
    if (parsed.format('YYYY-MM-DD') !== value) return null;
    const y = parsed.getYear();
    if (y < SUPPORTED_BS_YEAR_MIN || y > SUPPORTED_BS_YEAR_MAX) return null;
    return parsed;
  } catch {
    return null;
  }
}

function todayParts(): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return new Date(Date.UTC(get('year'), get('month') - 1, get('day'), 12));
}

function kathmanduDateParts(value: Date): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return new Date(Date.UTC(get('year'), get('month') - 1, get('day'), 12));
}

export function adToBs(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid English date: ${value}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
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
  if (bs.getYear() < SUPPORTED_BS_YEAR_MIN || bs.getYear() > SUPPORTED_BS_YEAR_MAX) {
    throw new Error(`BS date outside supported range: ${out}`);
  }
  return out;
}

export function bsToAd(value: string): string {
  const bs = parseBs(value);
  if (!bs) throw new Error(`Invalid BS date: ${value}`);
  const ad = bs.getAD();
  return formatAdIso(ad.year, ad.month + 1, ad.date);
}

export function todayBusinessDate(): string {
  return NepaliDate.fromAD(todayParts()).format('YYYY-MM-DD');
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

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  if (value instanceof Date) {
    return formatDualDate(NepaliDate.fromAD(kathmanduDateParts(value)).format('YYYY-MM-DD'));
  }
  if (value.includes('T')) {
    const technical = new Date(value);
    if (!Number.isNaN(technical.getTime())) {
      return formatDualDate(NepaliDate.fromAD(kathmanduDateParts(technical)).format('YYYY-MM-DD'));
    }
  }
  return formatDualDate(value);
}

export function addDays(date: string, days: number): string {
  const bs = parseBs(date);
  if (!bs) throw new Error(`Invalid BS date: ${date}`);
  bs.setDate(bs.getDate() + days);
  return bs.format('YYYY-MM-DD');
}

export function addMonths(date: string, months: number): string {
  const bs = parseBs(date);
  if (!bs) throw new Error(`Invalid BS date: ${date}`);
  bs.setMonth(bs.getMonth() + months);
  return bs.format('YYYY-MM-DD');
}

export function startOfMonth(date: string = todayBusinessDate()): string {
  const bs = parseBs(date);
  if (!bs) throw new Error(`Invalid BS date: ${date}`);
  return `${bs.getYear()}-${pad2(bs.getMonth() + 1)}-01`;
}

export function endOfMonth(date: string = todayBusinessDate()): string {
  const bs = parseBs(date);
  if (!bs) throw new Error(`Invalid BS date: ${date}`);
  const next = new NepaliDate(bs.getYear(), bs.getMonth() + 1, 1);
  next.setDate(0);
  return next.format('YYYY-MM-DD');
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const bs = NepaliDate.fromAD(kathmanduDateParts(date));
  const bsStr = formatDualDate(bs.format('YYYY-MM-DD'));
  const time = date.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Kathmandu',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${bsStr} ${time}`;
}
