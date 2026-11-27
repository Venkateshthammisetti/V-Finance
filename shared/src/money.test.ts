import { describe, expect, it } from 'vitest';
import { assertPaise, changeBp, parseRupees, ratioBp, rupees, sumPaise, toRupeeNumber } from './money.js';

describe('rupees()', () => {
  it('converts whole and 2-decimal rupee values to integer paise', () => {
    expect(rupees(55_000)).toBe(5_500_000);
    expect(rupees(42_851)).toBe(4_285_100);
    expect(rupees(0.1)).toBe(10);
    expect(rupees(19.99)).toBe(1999);
    expect(rupees(-250.5)).toBe(-25050);
  });

  it('rejects sub-paise and non-finite input instead of rounding', () => {
    expect(() => rupees(1.005)).toThrow(RangeError);
    expect(() => rupees(Number.NaN)).toThrow(RangeError);
    expect(() => rupees(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe('parseRupees()', () => {
  it('parses Indian-grouped and symbol-prefixed text', () => {
    expect(parseRupees('1,00,000')).toBe(10_000_000);
    expect(parseRupees('₹ 42,851.50')).toBe(4_285_150);
    expect(parseRupees('250.5')).toBe(25_050);
    expect(parseRupees('-12')).toBe(-1200);
  });

  it('rejects ambiguous or malformed text', () => {
    for (const bad of ['', 'abc', '1.005', '1.2.3', '₹', '10e3']) {
      expect(() => parseRupees(bad), bad).toThrow(RangeError);
    }
  });
});

describe('sumPaise()', () => {
  it('adds integer paise exactly where floats would drift', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumPaise([10, 20])).toBe(30);
    expect(sumPaise([])).toBe(0);
  });

  it('rejects fractional paise', () => {
    expect(() => sumPaise([10, 0.5])).toThrow(RangeError);
    expect(() => assertPaise(1.5)).toThrow(RangeError);
  });

  it('reproduces the seed profile totals', () => {
    expect(sumPaise([rupees(42_851), rupees(1_18_041)])).toBe(rupees(1_60_892));
    const budget = [30_000, 7_000, 15_000, 15_000, 35_000, 30_000, 20_000, 3_000].map(rupees);
    expect(sumPaise(budget)).toBe(rupees(1_55_000));
  });
});

describe('ratios', () => {
  it('ratioBp returns basis points, rounded, null for zero whole', () => {
    expect(ratioBp(1, 3)).toBe(3333);
    expect(ratioBp(2, 3)).toBe(6667);
    expect(ratioBp(5, 0)).toBeNull();
  });

  it('changeBp measures change against the absolute previous value', () => {
    expect(changeBp(110, 100)).toBe(1000);
    expect(changeBp(90, 100)).toBe(-1000);
    expect(changeBp(-50, -100)).toBe(5000);
    expect(changeBp(10, 0)).toBeNull();
  });

  it('toRupeeNumber is display-only conversion', () => {
    expect(toRupeeNumber(4_285_150)).toBe(42_851.5);
  });
});
