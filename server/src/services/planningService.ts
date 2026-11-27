/**
 * Phase 3: budget, goals with confirmed contributions, and the allocation engine.
 * The engine itself lives in @vfin/shared; this service only gathers its inputs.
 */
import {
  type AllocationBudgetLine,
  type AllocationResult,
  type CalendarDate,
  type GoalProgress,
  type LedgerTransaction,
  type MonthFlows,
  computeAcademyMonth,
  computeAllocation,
  computeGoalProgress,
  computeMonthFlows,
  daysInMonth,
  formatYearMonthKey,
  istDateKey,
  monthKeyOfDate,
  parseYearMonthKey,
  personalExpensesPaise,
  priorityFor,
  toISTDate,
  validateAllocationConfirmation,
  compareYearMonth,
} from '@vfin/shared';
import {
  type AllocationConfirm,
  type BudgetUpdate,
  type ContributionInput,
  type GoalInputBody,
} from '@vfin/shared/schemas';
import mongoose, { Types } from 'mongoose';
import { HttpError } from '../middleware/errors.js';
import {
  Allocation,
  AuditLog,
  Budget,
  FinancialGoal,
  GoalContribution,
  IncomeSource,
  Investment,
} from '../models/finance.js';
import { loadLedger } from './ledgerService.js';

const oid = (id: string) => new Types.ObjectId(id);

/* ------------------------------------------------------------------ Budget */

export interface BudgetLineDto extends AllocationBudgetLine {}

export async function getBudgetLines(userId: string): Promise<BudgetLineDto[]> {
  const budget = await Budget.findOne({ userId: oid(userId) }).lean();
  return (budget?.lines ?? []).map((line, index) => ({
    key: line.key,
    label: line.label,
    kind: line.kind,
    plannedPaise: line.plannedPaise,
    priority: priorityFor(line.key, line.priority, index),
    goalId: line.goalId ? String(line.goalId) : null,
  }));
}

export async function updateBudget(userId: string, update: BudgetUpdate): Promise<BudgetLineDto[]> {
  const owner = oid(userId);
  const goalIds = update.lines.map((l) => l.goalId).filter((id): id is string => Boolean(id));
  if (goalIds.length) {
    const owned = await FinancialGoal.countDocuments({ _id: { $in: goalIds.map(oid) }, userId: owner, deletedAt: null });
    if (owned !== goalIds.length) throw new HttpError(422, 'unknown_goal', 'Choose one of your goals');
  }
  const before = await getBudgetLines(userId);
  await Budget.updateOne(
    { userId: owner },
    { $set: { lines: update.lines.map((l) => ({ ...l, goalId: l.goalId ? oid(l.goalId) : null })) } },
    { upsert: true, runValidators: true },
  );
  await AuditLog.create({ userId: owner, entity: 'budget', action: 'update', before, after: update.lines });
  return getBudgetLines(userId);
}

/* ------------------------------------------------------------------- Goals */

export interface ContributionDto {
  id: string;
  goalId: string;
  kind: 'contribution' | 'withdrawal';
  amountPaise: number;
  date: string;
  source: 'manual' | 'allocation';
  notes: string;
}

export interface GoalDto extends GoalProgress {
  targetMonth: string | null;
  contributions: ContributionDto[];
}

/** Net confirmed amount per goal: contributions minus withdrawals. */
async function savedByGoal(owner: Types.ObjectId): Promise<Map<string, number>> {
  const rows = await GoalContribution.aggregate<{ _id: Types.ObjectId; saved: number }>([
    { $match: { userId: owner, deletedAt: null } },
    {
      $group: {
        _id: '$goalId',
        saved: { $sum: { $cond: [{ $eq: ['$kind', 'withdrawal'] }, { $multiply: ['$amountPaise', -1] }, '$amountPaise'] } },
      },
    },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.saved]));
}

export async function listGoals(userId: string, now: Date): Promise<GoalDto[]> {
  const owner = oid(userId);
  const today = toISTDate(now);
  const [goals, saved, contributions] = await Promise.all([
    FinancialGoal.find({ userId: owner, deletedAt: null }).sort({ createdAt: 1 }).lean(),
    savedByGoal(owner),
    GoalContribution.find({ userId: owner, deletedAt: null }).sort({ date: -1, createdAt: -1 }).lean(),
  ]);
  return goals.map((g) => {
    const id = String(g._id);
    const progress = computeGoalProgress(
      {
        id,
        name: g.name,
        targetPaise: g.targetPaise,
        savedPaise: Math.max(saved.get(id) ?? 0, 0),
        monthlyContributionPaise: g.monthlyContributionPaise,
        targetDate: g.targetMonth ? parseYearMonthKey(g.targetMonth) : null,
      },
      { year: today.year, month: today.month },
    );
    return {
      ...progress,
      targetMonth: g.targetMonth ?? null,
      contributions: contributions
        .filter((c) => String(c.goalId) === id)
        .map((c) => ({
          id: String(c._id),
          goalId: id,
          kind: c.kind,
          amountPaise: c.amountPaise,
          date: c.date,
          source: c.source,
          notes: c.notes ?? '',
        })),
    };
  });
}

