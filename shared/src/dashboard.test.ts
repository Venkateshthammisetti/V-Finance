import { describe, expect, it } from 'vitest';
import { buildDashboardSummary } from './dashboard.js';
import { buildDemoSnapshot } from './demo.js';
import { rupees } from './money.js';

// 27 Nov 2026, 15:00 IST
const asOf = new Date('2026-11-27T09:30:00Z');

describe('buildDashboardSummary() with the seed profile', () => {
  const summary = buildDashboardSummary(buildDemoSnapshot(asOf));

  it('is flagged as sample data', () => {
    expect(summary.isSample).toBe(true);
  });

  it('counts each bank balance and investment exactly once', () => {
    expect(summary.netWorth.bankBalancePaise).toBe(rupees(1_60_892));
    expect(summary.netWorth.investmentsPaise).toBe(rupees(5_12_500));
    expect(summary.netWorth.grossAssetsPaise).toBe(rupees(6_73_392));
    expect(summary.netWorth.liabilitiesPaise).toBe(rupees(25_000));
    expect(summary.netWorth.netWorthPaise).toBe(rupees(6_48_392));
  });

  it('uses the live net worth for the current month of the trend', () => {
    expect(summary.netWorthTrend.at(-1)).toMatchObject({
      monthKey: '2026-11',
      netWorthPaise: rupees(6_48_392),
    });
    // Each earlier point is lower by exactly that month's sample savings.
    const [prev, last] = [summary.netWorthTrend.at(-2)!, summary.netWorthTrend.at(-1)!];
    const lastFlow = summary.cashflow.at(-1)!;
    expect(last.netWorthPaise - prev.netWorthPaise).toBe(lastFlow.netPaise);
  });

  it('compares the current month with the previous one', () => {
    expect(summary.currentMonth).toEqual({ year: 2026, month: 11 });
    expect(summary.previous).not.toBeNull();
    expect(summary.current.savingsPaise).toBe(summary.current.incomePaise - summary.current.expensesPaise);
  });

  it('builds the savings plan from invest + save budget lines (₹1,02,000)', () => {
    expect(summary.savingsPlanTotalPaise).toBe(rupees(1_02_000));
    expect(summary.savingsPlan.map((l) => l.key)).toEqual(['mf_sip', 'gold_scheme', 'emergency', 'car', 'house']);
  });

  it('starts every goal at zero confirmed savings', () => {
    expect(summary.goals.every((g) => g.savedPaise === 0 && g.completionBp === 0)).toBe(true);
  });

  it('puts the unscheduled card bill first and projects income windows into December', () => {
    expect(summary.upcoming[0]).toMatchObject({ category: 'credit_card', needsAttention: true, amountPaise: rupees(25_000) });
    const salary = summary.upcoming.find((u) => u.id === 'income:sap_salary');
    expect(salary?.when).toEqual({ kind: 'window', month: { year: 2026, month: 12 }, fromDay: 1, toDay: 5 });
    expect(salary?.direction).toBe('in');
  });
});

describe('buildDashboardSummary() guards', () => {
  it('rejects bank balances smuggled in as investments', () => {
    const snapshot = buildDemoSnapshot(asOf);
    snapshot.investments.push({ id: 'x', label: 'x', assetClass: 'bank', valuePaise: 1 });
    expect(() => buildDashboardSummary(snapshot)).toThrow(/accounts/);
  });

  it('ignores future months and handles a missing current month', () => {
    const snapshot = buildDemoSnapshot(asOf);
    snapshot.months = [
      { month: { year: 2026, month: 10 }, incomePaise: 100, expensesPaise: 40, netWorthPaise: 500 },
      { month: { year: 2027, month: 1 }, incomePaise: 999, expensesPaise: 0, netWorthPaise: 999 },
    ];
    const summary = buildDashboardSummary(snapshot);
    expect(summary.cashflow.map((c) => c.monthKey)).toEqual(['2026-10']);
    expect(summary.current.incomePaise).toBe(0);
    expect(summary.previous?.savingsPaise).toBe(60);
    expect(summary.netWorthTrend.map((p) => p.monthKey)).toEqual(['2026-10', '2026-11']);
  });
});
