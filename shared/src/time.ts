/**
 * Calendar helpers. Timestamps are stored in UTC; anything calendar-based
 * (which month a transaction belongs to, income windows) is evaluated in IST.
 */
export const APP_TIMEZONE = 'Asia/Kolkata';

/** month is 1–12 */
export interface YearMonth {
  year: number;
  month: number;
}

export interface CalendarDate extends YearMonth {
  day: number;
}

const istPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function toISTDate(instant: Date): CalendarDate {
  const parts = istPartsFormatter.formatToParts(instant);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  return { year: pick('year'), month: pick('month'), day: pick('day') };
}

export function toISTYearMonth(instant: Date): YearMonth {
  const { year, month } = toISTDate(instant);
  return { year, month };
}

export function addMonths(ym: YearMonth, count: number): YearMonth {
  const index = ym.year * 12 + (ym.month - 1) + count;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Whole months from `from` to `to` (Nov 2026 → Nov 2027 = 12). */
export function monthsBetween(from: YearMonth, to: YearMonth): number {
  return (to.year - from.year) * 12 + (to.month - from.month);
}

export function compareYearMonth(a: YearMonth, b: YearMonth): number {
  return monthsBetween(b, a);
}

/** "2026-11" */
export function formatYearMonthKey(ym: YearMonth): string {
  return `${ym.year}-${String(ym.month).padStart(2, '0')}`;
}

export function parseYearMonthKey(key: string): YearMonth {
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  const month = Number(match?.[2]);
  if (!match || month < 1 || month > 12) throw new RangeError(`Invalid year-month key: ${key}`);
  return { year: Number(match[1]), month };
}

/** "Nov" / "November 2026" — formatted in UTC from a mid-month date so no zone can shift it. */
export function formatMonth(ym: YearMonth, style: 'short' | 'long' | 'short-year' = 'short'): string {
  const date = new Date(Date.UTC(ym.year, ym.month - 1, 15));
  const options: Intl.DateTimeFormatOptions =
    style === 'short'
      ? { month: 'short', timeZone: 'UTC' }
      : style === 'short-year'
        ? { month: 'short', year: '2-digit', timeZone: 'UTC' }
        : { month: 'long', year: 'numeric', timeZone: 'UTC' };
  return new Intl.DateTimeFormat('en-IN', options).format(date);
}

export interface DayWindow {
  fromDay: number;
  toDay: number;
}

/**
 * The next occurrence of a monthly day window (e.g. salary on the 1st–5th),
 * counting the current month while today is still inside or before the window.
 */
export function nextWindowMonth(today: CalendarDate, window: DayWindow): YearMonth {
  const current: YearMonth = { year: today.year, month: today.month };
  return today.day <= window.toDay ? current : addMonths(current, 1);
}
