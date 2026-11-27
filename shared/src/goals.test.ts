import { describe, expect, it } from 'vitest';
import { compareMonthTotals, computeMonthTotals } from './cashflow.js';
import { computeGoalProgress } from './goals.js';
import { rupees } from './money.js';

const nov2026 = { year: 2026, month: 11 };

describe('computeGoalProgress()', () => {
  it('flags the car goal as behind: ₹35,000/month for 12 months is short of ₹5,00,000', () => {
    const car = computeGoalProgress(
      {
        id: 'car',
        name: 'Car down payment',
        targetPaise: rupees(5_00_000),
        savedPaise: 0,
        monthlyContributionPaise: rupees(35_000),
        targetDate: { year: 2027, month: 11 },
      },
      nov2026,
    );
    expect(car.monthsRemaining).toBe(12);
    expect(car.requiredMonthlyPaise).toBe(4_166_700); // ₹41,666.67 rounded up to ₹41,667
    expect(car.status).toBe('behind');
    expect(car.projectedCompletion).toEqual({ year: 2028, month: 2 }); // ceil(500000/35000) = 15
    expect(car.completionBp).toBe(0);
  });

  it('flags the house goal as behind: ₹30,000 × 60 months = ₹18L of ₹25L', () => {
    const house = computeGoalProgress(
      {
        id: 'house',
        name: 'House',
        targetPaise: rupees(25_00_000),
        savedPaise: 0,
        monthlyContributionPaise: rupees(30_000),
        targetDate: { year: 2031, month: 11 },
      },
      nov2026,
    );
    expect(house.monthsRemaining).toBe(60);
    expect(house.requiredMonthlyPaise).toBe(4_166_700);
    expect(house.status).toBe('behind');
  });

  it('projects an undated goal from its monthly contribution', () => {
    const emergency = computeGoalProgress(
      {
        id: 'ef',
        name: 'Emergency fund',
        targetPaise: rupees(3_00_000),
        savedPaise: rupees(45_000),
        monthlyContributionPaise: rupees(15_000),
        targetDate: null,
      },
      nov2026,
    );
    expect(emergency.status).toBe('no_deadline');
    expect(emergency.remainingPaise).toBe(rupees(2_55_000));
    expect(emergency.completionBp).toBe(1500);
    expect(emergency.projectedCompletion).toEqual({ year: 2028, month: 4 }); // 17 months
  });

  it('is on track when the contribution covers the requirement', () => {
    const goal = computeGoalProgress(
      {
        id: 'g',
        name: 'g',
        targetPaise: rupees(1_20_000),
        savedPaise: 0,
        monthlyContributionPaise: rupees(10_000),
        targetDate: { year: 2027, month: 11 },
      },
      nov2026,
    );
    expect(goal.status).toBe('on_track');
  });

  it('never shows 100% before completion and caps at 100% after', () => {
    const base = { id: 'g', name: 'g', monthlyContributionPaise: 100, targetDate: null };
    expect(computeGoalProgress({ ...base, targetPaise: 10_000, savedPaise: 9_999 }, nov2026).completionBp).toBe(9999);
    const done = computeGoalProgress({ ...base, targetPaise: 10_000, savedPaise: 12_000 }, nov2026);
    expect(done.completionBp).toBe(10_000);
    expect(done.remainingPaise).toBe(0);
    expect(done.status).toBe('complete');
  });

  it('treats a past target date with money remaining as behind', () => {
    const late = computeGoalProgress(
      { id: 'g', name: 'g', targetPaise: 1000, savedPaise: 0, monthlyContributionPaise: 100, targetDate: { year: 2026, month: 1 } },
      nov2026,
    );
    expect(late.monthsRemaining).toBe(0);
    expect(late.requiredMonthlyPaise).toBe(1000);
    expect(late.status).toBe('behind');
  });

  it('rejects invalid goals', () => {
    const base = { id: 'g', name: 'g', savedPaise: 0, monthlyContributionPaise: 0, targetDate: null };
    expect(() => computeGoalProgress({ ...base, targetPaise: 0 }, nov2026)).toThrow(RangeError);
    expect(() => computeGoalProgress({ ...base, targetPaise: 10, savedPaise: -1 }, nov2026)).toThrow(RangeError);
  });
});

describe('month totals', () => {
  it('computes savings and savings rate', () => {
    const totals = computeMonthTotals(rupees(1_55_000), rupees(63_250));
    expect(totals.savingsPaise).toBe(rupees(91_750));
    expect(totals.savingsRateBp).toBe(5919);
  });

  it('allows negative savings and returns null rate with no income', () => {
    expect(computeMonthTotals(rupees(10_000), rupees(15_000)).savingsPaise).toBe(rupees(-5_000));
    expect(computeMonthTotals(0, rupees(1_000)).savingsRateBp).toBeNull();
  });

  it('rejects negative totals', () => {
    expect(() => computeMonthTotals(-1, 0)).toThrow(RangeError);
  });

  it('compares with the previous month', () => {
    const current = computeMonthTotals(rupees(1_10_000), rupees(50_000));
    const previous = computeMonthTotals(rupees(1_00_000), rupees(50_000));
    expect(compareMonthTotals(current, previous)).toEqual({
      incomeChangeBp: 1000,
      expensesChangeBp: 0,
      savingsChangeBp: 2000,
    });
    expect(compareMonthTotals(current, null).incomeChangeBp).toBeNull();
  });
});
