import {
  type CalendarDate,
  type DashboardSnapshot,
  type DashboardSummary,
  type IncomeSourceRef,
  type UpcomingItem,
  type YearMonth,
  addMonths,
  buildDashboardSummary,
  buildMonthlyReport,
  buildDemoSnapshot,
  buildIncomeSummary,
  categoryLabel,
  compareYearMonth,
  computeMonthFlows,
  daysInMonth,
  formatYearMonthKey,
  nextRecurringDate,
  parseYearMonthKey,
  toISTDate,
} from '@vfin/shared';
import { Types } from 'mongoose';
import { Budget, Transaction } from '../models/finance.js';
import { User } from '../models/User.js';
import { listIncomeSources } from './accountService.js';
import { listGoals } from './planningService.js';
import { listCards, listInvestments } from './portfolioService.js';
import { loadSnapshotInput } from './snapshotService.js';
import { loadLedger } from './ledgerService.js';

export interface DashboardService {
  /** null when the user has not imported their opening figures yet. */
  getSummary(userId: string, now: Date): Promise<DashboardSummary | null>;
}

/** Phase 1 behaviour, kept for tests and demo deployments. */
export const seedDashboardService: DashboardService = {
  async getSummary(_userId, now) {
    return buildDashboardSummary(buildDemoSnapshot(now));
  },
};

const HISTORY_MONTHS = 6;

async function incomeSourceRefs(userId: string, accountNames: Map<string, string>): Promise<IncomeSourceRef[]> {
  const sources = await listIncomeSources(userId);
  return sources.map((s) => ({
    id: s.id,
    name: s.name,
    kind: s.kind,
    expectedMonthlyPaise: s.expectedMonthlyPaise,
    expectedBasis: s.expectedBasis,
    window: s.window,
    accountName: accountNames.get(s.receivingAccountId) ?? 'your account',
  }));
}

