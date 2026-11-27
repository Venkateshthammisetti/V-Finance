import { describe, expect, it } from 'vitest';
import {
  addMonths,
  formatMonth,
  formatYearMonthKey,
  monthsBetween,
  nextWindowMonth,
  parseYearMonthKey,
  toISTDate,
} from './time.js';

describe('IST calendar conversion', () => {
  it('moves late-evening UTC instants into the next IST day', () => {
    // 2026-11-30 20:00 UTC = 2026-12-01 01:30 IST
    expect(toISTDate(new Date('2026-11-30T20:00:00Z'))).toEqual({ year: 2026, month: 12, day: 1 });
  });

  it('keeps early UTC instants on the same IST day', () => {
    expect(toISTDate(new Date('2026-11-27T05:00:00Z'))).toEqual({ year: 2026, month: 11, day: 27 });
  });
});

describe('month arithmetic', () => {
  it('adds months across year boundaries', () => {
    expect(addMonths({ year: 2026, month: 11 }, 2)).toEqual({ year: 2027, month: 1 });
    expect(addMonths({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(addMonths({ year: 2026, month: 11 }, 60)).toEqual({ year: 2031, month: 11 });
  });

  it('counts whole months between two months', () => {
    expect(monthsBetween({ year: 2026, month: 11 }, { year: 2027, month: 11 })).toBe(12);
    expect(monthsBetween({ year: 2026, month: 11 }, { year: 2031, month: 11 })).toBe(60);
    expect(monthsBetween({ year: 2026, month: 11 }, { year: 2026, month: 10 })).toBe(-1);
  });

  it('round-trips year-month keys', () => {
    expect(formatYearMonthKey({ year: 2026, month: 3 })).toBe('2026-03');
    expect(parseYearMonthKey('2026-03')).toEqual({ year: 2026, month: 3 });
    expect(() => parseYearMonthKey('2026-13')).toThrow(RangeError);
  });

  it('formats month labels', () => {
    expect(formatMonth({ year: 2026, month: 11 })).toBe('Nov');
    expect(formatMonth({ year: 2027, month: 11 }, 'long')).toBe('November 2027');
  });
});

describe('nextWindowMonth()', () => {
  const salary = { fromDay: 1, toDay: 5 };
  const academy = { fromDay: 10, toDay: 20 };

  it('stays in the current month until the window closes', () => {
    expect(nextWindowMonth({ year: 2026, month: 11, day: 3 }, salary)).toEqual({ year: 2026, month: 11 });
    expect(nextWindowMonth({ year: 2026, month: 11, day: 20 }, academy)).toEqual({ year: 2026, month: 11 });
  });

  it('rolls to next month after the window', () => {
    expect(nextWindowMonth({ year: 2026, month: 11, day: 27 }, salary)).toEqual({ year: 2026, month: 12 });
    expect(nextWindowMonth({ year: 2026, month: 12, day: 21 }, academy)).toEqual({ year: 2027, month: 1 });
  });
});
