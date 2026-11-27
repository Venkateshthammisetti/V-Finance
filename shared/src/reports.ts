/**
 * Reporting: point-in-time net worth and month-by-month figures, rebuilt from the ledger
 * and valuation history. Nothing is assumed for dates before the opening figures.
 */
import { type BasisPoints, type Paise, ratioBp } from './money.js';
import { computeInvestmentPosition, type Purchase, type Valuation } from './investments.js';
import {
  type LedgerAccount,
  type LedgerCard,
  type LedgerTransaction,
  computeAcademyMonth,
  computeBalances,
  computeMonthFlows,
  personalExpensesPaise,
} from './ledger.js';
import { type AssetClass } from './netWorth.js';
import {
  type CalendarDate,
  type DateKey,
  type YearMonth,
  addMonths,
  compareYearMonth,
  daysInMonth,
  formatYearMonthKey,
  toDateKey,
} from './time.js';

export interface HoldingHistory {
  id: string;
  assetClass: Exclude<AssetClass, 'bank'>;
  openingInvestedPaise: Paise | null;
  valuations: Valuation[];
  purchases: Purchase[];
}

export interface LedgerSnapshotInput {
  accounts: LedgerAccount[];
  cards: LedgerCard[];
  transactions: LedgerTransaction[];
  holdings: HoldingHistory[];
}

export interface NetWorthAt {
  bankPaise: Paise;
  investmentsPaise: Paise;
  /** Overpaid cards: the bank owes the user this money, so it counts as an asset. */
  cardCreditPaise: Paise;
  liabilitiesPaise: Paise;
  netWorthPaise: Paise;
}

/**
 * Net worth at the end of a calendar day. Returns null for days before any account was opened,
 * because there is no record of what the user owned then.
 */
export function netWorthAt(input: LedgerSnapshotInput, date: DateKey): NetWorthAt | null {
  const accounts = input.accounts.filter((a) => a.openingDate <= date);
  if (!accounts.length) return null;
  const cards = input.cards.filter((c) => c.openingDate <= date);
  const accountIds = new Set(accounts.map((a) => a.id));
  const cardIds = new Set(cards.map((c) => c.id));
  // Only movements that touch accounts/cards existing on that date, up to that date.
  const transactions = input.transactions.filter(
    (t) =>
      t.date <= date &&
      (!t.accountId || accountIds.has(t.accountId)) &&
      (!t.toAccountId || accountIds.has(t.toAccountId)) &&
      (!t.creditCardId || cardIds.has(t.creditCardId)),
  );
  const balances = computeBalances(accounts, cards, transactions);
  const bankPaise = [...balances.accounts.values()].reduce((sum, b) => sum + b.balancePaise, 0);
  const liabilitiesPaise = [...balances.cards.values()].reduce((sum, v) => sum + Math.max(v, 0), 0);
  const cardCreditPaise = [...balances.cards.values()].reduce((sum, v) => sum + Math.max(-v, 0), 0);

  let investmentsPaise = 0;
  for (const h of input.holdings) {
    const valuations = h.valuations.filter((v) => v.date <= date);
    if (!valuations.length) continue; // not held yet
    investmentsPaise += computeInvestmentPosition(
      h.openingInvestedPaise,
      valuations,
      h.purchases.filter((p) => p.date <= date),
    ).currentValuePaise;
  }

  return {
    bankPaise,
    investmentsPaise,
    cardCreditPaise,
    liabilitiesPaise,
    netWorthPaise: bankPaise + investmentsPaise + cardCreditPaise - liabilitiesPaise,
  };
}

export interface MonthReport {
  monthKey: string;
  month: YearMonth;
  /** The month is still running; its figures are "so far". */
  isPartial: boolean;
  incomePaise: Paise;
  expensesPaise: Paise;
  personalExpensesPaise: Paise;
  savingsPaise: Paise;
  savingsRateBp: BasisPoints | null;
  transfersPaise: Paise;
  cardPaymentsPaise: Paise;
  investedPaise: Paise;
  expensesByCategory: Partial<Record<string, Paise>>;
  incomeBySource: Partial<Record<string, Paise>>;
  academy: { collectedPaise: Paise; costsPaise: Paise; profitPaise: Paise };
  /** Month-end (or today, for the current month); null before the opening figures. */
  netWorth: NetWorthAt | null;
}

export function buildMonthlyReport(
  input: LedgerSnapshotInput & { academySourceId: string | null },
  from: YearMonth,
  to: YearMonth,
  today: CalendarDate,
): MonthReport[] {
  if (compareYearMonth(from, to) > 0) throw new RangeError('The start month must be before the end month');
  if (compareYearMonth(to, from) > 120) {
    throw new RangeError('Reports cover at most 10 years');
  }
  const thisMonth: YearMonth = { year: today.year, month: today.month };
  const out: MonthReport[] = [];
  for (let m = from; compareYearMonth(m, to) <= 0; m = addMonths(m, 1)) {
    const monthKey = formatYearMonthKey(m);
    const cmp = compareYearMonth(m, thisMonth);
    const flows = computeMonthFlows(input.transactions, monthKey);
    const academy = computeAcademyMonth(flows, input.academySourceId);
    const savingsPaise = flows.incomePaise - flows.expensesPaise;
    const endDay = cmp === 0 ? today.day : daysInMonth(m);
    out.push({
      monthKey,
      month: m,
      isPartial: cmp >= 0,
      incomePaise: flows.incomePaise,
      expensesPaise: flows.expensesPaise,
      personalExpensesPaise: personalExpensesPaise(flows),
      savingsPaise,
      savingsRateBp: ratioBp(savingsPaise, flows.incomePaise),
      transfersPaise: flows.transfersPaise,
      cardPaymentsPaise: flows.cardPaymentsPaise,
      investedPaise: flows.investedPaise,
      expensesByCategory: flows.expensesByCategory,
      incomeBySource: flows.incomeBySource,
      academy: {
        collectedPaise: academy.collectedPaise,
        costsPaise: academy.operatingExpensesPaise + academy.teacherPaymentsPaise,
        profitPaise: academy.profitPaise,
      },
      netWorth: cmp > 0 ? null : netWorthAt(input, toDateKey({ ...m, day: endDay })),
    });
  }
  return out;
}

export interface ReportTotals {
  incomePaise: Paise;
  expensesPaise: Paise;
  savingsPaise: Paise;
  savingsRateBp: BasisPoints | null;
  academyProfitPaise: Paise;
  investedPaise: Paise;
  expensesByCategory: Partial<Record<string, Paise>>;
}

export function totalReport(months: readonly MonthReport[]): ReportTotals {
  const expensesByCategory: Partial<Record<string, Paise>> = {};
  let income = 0;
  let expenses = 0;
  let academy = 0;
  let invested = 0;
  for (const m of months) {
    income += m.incomePaise;
    expenses += m.expensesPaise;
    academy += m.academy.profitPaise;
    invested += m.investedPaise;
    for (const [k, v] of Object.entries(m.expensesByCategory)) expensesByCategory[k] = (expensesByCategory[k] ?? 0) + (v ?? 0);
  }
  return {
    incomePaise: income,
    expensesPaise: expenses,
    savingsPaise: income - expenses,
    savingsRateBp: ratioBp(income - expenses, income),
    academyProfitPaise: academy,
    investedPaise: invested,
    expensesByCategory,
  };
}
