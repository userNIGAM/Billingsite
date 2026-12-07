import {
  addDays,
  endOfMonthDate,
  isBeforeOrEqual,
  monthKey,
  startOfMonthDate,
  todayBusinessDate,
  validateDateStr,
} from '../utils/date';

export interface BillingPeriod {
  periodStart: string;
  periodEnd: string;
}

/**
 * Computes the monthly billing period that CONTAINS `refDate` for a khata
 * that bills on `billingStartDay` (validated 1..28), clamped to the khata's
 * own startDate/endDate (§23, §78, E-3, E-4, E-13).
 *
 * Examples with billingStartDay = 15:
 *   refDate 2026-09-20 → 2026-09-15 → 2026-10-14
 *   refDate 2026-09-01 → 2026-08-15 → 2026-09-14
 */
export function periodContaining(
  billingStartDay: number,
  khataStartDate: string,
  khataEndDate: string | null,
  refDate: string = todayBusinessDate()
): BillingPeriod | null {
  if (!validateDateStr(refDate)) throw new Error('Invalid reference BS date');
  if (!validateDateStr(khataStartDate)) throw new Error('Invalid khata BS start date');
  if (khataEndDate && !validateDateStr(khataEndDate)) throw new Error('Invalid khata BS end date');

  const refMonth = monthKey(refDate);
  let periodStart = `${refMonth}-${String(billingStartDay).padStart(2, '0')}`;
  if (periodStart > refDate) {
    const previousMonth = addDays(startOfMonthDate(refMonth), -1);
    periodStart = `${monthKey(previousMonth)}-${String(billingStartDay).padStart(2, '0')}`;
  }
  const nextMonthStart = addDays(endOfMonthDate(monthKey(periodStart)), 1);
  const nextPeriodStart = `${monthKey(nextMonthStart)}-${String(billingStartDay).padStart(2, '0')}`;
  let periodEnd = addDays(nextPeriodStart, -1);

  // Clamp to the khata's own start/end dates.
  if (isBeforeOrEqual(periodStart, khataStartDate)) {
    periodStart = khataStartDate;
  }
  if (khataEndDate && isBeforeOrEqual(khataEndDate, periodEnd)) {
    periodEnd = khataEndDate;
  }

  // The khata's lifetime does not intersect this candidate period at all.
  if (khataEndDate && isBeforeOrEqual(periodStart, khataEndDate) === false) {
    return null;
  }
  // periodStart was pushed forward to khataStartDate past periodEnd — the
  // khata had not started yet. Both branches used to return the identical
  // (inverted) object, so callers got { periodStart: '2026-02-10',
  // periodEnd: '2026-01-31' } and any bill generated from it threw
  // "periodStart must be on or before periodEnd".
  if (isBeforeOrEqual(periodEnd, periodStart)) {
    return null;
  }

  return { periodStart, periodEnd };
}

/** The billing period immediately before the one containing `refDate`. */
export function previousPeriod(
  billingStartDay: number,
  khataStartDate: string,
  khataEndDate: string | null,
  refDate: string = todayBusinessDate()
): BillingPeriod | null {
  return periodContaining(billingStartDay, khataStartDate, khataEndDate, addDays(refDate, -1));
}

export interface PeriodWindowInput {
  billingStartDay: number;
  startDate: string;
  endDate: string | null;
}

/** Full 12-period sweep helper for reports (startDate → today). */
export function periodsSinceStart(input: PeriodWindowInput): BillingPeriod[] {
  const out: BillingPeriod[] = [];
  let start = startOfMonthDate(monthKey(input.startDate));
  const today = todayBusinessDate();
  let guard = 0;
  while (start <= today && guard < 36) {
    const period = periodContaining(input.billingStartDay, input.startDate, input.endDate, start);
    if (period) out.push(period);
    start = addDays(endOfMonthDate(monthKey(start)), 1);
    guard += 1;
  }
  return out;
}
