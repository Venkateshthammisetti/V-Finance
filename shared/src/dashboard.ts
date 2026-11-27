import { type MonthComparison, type MonthTotals, compareMonthTotals, computeMonthTotals } from './cashflow.js';
import { type GoalInput, type GoalProgress, computeGoalProgress } from './goals.js';
import { type BasisPoints, type Paise, ratioBp, sumPaise } from './money.js';
import { type AssetHolding, type Liability, type NetWorthBreakdown, computeNetWorth } from './netWorth.js';
import { type AccountType } from './seed.js';
import {
  type CalendarDate,
  type DayWindow,
  type YearMonth,
  compareYearMonth,
  formatYearMonthKey,
  nextWindowMonth,
  toISTDate,
} from './time.js';

export interface AccountBalance {
  id: string;
  name: string;
  bankName: string;
  accountType: AccountType;
  balancePaise: Paise;
}

export interface MonthRecord {
  month: YearMonth;
  incomePaise: Paise;
  expensesPaise: Paise;
  /** Month-end net worth; null when it was not recorded. The current month uses live figures. */
  netWorthPaise: Paise | null;
}

export interface SavingsPlanLine {
  key: string;
  label: string;
  plannedPaise: Paise;
}

export type UpcomingWhen =
  | { kind: 'date'; date: string }
  | { kind: 'window'; month: YearMonth; fromDay: number; toDay: number }
  | { kind: 'unscheduled' };

export interface UpcomingItem {
  id: string;
  title: string;
  detail: string;
  direction: 'in' | 'out';
  category: 'credit_card' | 'sip' | 'income';
  amountPaise: Paise;
  when: UpcomingWhen;
  /** Something the user must act on, such as a missing due date. */
  needsAttention: boolean;
}

export interface DashboardSnapshot {
  asOf: Date;
  isSample: boolean;
  accounts: AccountBalance[];
  /** Investment holdings only; bank balances are derived from `accounts` so they are never double counted. */
  investments: AssetHolding[];
  liabilities: Liability[];
  months: MonthRecord[];
  goals: GoalInput[];
  savingsPlan: SavingsPlanLine[];
  upcoming: UpcomingItem[];
}

export interface CashflowPoint {
  monthKey: string;
  month: YearMonth;
  incomePaise: Paise;
  expensesPaise: Paise;
  netPaise: Paise;
}

export interface NetWorthPoint {
  monthKey: string;
  month: YearMonth;
  netWorthPaise: Paise;
}

export interface DashboardSummary {
  asOf: string;
  today: CalendarDate;
  isSample: boolean;
  netWorth: NetWorthBreakdown;
  currentMonth: YearMonth;
  current: MonthTotals;
  previous: MonthTotals | null;
  comparison: MonthComparison;
  cashflow: CashflowPoint[];
  netWorthTrend: NetWorthPoint[];
  savingsPlan: (SavingsPlanLine & { shareBp: BasisPoints })[];
  savingsPlanTotalPaise: Paise;
  accounts: AccountBalance[];
  goals: GoalProgress[];
  upcoming: UpcomingItem[];
}

export function buildDashboardSummary(snapshot: DashboardSnapshot): DashboardSummary {
  const today = toISTDate(snapshot.asOf);
  const currentMonth: YearMonth = { year: today.year, month: today.month };

  const bankHoldings: AssetHolding[] = snapshot.accounts.map((account) => ({
    id: `account:${account.id}`,
    label: account.name,
    assetClass: 'bank',
    valuePaise: account.balancePaise,
  }));
  const investmentHoldings = snapshot.investments.map((holding) => {
    if (holding.assetClass === 'bank') {
      throw new Error('Bank balances must come from accounts, not investments');
    }
    return { ...holding, id: `investment:${holding.id}` };
  });
  const netWorth = computeNetWorth([...bankHoldings, ...investmentHoldings], snapshot.liabilities);

  const months = [...snapshot.months]
    .filter((record) => compareYearMonth(record.month, currentMonth) <= 0)
    .sort((a, b) => compareYearMonth(a.month, b.month));
  const currentRecord = months.find((r) => compareYearMonth(r.month, currentMonth) === 0);
  const previousRecord = months.findLast((r) => compareYearMonth(r.month, currentMonth) < 0);

  const current = computeMonthTotals(currentRecord?.incomePaise ?? 0, currentRecord?.expensesPaise ?? 0);
  const previous = previousRecord
    ? computeMonthTotals(previousRecord.incomePaise, previousRecord.expensesPaise)
    : null;

  const cashflow: CashflowPoint[] = months.map((record) => ({
    monthKey: formatYearMonthKey(record.month),
    month: record.month,
    incomePaise: record.incomePaise,
    expensesPaise: record.expensesPaise,
    netPaise: record.incomePaise - record.expensesPaise,
  }));

  const netWorthTrend: NetWorthPoint[] = months.flatMap((record) => {
    const isCurrent = compareYearMonth(record.month, currentMonth) === 0;
    const value = isCurrent ? netWorth.netWorthPaise : record.netWorthPaise;
    return value === null
      ? []
      : [{ monthKey: formatYearMonthKey(record.month), month: record.month, netWorthPaise: value }];
  });
  if (!currentRecord) {
    netWorthTrend.push({
      monthKey: formatYearMonthKey(currentMonth),
      month: currentMonth,
      netWorthPaise: netWorth.netWorthPaise,
    });
  }

  const savingsPlanTotalPaise = sumPaise(snapshot.savingsPlan.map((line) => line.plannedPaise));

  return {
    asOf: snapshot.asOf.toISOString(),
    today,
    isSample: snapshot.isSample,
    netWorth,
    currentMonth,
    current,
    previous,
    comparison: compareMonthTotals(current, previous),
    cashflow,
    netWorthTrend,
    savingsPlan: snapshot.savingsPlan.map((line) => ({
      ...line,
      shareBp: ratioBp(line.plannedPaise, savingsPlanTotalPaise) ?? 0,
    })),
    savingsPlanTotalPaise,
    accounts: snapshot.accounts,
    goals: snapshot.goals.map((goal) => computeGoalProgress(goal, currentMonth)),
    upcoming: sortUpcoming(snapshot.upcoming),
  };
}

function upcomingSortKey(item: UpcomingItem): string {
  if (item.when.kind === 'unscheduled') return '0000-00-00';
  if (item.when.kind === 'date') return item.when.date;
  return `${formatYearMonthKey(item.when.month)}-${String(item.when.fromDay).padStart(2, '0')}`;
}

/** Items needing attention first, then chronological. */
export function sortUpcoming(items: readonly UpcomingItem[]): UpcomingItem[] {
  return [...items].sort((a, b) => {
    if (a.needsAttention !== b.needsAttention) return a.needsAttention ? -1 : 1;
    return upcomingSortKey(a).localeCompare(upcomingSortKey(b));
  });
}

export interface ExpectedIncomeInput {
  id: string;
  name: string;
  expectedPaise: Paise;
  window: DayWindow;
  accountName: string;
}

export function expectedIncomeItem(today: CalendarDate, income: ExpectedIncomeInput): UpcomingItem {
  return {
    id: `income:${income.id}`,
    title: income.name,
    detail: `Expected into ${income.accountName}`,
    direction: 'in',
    category: 'income',
    amountPaise: income.expectedPaise,
    when: {
      kind: 'window',
      month: nextWindowMonth(today, income.window),
      fromDay: income.window.fromDay,
      toDay: income.window.toDay,
    },
    needsAttention: false,
  };
}