export async function createGoal(userId: string, input: GoalInputBody): Promise<string> {
  const owner = oid(userId);
  const doc = await FinancialGoal.create({ userId: owner, ...input });
  await AuditLog.create({ userId: owner, entity: 'goal', entityId: doc._id, action: 'create', after: input });
  return String(doc._id);
}

export async function updateGoal(userId: string, id: string, input: GoalInputBody): Promise<void> {
  const owner = oid(userId);
  const doc = await FinancialGoal.findOne({ _id: oid(id), userId: owner, deletedAt: null });
  if (!doc) throw new HttpError(404, 'not_found', 'Goal not found');
  const before = { name: doc.name, targetPaise: doc.targetPaise, monthlyContributionPaise: doc.monthlyContributionPaise, targetMonth: doc.targetMonth };
  doc.set(input);
  await doc.save();
  await AuditLog.create({ userId: owner, entity: 'goal', entityId: doc._id, action: 'update', before, after: input });
}

export async function addContribution(
  userId: string,
  goalId: string,
  input: ContributionInput,
  idempotencyKey: string,
): Promise<{ id: string; replayed: boolean }> {
  const owner = oid(userId);
  const existing = await GoalContribution.findOne({ userId: owner, clientRequestId: idempotencyKey }).lean();
  if (existing) {
    const same = String(existing.goalId) === goalId && existing.amountPaise === input.amountPaise && existing.kind === input.kind && existing.date === input.date;
    if (!same) throw new HttpError(409, 'idempotency_conflict', 'This request ID was already used for a different contribution');
    return { id: String(existing._id), replayed: true };
  }
  const goal = await FinancialGoal.exists({ _id: oid(goalId), userId: owner, deletedAt: null });
  if (!goal) throw new HttpError(404, 'not_found', 'Goal not found');
  if (input.kind === 'withdrawal') {
    const saved = (await savedByGoal(owner)).get(goalId) ?? 0;
    if (input.amountPaise > saved) throw new HttpError(422, 'withdrawal_too_large', 'You cannot withdraw more than the goal holds');
  }
  try {
    const doc = await GoalContribution.create({
      userId: owner,
      goalId: oid(goalId),
      kind: input.kind,
      amountPaise: input.amountPaise,
      date: input.date,
      monthKey: monthKeyOfDate(input.date),
      source: 'manual',
      notes: input.notes,
      clientRequestId: idempotencyKey,
    });
    await AuditLog.create({ userId: owner, entity: 'contribution', entityId: doc._id, action: 'create', after: { goalId, ...input } });
    return { id: String(doc._id), replayed: false };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      const raced = await GoalContribution.findOne({ userId: owner, clientRequestId: idempotencyKey }).lean();
      if (raced) return { id: String(raced._id), replayed: true };
    }
    throw error;
  }
}

export async function deleteContribution(userId: string, contributionId: string): Promise<void> {
  const owner = oid(userId);
  const doc = await GoalContribution.findOne({ _id: oid(contributionId), userId: owner, deletedAt: null });
  if (!doc) throw new HttpError(404, 'not_found', 'Contribution not found');
  if (doc.source === 'allocation') {
    throw new HttpError(409, 'from_allocation', 'This came from a confirmed allocation. Undo the allocation instead');
  }
  doc.set({ deletedAt: new Date() });
  await doc.save();
  await AuditLog.create({ userId: owner, entity: 'contribution', entityId: doc._id, action: 'delete', before: doc.toObject() });
}

/* -------------------------------------------------------------- Allocation */

/**
 * Money already set aside in the bank that the engine must never allocate again:
 *   goal savings + (tax reserves − tax already paid) + this month's investment
 *   allocations that have not been invested yet.
 */
