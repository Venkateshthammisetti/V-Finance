import { type BasisPoints, type Paise, assertPaise, changeBp, ratioBp } from './money.js';

/**
 * Totals for one month. Inputs must already exclude transfers between the
 * user's own accounts — a transfer is neither income nor expense.
 */
export interface MonthTotals {
  incomePaise: Paise;
  expensesPaise: Paise;
  /** income − expenses; negative when the month overspent. */
  savingsPaise: Paise;
  /** savings ÷ income; null when nothing was received. */
  savingsRateBp: BasisPoints | null;
}

export function computeMonthTotals(incomePaise: Paise, expensesPaise: Paise): MonthTotals {
  assertPaise(incomePaise, 'income');
  assertPaise(expensesPaise, 'expenses');
  if (incomePaise < 0 || expensesPaise < 0) {
    throw new RangeError('Monthly income and expenses are totals and cannot be negative');
  }
  const savingsPaise = incomePaise - expensesPaise;
  return {
    incomePaise,
    expensesPaise,
    savingsPaise,
    savingsRateBp: ratioBp(savingsPaise, incomePaise),
  };
}

export interface MonthComparison {
  incomeChangeBp: BasisPoints | null;
  expensesChangeBp: BasisPoints | null;
  savingsChangeBp: BasisPoints | null;
}

export function compareMonthTotals(current: MonthTotals, previous: MonthTotals | null): MonthComparison {
  if (!previous) return { incomeChangeBp: null, expensesChangeBp: null, savingsChangeBp: null };
  return {
    incomeChangeBp: changeBp(current.incomePaise, previous.incomePaise),
    expensesChangeBp: changeBp(current.expensesPaise, previous.expensesPaise),
    savingsChangeBp: changeBp(current.savingsPaise, previous.savingsPaise),
  };
}
