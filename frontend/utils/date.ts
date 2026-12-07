import NepaliDate from 'nepali-date-converter';

const BS_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseBs(value: string): NepaliDate | null {
  if (!BS_DATE_RE.test(value)) return null;
  try {
    const parsed = new NepaliDate(value);
    return parsed.format('YYYY-MM-DD') === value ? parsed : null;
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

export function todayBusinessDate(): string {
  return NepaliDate.fromAD(todayParts()).format('YYYY-MM-DD');
}

export function formatBusinessDate(value: string): string {
  const bs = parseBs(value);
  return bs ? `${bs.format('YYYY-MM-DD')} (${bs.format('MMMM')} ${bs.getDate()}, ${bs.getYear()})` : value;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  if (value instanceof Date) {
    return formatBusinessDate(NepaliDate.fromAD(kathmanduDateParts(value)).format('YYYY-MM-DD'));
  }
  if (value.includes('T')) {
    const technical = new Date(value);
    if (!Number.isNaN(technical.getTime())) {
      return formatBusinessDate(
        NepaliDate.fromAD(kathmanduDateParts(technical)).format('YYYY-MM-DD'),
      );
    }
  }
  return formatBusinessDate(value);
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
  return `${bs.getYear()}-${String(bs.getMonth() + 1).padStart(2, '0')}-01`;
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
  return `${bs.format('YYYY-MM-DD')} ${date.toLocaleTimeString('en-NP', {
    timeZone: 'Asia/Kathmandu',
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}