async function earmarkedPaise(
  owner: Types.ObjectId,
  currentMonthKey: string,
  transactions: LedgerTransaction[],
  lineByHolding: Map<string, string>,
): Promise<number> {
  const [goalTotal, reserves, investAllocations] = await Promise.all([
    savedByGoal(owner).then((m) => [...m.values()].reduce((sum, v) => sum + Math.max(v, 0), 0)),
    Allocation.aggregate<{ total: number }>([
      { $match: { userId: owner, deletedAt: null, lineKind: 'reserve' } },
      { $group: { _id: null, total: { $sum: '$amountPaise' } } },
    ]),
    Allocation.find({ userId: owner, deletedAt: null, lineKind: 'invest', monthKey: currentMonthKey }, { lineKey: 1, amountPaise: 1 }).lean(),
  ]);
  const taxPaid = transactions
    .filter((t) => t.type === 'expense' && t.category === 'taxes')
    .reduce((sum, t) => sum + t.amountPaise, 0);
  const reserveHeld = Math.max((reserves[0]?.total ?? 0) - taxPaid, 0);

  const bought = boughtByLine(computeMonthFlows(transactions, currentMonthKey), lineByHolding);
  const allocated: Record<string, number> = {};
  for (const a of investAllocations) allocated[a.lineKey] = (allocated[a.lineKey] ?? 0) + a.amountPaise;
  const waitingToInvest = Object.entries(allocated).reduce((sum, [key, amount]) => sum + Math.max(amount - (bought[key] ?? 0), 0), 0);

  return goalTotal + reserveHeld + waitingToInvest;
}

/** Investment purchases this month, grouped by the budget line their holding fulfils. */
function boughtByLine(flows: MonthFlows, lineByHolding: Map<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [holdingId, amount] of Object.entries(flows.investedByHolding)) {
    const key = lineByHolding.get(holdingId);
    if (key && amount) out[key] = (out[key] ?? 0) + amount;
  }
  return out;
}

export interface AllocationView extends AllocationResult {
  monthKey: string;
  asOf: CalendarDate;
  confirmed: { id: string; lineKey: string; label: string; amountPaise: number; date: string }[];
}

export async function getAllocation(userId: string, monthKey: string, now: Date): Promise<AllocationView> {
  const owner = oid(userId);
  const todayIst = toISTDate(now);
  const month = parseYearMonthKey(monthKey);
  const cmp = compareYearMonth(month, todayIst);
  if (cmp > 0) throw new HttpError(422, 'future_month', 'Allocations can only be planned for this month or earlier');
  const isCurrentMonth = cmp === 0;
  const asOf: CalendarDate = isCurrentMonth ? todayIst : { ...month, day: daysInMonth(month) };

  const [ledger, lines, sources, allocations, manualContributions, holdings] = await Promise.all([
    loadLedger(userId),
    getBudgetLines(userId),
    IncomeSource.find({ userId: owner, deletedAt: null, isActive: true }).lean(),
    Allocation.find({ userId: owner, deletedAt: null, monthKey }).sort({ createdAt: 1 }).lean(),
    GoalContribution.find({ userId: owner, deletedAt: null, monthKey, source: 'manual' }).lean(),
    Investment.find({ userId: owner, deletedAt: null, budgetLineKey: { $ne: null } }, { budgetLineKey: 1 }).lean(),
  ]);
  const lineByHolding = new Map(holdings.map((h) => [String(h._id), h.budgetLineKey!]));

  const flows = computeMonthFlows(ledger.transactions, monthKey);
  const salaryIds = sources.filter((s) => s.kind === 'salary').map((s) => String(s._id));
  const business = sources.find((s) => s.kind === 'business');
  const academy = computeAcademyMonth(flows, business ? String(business._id) : null);
  const salaryReceived = salaryIds.reduce((sum, id) => sum + (flows.incomeBySource[id] ?? 0), 0);
  const otherIncome = flows.incomePaise - salaryReceived - academy.collectedPaise;

  const doneByLine: Record<string, number> = {};
  for (const a of allocations) doneByLine[a.lineKey] = (doneByLine[a.lineKey] ?? 0) + a.amountPaise;
  const lineByGoal = new Map(lines.filter((l) => l.goalId).map((l) => [l.goalId!, l.key]));
  for (const c of manualContributions) {
    const key = lineByGoal.get(String(c.goalId));
    if (!key) continue;
    doneByLine[key] = (doneByLine[key] ?? 0) + (c.kind === 'withdrawal' ? -c.amountPaise : c.amountPaise);
  }
  // A recorded SIP/gold purchase fulfils its line; never count it on top of the allocation for the same money.
  for (const [key, amount] of Object.entries(boughtByLine(flows, lineByHolding))) {
    doneByLine[key] = Math.max(doneByLine[key] ?? 0, amount);
  }
  for (const key of Object.keys(doneByLine)) doneByLine[key] = Math.max(doneByLine[key]!, 0);

  const bankBalance = [...ledger.balances.accounts.values()].reduce((sum, b) => sum + b.balancePaise, 0);
  const cardOutstanding = [...ledger.balances.cards.values()].reduce((sum, v) => sum + Math.max(v, 0), 0);

  const result = computeAllocation({
    today: asOf,
    isCurrentMonth,
    lines,
    salaryReceivedPaise: salaryReceived,
    academyCollectedPaise: academy.collectedPaise,
    academyCostsPaise: academy.operatingExpensesPaise + academy.teacherPaymentsPaise,
    otherIncomePaise: Math.max(otherIncome, 0),
    personalSpentPaise: personalExpensesPaise(flows),
    bankBalancePaise: bankBalance,
    cardOutstandingPaise: cardOutstanding,
    earmarkedPaise: await earmarkedPaise(owner, formatYearMonthKey(todayIst), ledger.transactions, lineByHolding),
    doneByLine,
    academyWindow: business ? { fromDay: business.windowFromDay, toDay: business.windowToDay } : { fromDay: 10, toDay: 20 },
  });

  return {
    ...result,
    monthKey,
    asOf,
    confirmed: allocations.map((a) => ({ id: String(a._id), lineKey: a.lineKey, label: a.label, amountPaise: a.amountPaise, date: a.date })),
  };
}