export const mongoDashboardService: DashboardService = {
  async getSummary(userId, now) {
    const owner = new Types.ObjectId(userId);
    const user = await User.findById(owner, { seededAt: 1 }).lean();
    if (!user?.seededAt) return null;

    const today = toISTDate(now);
    const currentMonth: YearMonth = { year: today.year, month: today.month };

    const [ledger, investments, cards, goals, budget, recurring] = await Promise.all([
      loadLedger(userId),
      listInvestments(userId),
      listCards(userId, now),
      listGoals(userId, now),
      Budget.findOne({ userId: owner }).lean(),
      Transaction.find(
        { userId: owner, deletedAt: null, type: 'expense', recurrence: { $ne: null } },
        { amountPaise: 1, category: 1, recurrence: 1, notes: 1, date: 1 },
      )
        .sort({ date: -1 })
        .lean(),
    ]);

    const accountNames = new Map(ledger.accounts.map((a) => [String(a._id), a.name]));
    const sources = await incomeSourceRefs(userId, accountNames);

    // History starts at the earliest of: first transaction month, opening month — capped at 6 months.
    const openingMonth = parseYearMonthKey(ledger.accounts[0]?.openingDate.slice(0, 7) ?? formatYearMonthKey(currentMonth));
    const firstTxMonth = ledger.transactions.reduce<string | null>(
      (min, t) => (min === null || t.date < min ? t.date : min),
      null,
    );
    let start = firstTxMonth ? parseYearMonthKey(firstTxMonth.slice(0, 7)) : openingMonth;
    if (compareYearMonth(openingMonth, start) < 0) start = openingMonth;
    const earliestAllowed = addMonths(currentMonth, -(HISTORY_MONTHS - 1));
    if (compareYearMonth(start, earliestAllowed) < 0) start = earliestAllowed;

    // Month-end net worth is rebuilt from the ledger and valuation history (null before the opening figures).
    const snapshotInput = await loadSnapshotInput(userId);
    const months = buildMonthlyReport(snapshotInput, start, currentMonth, today).map((m) => ({
      month: m.month,
      incomePaise: m.incomePaise,
      expensesPaise: m.expensesPaise,
      netWorthPaise: m.netWorth?.netWorthPaise ?? null,
    }));

    const upcoming: UpcomingItem[] = [];
    const CARD_DETAIL = {
      no_statement: 'Due date not set. Add the statement to get a reminder',
      unpaid: 'Unpaid. Record the payment once you have paid',
      overdue: 'Past the due date. Record the payment once you have paid',
      minimum_paid: 'Minimum paid. The rest is still owed',
      paid: 'Paid',
    } as const;
    for (const card of cards) {
      if (card.amountDuePaise <= 0) continue;
      upcoming.push({
        id: `card:${card.id}`,
        title: `${card.name} bill`,
        detail: CARD_DETAIL[card.status],
        direction: 'out',
        category: 'credit_card',
        amountPaise: card.amountDuePaise,
        when: card.dueDate ? { kind: 'date', date: card.dueDate } : { kind: 'unscheduled' },
        needsAttention: card.status === 'no_statement' || card.status === 'overdue' || card.dueDate === null,
      });
    }
    for (const inv of investments) {
      if (!inv.monthlySipPaise) continue;
      upcoming.push({
        id: `sip:${inv.id}`,
        title: `${inv.name} SIP`,
        detail: inv.sipDay ? `Every month on day ${inv.sipDay}` : 'SIP date not set',
        direction: 'out',
        category: 'sip',
        amountPaise: inv.monthlySipPaise,
        when: inv.sipDay ? { kind: 'date', date: nextRecurringDate(today, inv.sipDay) } : { kind: 'unscheduled' },
        needsAttention: false,
      });
    }
    // One reminder per recurring series (same category, amount and day), from its most recent entry.
    const seenSeries = new Set<string>();
    for (const r of recurring) {
      if (!r.recurrence) continue;
      const seriesKey = `${r.category}|${r.amountPaise}|${r.recurrence.dayOfMonth}`;
      if (seenSeries.has(seriesKey)) continue;
      seenSeries.add(seriesKey);
      upcoming.push({
        id: `recurring:${String(r._id)}`,
        title: r.notes?.trim() || categoryLabel(r.category),
        detail: `Repeats monthly on day ${r.recurrence.dayOfMonth}`,
        direction: 'out',
        category: 'recurring',
        amountPaise: r.amountPaise,
        when: { kind: 'date', date: nextRecurringDate(today, r.recurrence.dayOfMonth) },
        needsAttention: false,
      });
    }

    const snapshot: DashboardSnapshot = {
      asOf: now,
      isSample: false,
      accounts: ledger.accounts.map((a) => ({
        id: String(a._id),
        name: a.name,
        bankName: a.bankName,
        accountType: a.accountType,
        balancePaise: ledger.balances.accounts.get(String(a._id))!.balancePaise,
      })),
      investments: investments.map((inv) => ({
        id: inv.id,
        label: inv.name,
        assetClass: inv.assetClass,
        valuePaise: inv.currentValuePaise, // latest manual valuation + later purchases
      })).concat(
        // An overpaid card is money the bank owes back: an asset, not a negative liability.
        ledger.cards.flatMap((card) => {
          const credit = -(ledger.balances.cards.get(String(card._id)) ?? 0);
          return credit > 0
            ? [{ id: `card-credit:${String(card._id)}`, label: `${card.name} credit balance`, assetClass: 'other_investment' as const, valuePaise: credit }]
            : [];
        }),
      ),
      liabilities: ledger.cards.map((card) => ({
        id: String(card._id),
        label: card.name,
        kind: 'credit_card' as const,
        outstandingPaise: Math.max(ledger.balances.cards.get(String(card._id)) ?? 0, 0),
      })),
      months,
      goals: goals.map((g) => ({
        id: g.id,
        name: g.name,
        targetPaise: g.targetPaise,
        savedPaise: g.savedPaise, // confirmed contributions only
        monthlyContributionPaise: g.monthlyContributionPaise,
        targetDate: g.targetDate,
      })),
      savingsPlan: (budget?.lines ?? [])
        .filter((line) => line.kind === 'invest' || line.kind === 'save')
        .map((line) => ({ key: line.key, label: line.label, plannedPaise: line.plannedPaise })),
      upcoming,
      income: { sources, currentFlows: computeMonthFlows(ledger.transactions, formatYearMonthKey(currentMonth)) },
    };
    return buildDashboardSummary(snapshot);
  },
};

/** Expected vs received for any month. Past months are evaluated as of their last day. */
export async function getIncomeForMonth(userId: string, monthKey: string, now: Date) {
  const ledger = await loadLedger(userId);
  const accountNames = new Map(ledger.accounts.map((a) => [String(a._id), a.name]));
  const sources = await incomeSourceRefs(userId, accountNames);
  const month = parseYearMonthKey(monthKey);
  const todayIst = toISTDate(now);
  const cmp = compareYearMonth(month, todayIst);
  const asOf: CalendarDate =
    cmp === 0 ? todayIst : cmp < 0 ? { ...month, day: daysInMonth(month) } : { ...month, day: 1 };
  const flows = computeMonthFlows(ledger.transactions, monthKey);
  return { monthKey, asOf, flows, ...buildIncomeSummary(sources, flows, asOf) };
}
