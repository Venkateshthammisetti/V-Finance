import { type BasisPoints, type UpcomingWhen, formatMonth, formatPercentBp } from '@vfin/shared';

/** "1–5 Dec", "12 Dec 2026" or "Date not set". Display only. */
export function formatWhen(when: UpcomingWhen): string {
  switch (when.kind) {
    case 'unscheduled':
      return 'Date not set';
    case 'window':
      return `${when.fromDay}–${when.toDay} ${formatMonth(when.month)}`;
    case 'date': {
      const [year, month, day] = when.date.split('-').map(Number);
      return `${day} ${formatMonth({ year: year ?? 0, month: month ?? 1 })}`;
    }
  }
}

export type Trend = 'up' | 'down' | 'flat';

export function trendOf(changeBp: BasisPoints | null): Trend | null {
  if (changeBp === null) return null;
  if (changeBp === 0) return 'flat';
  return changeBp > 0 ? 'up' : 'down';
}

/** "12.4% more than Oct" / "3% less than Oct" / "Same as Oct". */
export function describeChange(changeBp: BasisPoints | null, previousLabel: string): string | null {
  if (changeBp === null) return null;
  if (changeBp === 0) return `Same as ${previousLabel}`;
  const amount = formatPercentBp(Math.abs(changeBp));
  return `${amount} ${changeBp > 0 ? 'more' : 'less'} than ${previousLabel}`;
}
