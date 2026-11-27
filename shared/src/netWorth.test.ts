import { describe, expect, it } from 'vitest';
import { goldValuePaise, gramsToMg } from './gold.js';
import { rupees } from './money.js';
import { type AssetHolding, computeNetWorth } from './netWorth.js';

const seedAssets: AssetHolding[] = [
  { id: 'hdfc', label: 'HDFC', assetClass: 'bank', valuePaise: rupees(42_851) },
  { id: 'sbi', label: 'SBI', assetClass: 'bank', valuePaise: rupees(1_18_041) },
  { id: 'mf', label: 'Mutual funds', assetClass: 'mutual_fund', valuePaise: rupees(1_06_000) },
  { id: 'gold', label: 'Gold', assetClass: 'gold', valuePaise: rupees(3_79_500) },
  { id: 'stocks', label: 'Stocks', assetClass: 'stock', valuePaise: rupees(27_000) },
];
const card = { id: 'card', label: 'Credit card', kind: 'credit_card' as const, outstandingPaise: rupees(25_000) };

describe('computeNetWorth()', () => {
  it('matches the seed profile: ₹6,73,392 gross, ₹6,48,392 net after the card', () => {
    const result = computeNetWorth(seedAssets, [card]);
    expect(result.grossAssetsPaise).toBe(rupees(6_73_392));
    expect(result.liabilitiesPaise).toBe(rupees(25_000));
    expect(result.netWorthPaise).toBe(rupees(6_48_392));
    expect(result.bankBalancePaise).toBe(rupees(1_60_892));
    expect(result.investmentsPaise).toBe(rupees(5_12_500));
  });

  it('groups by asset class in a fixed order with shares of gross assets', () => {
    const { byClass } = computeNetWorth(seedAssets, [card]);
    expect(byClass.map((c) => c.assetClass)).toEqual(['bank', 'mutual_fund', 'gold', 'stock']);
    expect(byClass.find((c) => c.assetClass === 'gold')?.shareBp).toBe(5636);
    // Shares are rounded independently; they stay within 1bp per class of 100%.
    const total = byClass.reduce((sum, c) => sum + c.shareBp, 0);
    expect(Math.abs(total - 10_000)).toBeLessThanOrEqual(byClass.length);
  });

  it('refuses to double-count a holding', () => {
    expect(() => computeNetWorth([...seedAssets, seedAssets[0]!], [])).toThrow(/counted twice/);
    expect(() => computeNetWorth(seedAssets, [card, card])).toThrow(/counted twice/);
  });

  it('rejects negative liabilities and fractional paise', () => {
    expect(() => computeNetWorth(seedAssets, [{ ...card, outstandingPaise: -1 }])).toThrow(RangeError);
    expect(() =>
      computeNetWorth([{ id: 'x', label: 'x', assetClass: 'bank', valuePaise: 0.5 }], []),
    ).toThrow(RangeError);
  });

  it('can go negative when liabilities exceed assets', () => {
    const result = computeNetWorth(
      [{ id: 'a', label: 'a', assetClass: 'bank', valuePaise: rupees(10_000) }],
      [{ ...card, outstandingPaise: rupees(25_000) }],
    );
    expect(result.netWorthPaise).toBe(rupees(-15_000));
  });

  it('handles an empty portfolio', () => {
    const result = computeNetWorth([], []);
    expect(result).toMatchObject({ grossAssetsPaise: 0, netWorthPaise: 0, byClass: [] });
  });
});

describe('gold valuation', () => {
  it('values 33 g of 22K at ₹11,500/g as ₹3,79,500', () => {
    expect(goldValuePaise(gramsToMg(33), rupees(11_500))).toBe(rupees(3_79_500));
  });

  it('supports milligram precision and rounds to the nearest paise', () => {
    expect(goldValuePaise(gramsToMg(0.333), rupees(11_500))).toBe(rupees(3_829.5));
    expect(goldValuePaise(1, 333)).toBe(0); // 0.333 paise rounds to 0
  });

  it('rejects invalid weights and prices', () => {
    expect(() => goldValuePaise(-1, 100)).toThrow(RangeError);
    expect(() => goldValuePaise(1.5, 100)).toThrow(RangeError);
    expect(() => goldValuePaise(1000, -1)).toThrow(RangeError);
    expect(() => gramsToMg(1.0005)).toThrow(RangeError);
  });
});
