/**
 * Demo snapshot: the user's real opening balances, investments, card and goals
 * from the seed profile, combined with ILLUSTRATIVE monthly history so the
 * charts have something to draw. The summary is flagged `isSample: true`
 * and the UI labels it as sample data.
 */
import {
  type DashboardSnapshot,
  type MonthRecord,
  type UpcomingItem,
  expectedIncomeItem,
} from './dashboard.js';
import { rupees } from './money.js';
import { computeNetWorth } from './netWorth.js';
import { SEED_PROFILE } from './seed.js';
import { addMonths, toISTDate } from './time.js';

/** Oldest → newest; the last entry is the current month. Rupees, illustrative only. */
const SAMPLE_MONTHS: readonly { income: number; expenses: number }[] = [
  { income: 1_47_000, expenses: 58_400 },
  { income: 1_52_500, expenses: 61_900 },
  { income: 1_41_000, expenses: 66_300 },
  { income: 1_58_000, expenses: 59_800 },
  { income: 1_55_000, expenses: 63_250 },
  { income: 1_30_000, expenses: 57_600 },
];

export function buildDemoSnapshot(asOf: Date): DashboardSnapshot {
  const today = toISTDate(asOf);
  const currentMonth = { year: today.year, month: today.month };
  const profile = SEED_PROFILE;

  const accounts = profile.accounts.map((account) => ({
    id: account.key,
    name: account.name,
    bankName: account.bankName,
    accountType: account.accountType,
    balancePaise: account.openingBalancePaise,
  }));

  const investments = profile.investments.map((investment) => ({
    id: investment.key,
    label: investment.name,
    assetClass: investment.assetClass,
    valuePaise: investment.currentValuePaise,
  }));

  const liabilities = profile.creditCards.map((card) => ({
    id: card.key,
    label: card.name,
    kind: 'credit_card' as const,
    outstandingPaise: card.outstandingPaise,
  }));

  const accountName = (key: string) =>
    profile.accounts.find((account) => account.key === key)?.name ?? key;

  const upcoming: UpcomingItem[] = [
    ...profile.creditCards.map(
      (card): UpcomingItem => ({
        id: `card:${card.key}`,
        title: `${card.name} bill`,
        detail: card.dueDate ? 'Unpaid — confirm once paid' : 'Due date not set — add it to get a reminder',
        direction: 'out',
        category: 'credit_card',
        amountPaise: card.outstandingPaise,
        when: card.dueDate ? { kind: 'date', date: card.dueDate } : { kind: 'unscheduled' },
        needsAttention: card.dueDate === null,
      }),
    ),
    ...profile.investments
      .filter((investment) => investment.monthlySipPaise !== null)
      .map(
        (investment): UpcomingItem => ({
          id: `sip:${investment.key}`,
          title: `${investment.name} SIP`,
          detail: 'SIP date not set',
          direction: 'out',
          category: 'sip',
          amountPaise: investment.monthlySipPaise ?? 0,
          when: { kind: 'unscheduled' },
          needsAttention: false,
        }),
      ),
    ...profile.incomeSources.map((source) =>
      expectedIncomeItem(today, {
        id: source.key,
        name: source.name,
        expectedPaise: source.expectedMonthlyPaise,
        window: source.window,
        accountName: accountName(source.receivingAccountKey),
      }),
    ),
  ];

  // Walk net worth backwards from today's real figure using each sample month's net savings.
  const months: MonthRecord[] = [];
  let runningNetWorth = computeNetWorth(
    [
      ...accounts.map((a) => ({
        id: `account:${a.id}`,
        label: a.name,
        assetClass: 'bank' as const,
        valuePaise: a.balancePaise,
      })),
      ...investments.map((holding) => ({ ...holding, id: `investment:${holding.id}` })),
    ],
    liabilities,
  ).netWorthPaise;
  for (let i = SAMPLE_MONTHS.length - 1; i >= 0; i -= 1) {
    const sample = SAMPLE_MONTHS[i]!;
    const income = rupees(sample.income);
    const expenses = rupees(sample.expenses);
    months.unshift({
      month: addMonths(currentMonth, i - (SAMPLE_MONTHS.length - 1)),
      incomePaise: income,
      expensesPaise: expenses,
      netWorthPaise: runningNetWorth,
    });
    runningNetWorth -= income - expenses;
  }

  return {
    asOf,
    isSample: true,
    accounts,
    investments,
    liabilities,
    months,
    goals: profile.goals.map((goal) => ({
      id: goal.key,
      name: goal.name,
      targetPaise: goal.targetPaise,
      savedPaise: goal.savedPaise,
      monthlyContributionPaise: goal.monthlyContributionPaise,
      targetDate: goal.targetDate,
    })),
    savingsPlan: profile.budget
      .filter((line) => line.kind === 'invest' || line.kind === 'save')
      .map((line) => ({ key: line.key, label: line.label, plannedPaise: line.plannedPaise })),
    upcoming,
  };
}
