import { describe, expect, it } from 'vitest';
import { formatINR, formatINRCompact, formatPercentBp } from './format.js';
import { rupees } from './money.js';

describe('formatINR()', () => {
  it('uses lakh/crore digit grouping', () => {
    expect(formatINR(rupees(6_48_392))).toBe('₹6,48,392');
    expect(formatINR(rupees(25_00_000))).toBe('₹25,00,000');
    expect(formatINR(rupees(1_23_45_678))).toBe('₹1,23,45,678');
  });

  it('shows paise only when present unless forced', () => {
    expect(formatINR(4_285_150)).toBe('₹42,851.50');
    expect(formatINR(rupees(100), { paise: true })).toBe('₹100.00');
  });

  it('handles negatives and an explicit plus sign', () => {
    expect(formatINR(rupees(-25_000))).toBe('-₹25,000');
    expect(formatINR(rupees(500), { signed: true })).toBe('+₹500');
  });
});

describe('formatINRCompact()', () => {
  it('abbreviates to K, L and Cr', () => {
    expect(formatINRCompact(rupees(950))).toBe('₹950');
    expect(formatINRCompact(rupees(42_851))).toBe('₹42.85K');
    expect(formatINRCompact(rupees(6_48_392))).toBe('₹6.48L');
    expect(formatINRCompact(rupees(5_00_000))).toBe('₹5L');
    expect(formatINRCompact(rupees(1_20_00_000))).toBe('₹1.2Cr');
    expect(formatINRCompact(rupees(-25_000))).toBe('−₹25K');
  });
});

describe('formatPercentBp()', () => {
  it('formats basis points as a percentage with one decimal at most', () => {
    expect(formatPercentBp(4180)).toBe('41.8%');
    expect(formatPercentBp(10_000)).toBe('100%');
    expect(formatPercentBp(3333)).toBe('33.3%');
    expect(formatPercentBp(-1250)).toBe('−12.5%');
    expect(formatPercentBp(500, { signed: true })).toBe('+5%');
  });
});
