import { type AccountInput } from '@vfin/shared/schemas';
import { Types } from 'mongoose';
import { HttpError } from '../middleware/errors.js';
import { Account, AuditLog, IncomeSource } from '../models/finance.js';
import { User } from '../models/User.js';
import { loadLedger } from './ledgerService.js';

export interface AccountDto {
  id: string;
  name: string;
  bankName: string;
  accountType: 'salary' | 'savings' | 'current';
  purpose: string;
  openingBalancePaise: number;
  openingDate: string;
  balancePaise: number;
  inflowPaise: number;
  outflowPaise: number;
  preOpeningCount: number;
  isArchived: boolean;
}

export interface CreditCardDto {
  id: string;
  name: string;
  bankName: string | null;
  creditLimitPaise: number | null;
  openingOutstandingPaise: number;
  openingDate: string;
  outstandingPaise: number;
  dueDate: string | null;
}

export interface IncomeSourceDto {
  id: string;
  name: string;
  kind: 'salary' | 'business';
  expectedMonthlyPaise: number;
  expectedBasis: 'in_hand' | 'net_profit';
  window: { fromDay: number; toDay: number };
  receivingAccountId: string;
}

export async function listAccountsAndCards(userId: string) {
  const { accounts, cards, balances } = await loadLedger(userId);
  const accountDtos: AccountDto[] = accounts.map((a) => {
    const b = balances.accounts.get(String(a._id))!;
    return {
      id: String(a._id),
      name: a.name,
      bankName: a.bankName,
      accountType: a.accountType,
      purpose: a.purpose ?? '',
      openingBalancePaise: a.openingBalancePaise,
      openingDate: a.openingDate,
      balancePaise: b.balancePaise,
      inflowPaise: b.inflowPaise,
      outflowPaise: b.outflowPaise,
      preOpeningCount: b.preOpeningCount,
      isArchived: a.isArchived ?? false,
    };
  });
  const cardDtos: CreditCardDto[] = cards.map((c) => ({
    id: String(c._id),
    name: c.name,
    bankName: c.bankName ?? null,
    creditLimitPaise: c.creditLimitPaise ?? null,
    openingOutstandingPaise: c.openingOutstandingPaise,
    openingDate: c.openingDate,
    outstandingPaise: balances.cards.get(String(c._id)) ?? c.openingOutstandingPaise,
    dueDate: c.dueDate ?? null,
  }));
  return { accounts: accountDtos, creditCards: cardDtos };
}

export async function listIncomeSources(userId: string): Promise<IncomeSourceDto[]> {
  const docs = await IncomeSource.find({ userId: new Types.ObjectId(userId), deletedAt: null, isActive: true })
    .sort({ windowFromDay: 1 })
    .lean();
  return docs.map((s) => ({
    id: String(s._id),
    name: s.name,
    kind: s.kind,
    expectedMonthlyPaise: s.expectedMonthlyPaise,
    expectedBasis: s.expectedBasis,
    window: { fromDay: s.windowFromDay, toDay: s.windowToDay },
    receivingAccountId: String(s.receivingAccountId),
  }));
}

export async function getSetupState(userId: string) {
  const user = await User.findById(userId, { seededAt: 1 }).lean();
  const seeded = Boolean(user?.seededAt);
  if (!seeded) return { seeded, accounts: [], creditCards: [], incomeSources: [] };
  const [{ accounts, creditCards }, incomeSources] = await Promise.all([
    listAccountsAndCards(userId),
    listIncomeSources(userId),
  ]);
  return { seeded, accounts, creditCards, incomeSources };
}

export async function createAccount(userId: string, input: AccountInput): Promise<string> {
  const owner = new Types.ObjectId(userId);
  const duplicate = await Account.exists({ userId: owner, deletedAt: null, name: input.name });
  if (duplicate) throw new HttpError(409, 'duplicate_account', 'You already have an account with this name');
  const doc = await Account.create({ userId: owner, ...input });
  await AuditLog.create({ userId: owner, entity: 'account', entityId: doc._id, action: 'create', after: input });
  return String(doc._id);
}

export async function updateAccount(
  userId: string,
  id: string,
  patch: Partial<{ name: string; bankName: string; purpose: string; isArchived: boolean }>,
): Promise<void> {
  const owner = new Types.ObjectId(userId);
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'not_found', 'Account not found');
  const doc = await Account.findOne({ _id: new Types.ObjectId(id), userId: owner, deletedAt: null });
  if (!doc) throw new HttpError(404, 'not_found', 'Account not found');
  if (patch.name && patch.name !== doc.name) {
    const duplicate = await Account.exists({ userId: owner, deletedAt: null, name: patch.name, _id: { $ne: doc._id } });
    if (duplicate) throw new HttpError(409, 'duplicate_account', 'You already have an account with this name');
  }
  if (patch.isArchived) {
    const receivesIncome = await IncomeSource.exists({ userId: owner, receivingAccountId: doc._id, deletedAt: null, isActive: true });
    if (receivesIncome) {
      throw new HttpError(409, 'account_in_use', 'An income source is paid into this account. Move it first');
    }
  }
  const before = { name: doc.name, bankName: doc.bankName, purpose: doc.purpose, isArchived: doc.isArchived };
  doc.set(patch);
  await doc.save();
  await AuditLog.create({ userId: owner, entity: 'account', entityId: doc._id, action: 'update', before, after: patch });
}

