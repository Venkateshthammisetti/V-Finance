import { describe, expect, it } from 'vitest';
import { buildIncomeSummary, expectedIncomeItems } from './dashboard.js';
import { computeIncomeProgress, windowPhase } from './income.js';
import { computeMonthFlows } from './ledger.js';
import { rupees } from './money.js';
import { dateKeyToInstant, daysInMonth, istDateKey, monthKeyOfDate, parseDateKey } from './time.js';

const salaryWindow = { fromDay: 1, toDay: 5 };
const day = (d: number) => ({ year: 2026, month: 12, day: d });

describe('computeIncomeProgress()', () => {
  it('is upcoming before the window with nothing received', () => {
    expect(computeIncomeProgress(rupees(55_000), 0, { year: 2026, month: 11, day: 27 }, { fromDay: 28, toDay: 30 })).toMatchObject({
      phase: 'before',
      status: 'upcoming',
      pendingPaise: rupees(55_000),
    });
  });

  it('is collecting during the window, even when partly received', () => {
    expect(computeIncomeProgress(rupees(55_000), 0, day(2), salaryWindow).status).toBe('collecting');
    expect(computeIncomeProgress(rupees(1_00_000), rupees(40_000), day(14), { fromDay: 10, toDay: 20 })).toMatchObject({
      status: 'collecting',
      pendingPaise: rupees(60_000),
    });
  });

  it('is short after the window when less arrived, received when expectation met', () => {
    expect(computeIncomeProgress(rupees(55_000), 0, day(9), salaryWindow).status).toBe('short');
    expect(computeIncomeProgress(rupees(55_000), rupees(55_000), day(3), salaryWindow)).toMatchObject({
      status: 'received',
      pendingPaise: 0,
    });
    expect(computeIncomeProgress(rupees(55_000), rupees(56_000), day(3), salaryWindow).pendingPaise).toBe(0);
  });

  it('classifies window phases at the boundaries', () => {
    expect(windowPhase(day(9), { fromDay: 10, toDay: 20 })).toBe('before');
    expect(windowPhase(day(10), { fromDay: 10, toDay: 20 })).toBe('during');
    expect(windowPhase(day(20), { fromDay: 10, toDay: 20 })).toBe('during');
    expect(windowPhase(day(21), { fromDay: 10, toDay: 20 })).toBe('after');
  });
});

describe('buildIncomeSummary()', () => {
  const sources = [
    { id: 'sap', name: 'SAP Salary', kind: 'salary' as const, expectedMonthlyPaise: rupees(55_000), expectedBasis: 'in_hand' as const, window: salaryWindow, accountName: 'HDFC' },
    { id: 'academy', name: 'Art Academy', kind: 'business' as const, expectedMonthlyPaise: rupees(1_00_000), expectedBasis: 'net_profit' as const, window: { fromDay: 10, toDay: 20 }, accountName: 'SBI' },
  ];
  const base = { date: '2026-12-15', accountId: 'sbi', toAccountId: null, creditCardId: null };
  const flows = computeMonthFlows(
    [
      { ...base, id: '1', type: 'income', amountPaise: rupees(75_000), category: 'academy_fees', incomeSourceId: 'academy' },
      { ...base, id: '2', type: 'expense', amountPaise: rupees(15_500), category: 'teacher_payments', incomeSourceId: null },
    ],
    '2026-12',
  );

  it('measures the academy against expected profit, not fees collected', () => {
    const { income, academy } = buildIncomeSummary(sources, flows, day(21));
    const art = income.find((s) => s.id === 'academy')!;
    expect(art.actualPaise).toBe(rupees(59_500));
    expect(art.pendingPaise).toBe(rupees(40_500));
    expect(art.status).toBe('short');
    expect(academy).toMatchObject({ collectedPaise: rupees(75_000), profitPaise: rupees(59_500), expectedProfitPaise: rupees(1_00_000) });
  });

  it('never treats expected salary as received', () => {
    const { income } = buildIncomeSummary(sources, flows, day(3));
    expect(income.find((s) => s.id === 'sap')).toMatchObject({ actualPaise: 0, pendingPaise: rupees(55_000), status: 'collecting' });
  });

  it('reminds about this month’s open window, otherwise next month', () => {
    const during = expectedIncomeItems(buildIncomeSummary(sources, flows, day(3)).income, day(3));
    expect(during.find((i) => i.id === 'income:sap')?.when).toMatchObject({ month: { year: 2026, month: 12 } });
    const after = expectedIncomeItems(buildIncomeSummary(sources, flows, day(21)).income, day(21));
    expect(after.find((i) => i.id === 'income:academy')).toMatchObject({
      amountPaise: rupees(1_00_000),
      when: { month: { year: 2027, month: 1 } },
    });
  });
});

describe('date keys', () => {
  it('converts instants to IST calendar days', () => {
    expect(istDateKey(new Date('2026-11-30T20:00:00Z'))).toBe('2026-12-01');
  });

  it('maps a day key to the UTC instant of IST midnight', () => {
    expect(dateKeyToInstant('2026-12-01').toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(istDateKey(dateKeyToInstant('2026-12-01'))).toBe('2026-12-01');
  });

  it('rejects impossible dates', () => {
    for (const bad of ['2026-02-30', '2026-13-01', '2026-1-1', 'yesterday']) {
      expect(() => parseDateKey(bad), bad).toThrow(RangeError);
    }
    expect(parseDateKey('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
  });

  it('derives month keys and month lengths', () => {
    expect(monthKeyOfDate('2026-12-31')).toBe('2026-12');
    expect(daysInMonth({ year: 2027, month: 2 })).toBe(28);
    expect(daysInMonth({ year: 2028, month: 2 })).toBe(29);
  });
});