/**
 * Records the user's confirmation. Re-checks the recommendation server-side so the
 * total can never exceed money actually available, and writes all lines atomically.
 */
export async function confirmAllocation(userId: string, body: AllocationConfirm, idempotencyKey: string, now: Date) {
  const owner = oid(userId);
  const replay = await Allocation.find({ userId: owner, batchKey: idempotencyKey }).lean();
  if (replay.length) return { replayed: true, count: replay.length };

  const view = await getAllocation(userId, body.month, now);
  const problem = validateAllocationConfirmation(view, body.lines);
  if (problem) throw new HttpError(422, 'invalid_allocation', problem);

  const byKey = new Map(view.lines.map((l) => [l.key, l]));
  const today = istDateKey(now);
  const date = monthKeyOfDate(today) === body.month ? today : `${body.month}-${String(daysInMonth(parseYearMonthKey(body.month))).padStart(2, '0')}`;

  try {
    await mongoose.connection.transaction(async (session) => {
      for (const c of body.lines) {
        const line = byKey.get(c.key)!;
        const [allocation] = await Allocation.create(
          [
            {
              userId: owner,
              monthKey: body.month,
              date,
              lineKey: line.key,
              lineKind: line.kind as 'invest' | 'save' | 'reserve',
              label: line.label,
              amountPaise: c.amountPaise,
              goalId: line.goalId ? oid(line.goalId) : null,
              batchKey: idempotencyKey,
            },
          ],
          { session },
        );
        if (line.goalId) {
          await GoalContribution.create(
            [
              {
                userId: owner,
                goalId: oid(line.goalId),
                kind: 'contribution',
                amountPaise: c.amountPaise,
                date,
                monthKey: body.month,
                source: 'allocation',
                allocationId: allocation!._id,
              },
            ],
            { session },
          );
        }
      }
      await AuditLog.create(
        [{ userId: owner, entity: 'allocation', action: 'confirm', after: { month: body.month, lines: body.lines, recommended: view.recommendedTotalPaise } }],
        { session },
      );
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return { replayed: true, count: body.lines.length };
    throw error;
  }
  return { replayed: false, count: body.lines.length };
}

/** Undo one confirmed allocation line (and its goal contribution). Recorded in the audit log. */
export async function undoAllocation(userId: string, allocationId: string): Promise<void> {
  const owner = oid(userId);
  await mongoose.connection.transaction(async (session) => {
    const doc = await Allocation.findOne({ _id: oid(allocationId), userId: owner, deletedAt: null }).session(session);
    if (!doc) throw new HttpError(404, 'not_found', 'Allocation not found');
    const now = new Date();
    doc.set({ deletedAt: now });
    await doc.save({ session });
    await GoalContribution.updateMany({ userId: owner, allocationId: doc._id, deletedAt: null }, { $set: { deletedAt: now } }, { session });
    await AuditLog.create([{ userId: owner, entity: 'allocation', entityId: doc._id, action: 'delete', before: doc.toObject() }], { session });
  });
}

