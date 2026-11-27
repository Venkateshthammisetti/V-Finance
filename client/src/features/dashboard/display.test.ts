import { describe, expect, it } from 'vitest';
import { describeChange, formatWhen, trendOf } from './display';

describe('formatWhen()', () => {
  it('formats income windows, fixed dates and missing dates', () => {
    expect(formatWhen({ kind: 'window', month: { year: 2026, month: 12 }, fromDay: 1, toDay: 5 })).toBe('1–5 Dec');
    expect(formatWhen({ kind: 'date', date: '2026-12-12' })).toBe('12 Dec');
    expect(formatWhen({ kind: 'unscheduled' })).toBe('Date not set');
  });
});

describe('describeChange()', () => {
  it('describes month-over-month changes in plain words', () => {
    expect(describeChange(1240, 'Oct')).toBe('12.4% more than Oct');
    expect(describeChange(-300, 'Oct')).toBe('3% less than Oct');
    expect(describeChange(0, 'Oct')).toBe('Same as Oct');
    expect(describeChange(null, 'Oct')).toBeNull();
  });

  it('classifies trend direction', () => {
    expect(trendOf(5)).toBe('up');
    expect(trendOf(-5)).toBe('down');
    expect(trendOf(0)).toBe('flat');
    expect(trendOf(null)).toBeNull();
  });
});
