import { type MonthComparison, type MonthTotals, compareMonthTotals, computeMonthTotals } from './cashflow.js';
import { type GoalInput, type GoalProgress, computeGoalProgress } from './goals.js';
import { type IncomeProgress, computeIncomeProgress } from './income.js';
import { type AcademyMonth, type MonthFlows, computeAcademyMonth } from './ledger.js';
import { type BasisPoints, type Paise, ratioBp, sumPaise } from './money.js';
import { type AssetHolding, type Liability, type NetWorthBreakdown, computeNetWorth } from './netWorth.js';
import { type AccountType, type IncomeKind } from './seed.js';
import {
  type CalendarDate,
  type DayWindow,
  type YearMonth,
  addMonths,
  compareYearMonth,
  formatYearMonthKey,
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
  category: 'credit_card' | 'sip' | 'income' | 'recurring';
  amountPaise: Paise;
  when: UpcomingWhen;
  /** Something the user must act on, such as a missing due date. */
  needsAttention: boolean;
}

export interface IncomeSourceRef {
  id: string;
  name: string;
  kind: IncomeKind;
  expectedMonthlyPaise: Paise;
  expectedBasis: 'in_hand' | 'net_profit';
  window: DayWindow;
  accountName: string;
}

export interface IncomeSourceSummary extends IncomeProgress {
  id: string;
  name: string;
  kind: IncomeKind;
  expectedBasis: 'in_hand' | 'net_profit';
  window: DayWindow;
  accountName: string;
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
  /** Bills and SIPs. Expected income items are generated from `income`. */
  upcoming: UpcomingItem[];
  income: { sources: IncomeSourceRef[]; currentFlows: MonthFlows } | null;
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
  income: IncomeSourceSummary[];
  /** Present when there is a business income source. */
  academy: (AcademyMonth & { expectedProfitPaise: Paise }) | null;
}

export function buildIncomeSummary(
  sources: readonly IncomeSourceRef[],
  flows: MonthFlows,
  today: CalendarDate,
): { income: IncomeSourceSummary[]; academy: DashboardSummary['academy'] } {
  const business = sources.find((s) => s.kind === 'business') ?? null;
  const academyMonth = computeAcademyMonth(flows, business?.id ?? null);

  const income = sources.map((source): IncomeSourceSummary => {
    // Salary is measured by what was credited; the academy by actual profit, because its expectation is net profit.
    const actual = source.kind === 'business' ? academyMonth.profitPaise : (flows.incomeBySource[source.id] ?? 0);
    return {
      id: source.id,
      name: source.name,
      kind: source.kind,
      expectedBasis: source.expectedBasis,
      window: source.window,
      accountName: source.accountName,
      ...computeIncomeProgress(source.expectedMonthlyPaise, actual, today, source.window),
    };
  });

  return {
    income,
    academy: business ? { ...academyMonth, expectedProfitPaise: business.expectedMonthlyPaise } : null,
  };
}

/** Expected-income reminders: this month's window while it is still open and unmet, otherwise next month's. */
export function expectedIncomeItems(income: readonly IncomeSourceSummary[], today: CalendarDate): UpcomingItem[] {
  const thisMonth: YearMonth = { year: today.year, month: today.month };
  return income.map((source) => {
    const useThisMonth = source.status !== 'received' && source.phase !== 'after';
    const amount = useThisMonth ? source.pendingPaise : source.expectedPaise;
    return {
      id: `income:${source.id}`,
      title: source.name,
      detail:
        source.expectedBasis === 'net_profit'
          ? `Expected profit, fees into ${source.accountName}`
          : `Expected into ${source.accountName}`,
      direction: 'in',
      category: 'income',
      amountPaise: amount,
      when: {
        kind: 'window',
        month: useThisMonth ? thisMonth : addMonths(thisMonth, 1),
        fromDay: source.window.fromDay,
        toDay: source.window.toDay,
      },
      needsAttention: false,
    };
  });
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
  const { income, academy } = snapshot.income
    ? buildIncomeSummary(snapshot.income.sources, snapshot.income.currentFlows, today)
    : { income: [], academy: null };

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
    upcoming: sortUpcoming([...snapshot.upcoming, ...expectedIncomeItems(income, today)]),
    income,
    academy,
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

/** Next date a monthly recurring expense falls due (this month if not yet passed). */
export function nextRecurringDate(today: CalendarDate, dayOfMonth: number): string {
  const thisMonth: YearMonth = { year: today.year, month: today.month };
  const month = today.day <= dayOfMonth ? thisMonth : addMonths(thisMonth, 1);
  return `${formatYearMonthKey(month)}-${String(dayOfMonth).padStart(2, '0')}`;
}
