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

/**
 * Calendar-day keys ("2026-11-27") in IST. Transactions are dated by IST calendar day;
 * keys compare correctly as strings.
 */
export type DateKey = string;

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function toDateKey(date: CalendarDate): DateKey {
  return `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
}

export function istDateKey(instant: Date): DateKey {
  return toDateKey(toISTDate(instant));
}

export function parseDateKey(key: DateKey): CalendarDate {
  const match = DATE_KEY.exec(key);
  if (!match) throw new RangeError(`Invalid date: ${key}`);
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  // Round-trip through UTC to reject impossible dates such as 2026-02-30.
  const check = new Date(Date.UTC(date.year, date.month - 1, date.day));
  if (check.getUTCFullYear() !== date.year || check.getUTCMonth() + 1 !== date.month || check.getUTCDate() !== date.day) {
    throw new RangeError(`Invalid date: ${key}`);
  }
  return date;
}

export function isValidDateKey(key: string): boolean {
  try {
    parseDateKey(key);
    return true;
  } catch {
    return false;
  }
}

/** The UTC instant of IST midnight at the start of that calendar day. */
export function dateKeyToInstant(key: DateKey): Date {
  const { year, month, day } = parseDateKey(key);
  return new Date(Date.UTC(year, month - 1, day) - (5 * 60 + 30) * 60 * 1000);
}

/** "2026-11-27" → "2026-11" */
export function monthKeyOfDate(key: DateKey): string {
  return key.slice(0, 7);
}

export function daysInMonth(ym: YearMonth): number {
  return new Date(Date.UTC(ym.year, ym.month, 0)).getUTCDate();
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
