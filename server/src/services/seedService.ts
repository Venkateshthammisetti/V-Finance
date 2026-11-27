import { SEED_PROFILE, formatYearMonthKey, istDateKey } from '@vfin/shared';
import mongoose, { Types } from 'mongoose';
import { HttpError } from '../middleware/errors.js';
import {
  Account,
  AuditLog,
  Budget,
  CreditCard,
  FinancialGoal,
  IncomeSource,
  Investment,
} from '../models/finance.js';
import { User } from '../models/User.js';

/** What the import will create — shown to the user before they confirm. */
export function describeSeed() {
  const p = SEED_PROFILE;
  return {
    accounts: p.accounts.map((a) => ({ name: a.name, openingBalancePaise: a.openingBalancePaise })),
    incomeSources: p.incomeSources.map((s) => ({ name: s.name, expectedMonthlyPaise: s.expectedMonthlyPaise })),
    investments: p.investments.map((i) => ({ name: i.name, currentValuePaise: i.currentValuePaise })),
    creditCards: p.creditCards.map((c) => ({ name: c.name, outstandingPaise: c.outstandingPaise })),
    goals: p.goals.map((g) => ({ name: g.name, targetPaise: g.targetPaise })),
    budgetTotalPaise: p.budget.reduce((sum, line) => sum + line.plannedPaise, 0),
  };
}

/**
 * Imports the opening profile exactly once per user, atomically.
 * The seededAt claim and every insert share one MongoDB transaction, so a
 * double-tap or a crash can never leave a half-imported or duplicated profile.
 */
export async function importOpeningProfile(userId: string, now: Date): Promise<void> {
  const owner = new Types.ObjectId(userId);
  const openingDate = istDateKey(now);
  const p = SEED_PROFILE;

  await mongoose.connection.transaction(async (session) => {
    const claim = await User.updateOne({ _id: owner, seededAt: null }, { $set: { seededAt: now } }, { session });
    if (claim.modifiedCount !== 1) {
      throw new HttpError(409, 'already_imported', 'Your opening figures were already imported');
    }

    const accounts = await Account.insertMany(
      p.accounts.map((a) => ({
        userId: owner,
        name: a.name,
        bankName: a.bankName,
        accountType: a.accountType,
        purpose: a.purpose,
        openingBalancePaise: a.openingBalancePaise,
        openingDate,
      })),
      { session },
    );
    const accountIdByKey = new Map(p.accounts.map((a, i) => [a.key, accounts[i]!._id]));

    await IncomeSource.insertMany(
      p.incomeSources.map((s) => ({
        userId: owner,
        name: s.name,
        kind: s.kind,
        expectedMonthlyPaise: s.expectedMonthlyPaise,
        expectedBasis: s.expectedBasis,
        windowFromDay: s.window.fromDay,
        windowToDay: s.window.toDay,
        receivingAccountId: accountIdByKey.get(s.receivingAccountKey),
      })),
      { session },
    );

    await CreditCard.insertMany(
      p.creditCards.map((c) => ({
        userId: owner,
        name: c.name,
        bankName: c.bankName,
        creditLimitPaise: c.creditLimitPaise,
        openingOutstandingPaise: c.outstandingPaise,
        openingDate,
        billingDay: c.billingDay,
        dueDate: c.dueDate,
        minimumDuePaise: c.minimumDuePaise,
      })),
      { session },
    );

    await Investment.insertMany(
      p.investments.map((i) => ({
        userId: owner,
        name: i.name,
        assetClass: i.assetClass,
        investedPaise: i.investedPaise,
        currentValuePaise: i.currentValuePaise,
        valuedOn: openingDate,
        monthlySipPaise: i.monthlySipPaise,
        budgetLineKey: i.budgetLineKey,
        gold: i.gold,
      })),
      { session },
    );

    const goals = await FinancialGoal.insertMany(
      p.goals.map((g) => ({
        userId: owner,
        key: g.key,
        name: g.name,
        targetPaise: g.targetPaise,
        monthlyContributionPaise: g.monthlyContributionPaise,
        targetMonth: g.targetDate ? formatYearMonthKey(g.targetDate) : null,
      })),
      { session },
    );
    const goalIdByKey = new Map(p.goals.map((g, i) => [g.key, goals[i]!._id]));

    await Budget.create(
      [
        {
          userId: owner,
          lines: p.budget.map((line) => ({
            key: line.key,
            label: line.label,
            kind: line.kind,
            plannedPaise: line.plannedPaise,
            priority: line.priority,
            goalId: line.goalKey ? (goalIdByKey.get(line.goalKey) ?? null) : null,
          })),
        },
      ],
      { session },
    );

    await AuditLog.create(
      [{ userId: owner, entity: 'profile', action: 'seed', after: { openingDate, ...describeSeed() } }],
      { session },
    );
  });
}
