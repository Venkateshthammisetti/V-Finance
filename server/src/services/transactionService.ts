import { createHash } from 'node:crypto';
import { type TransactionCategory, dateKeyToInstant, formatINR, monthKeyOfDate } from '@vfin/shared';
import { type TransactionInput } from '@vfin/shared/schemas';
import { Types } from 'mongoose';
import { HttpError } from '../middleware/errors.js';
import { Account, AuditLog, CreditCard, IncomeSource, Investment, Transaction } from '../models/finance.js';
import { loadLedger } from './ledgerService.js';

export interface TransactionDto {
  id: string;
  type: 'income' | 'expense' | 'transfer' | 'card_payment' | 'investment';
  amountPaise: number;
  date: string;
  accountId: string | null;
  toAccountId: string | null;
  creditCardId: string | null;
  incomeSourceId: string | null;
  investmentId: string | null;
  category: string;
  paymentMethod: string | null;
  recurrence: { frequency: 'monthly'; dayOfMonth: number } | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

type TransactionLean = {
  _id: Types.ObjectId;
  type: string;
  amountPaise: number;
  date: string;
  accountId?: Types.ObjectId | null;
  toAccountId?: Types.ObjectId | null;
  creditCardId?: Types.ObjectId | null;
  incomeSourceId?: Types.ObjectId | null;
  investmentId?: Types.ObjectId | null;
  category: string;
  paymentMethod?: string | null;
  recurrence?: { frequency: string; dayOfMonth: number } | null;
  notes?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const str = (id: Types.ObjectId | null | undefined) => (id ? String(id) : null);

export function toDto(doc: TransactionLean): TransactionDto {
  return {
    id: String(doc._id),
    type: doc.type as TransactionDto['type'],
    amountPaise: doc.amountPaise,
    date: doc.date,
    accountId: str(doc.accountId),
    toAccountId: str(doc.toAccountId),
    creditCardId: str(doc.creditCardId),
    incomeSourceId: str(doc.incomeSourceId),
    investmentId: str(doc.investmentId),
    category: doc.category,
    paymentMethod: doc.paymentMethod ?? null,
    recurrence: doc.recurrence ? { frequency: 'monthly', dayOfMonth: doc.recurrence.dayOfMonth } : null,
    notes: doc.notes ?? '',
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

/** Confirms every referenced account, card and income source belongs to this user and is usable. */
async function resolveReferences(
  owner: Types.ObjectId,
  input: TransactionInput,
  editing: { type: string; creditCardId?: Types.ObjectId | null; amountPaise: number } | null = null,
) {
  const accountIds = [input.accountId, input.type === 'transfer' ? input.toAccountId : null].filter(
    (id): id is string => Boolean(id),
  );
  if (accountIds.length) {
    const found = await Account.countDocuments({
      _id: { $in: accountIds.map((id) => new Types.ObjectId(id)) },
      userId: owner,
      deletedAt: null,
      isArchived: false,
    });
    if (found !== new Set(accountIds).size) {
      throw new HttpError(422, 'unknown_account', 'Choose one of your active accounts');
    }
  }

  if ((input.type === 'expense' || input.type === 'card_payment') && input.creditCardId) {
    const card = await CreditCard.exists({ _id: new Types.ObjectId(input.creditCardId), userId: owner, deletedAt: null });
    if (!card) throw new HttpError(422, 'unknown_card', 'Choose one of your credit cards');
  }

  if (input.type === 'card_payment') {
    // Guard against typos: a payment cannot exceed what is owed on the card.
    const { balances } = await loadLedger(String(owner));
    let outstanding = balances.cards.get(input.creditCardId) ?? 0;
    if (editing?.type === 'card_payment' && String(editing.creditCardId) === input.creditCardId) outstanding += editing.amountPaise;
    if (input.amountPaise > outstanding) {
      throw new HttpError(422, 'payment_exceeds_outstanding', `The card only has ${formatINR(Math.max(outstanding, 0))} outstanding`);
    }
  }

  if (input.type === 'investment') {
    const holding = await Investment.exists({ _id: new Types.ObjectId(input.investmentId), userId: owner, deletedAt: null });
    if (!holding) throw new HttpError(422, 'unknown_investment', 'Choose one of your investments');
  }

  let category: TransactionCategory =
    input.type === 'transfer' || input.type === 'card_payment' || input.type === 'investment' ? input.type : input.category;
  if (input.type === 'income' && input.incomeSourceId) {
    const source = await IncomeSource.findOne(
      { _id: new Types.ObjectId(input.incomeSourceId), userId: owner, deletedAt: null },
      { kind: 1 },
    ).lean();
    if (!source) throw new HttpError(422, 'unknown_income_source', 'Choose one of your income sources');
    // The source decides the category so salary and academy reports can't be mislabelled.
    category = source.kind === 'salary' ? 'salary' : 'academy_fees';
  }
  return { category };
}

function toDocumentFields(input: TransactionInput, category: TransactionCategory) {
  const oid = (id: string | null | undefined) => (id ? new Types.ObjectId(id) : null);
  return {
    type: input.type,
    amountPaise: input.amountPaise,
    date: input.date,
    monthKey: monthKeyOfDate(input.date),
    occurredAt: dateKeyToInstant(input.date),
    accountId: oid(input.accountId),
    toAccountId: input.type === 'transfer' ? oid(input.toAccountId) : null,
    creditCardId: input.type === 'expense' || input.type === 'card_payment' ? oid(input.creditCardId) : null,
    incomeSourceId: input.type === 'income' ? oid(input.incomeSourceId) : null,
    investmentId: input.type === 'investment' ? oid(input.investmentId) : null,
    category,
    paymentMethod: input.type === 'expense' ? input.paymentMethod : null,
    recurrence: input.type === 'expense' ? input.recurrence : null,
    notes: input.notes,
  };
}

function hashRequest(input: TransactionInput): string {
  return createHash('sha256').update(JSON.stringify(input)).digest('hex');
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
}

export async function createTransaction(
  userId: string,
  input: TransactionInput,
  idempotencyKey: string,
): Promise<{ transaction: TransactionDto; replayed: boolean }> {
  const owner = new Types.ObjectId(userId);
  const requestHash = hashRequest(input);

  const replay = async () => {
    const existing = await Transaction.findOne({ userId: owner, clientRequestId: idempotencyKey }).lean();
    if (!existing) return null;
    if (existing.requestHash !== requestHash) {
      throw new HttpError(409, 'idempotency_conflict', 'This request ID was already used for a different transaction');
    }
    return { transaction: toDto(existing as TransactionLean), replayed: true };
  };

  const earlier = await replay();
  if (earlier) return earlier;

  const { category } = await resolveReferences(owner, input);
  try {
    const created = await Transaction.create({
      userId: owner,
      ...toDocumentFields(input, category),
      clientRequestId: idempotencyKey,
      requestHash,
    });
    const dto = toDto(created.toObject() as TransactionLean);
    await AuditLog.create({ userId: owner, entity: 'transaction', entityId: created._id, action: 'create', after: dto });
    return { transaction: dto, replayed: false };
  } catch (error) {
    // Two identical requests raced; the unique index let exactly one through.
    if (isDuplicateKeyError(error)) {
      const raced = await replay();
      if (raced) return raced;
    }
    throw error;
  }
}

async function findOwned(owner: Types.ObjectId, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'not_found', 'Transaction not found');
  const doc = await Transaction.findOne({ _id: new Types.ObjectId(id), userId: owner, deletedAt: null });
  if (!doc) throw new HttpError(404, 'not_found', 'Transaction not found');
  return doc;
}

export async function updateTransaction(userId: string, id: string, input: TransactionInput): Promise<TransactionDto> {
  const owner = new Types.ObjectId(userId);
  const doc = await findOwned(owner, id);
  const before = toDto(doc.toObject() as TransactionLean);
  const { category } = await resolveReferences(owner, input, {
    type: doc.type,
    creditCardId: doc.creditCardId,
    amountPaise: doc.amountPaise,
  });
  doc.set(toDocumentFields(input, category));
  await doc.save();
  const after = toDto(doc.toObject() as TransactionLean);
  await AuditLog.create({ userId: owner, entity: 'transaction', entityId: doc._id, action: 'update', before, after });
  return after;
}

/** Soft delete: the record stays for the audit trail but no longer affects balances or reports. */
export async function deleteTransaction(userId: string, id: string): Promise<void> {
  const owner = new Types.ObjectId(userId);
  const doc = await findOwned(owner, id);
  const before = toDto(doc.toObject() as TransactionLean);
  doc.set({ deletedAt: new Date() });
  await doc.save();
  await AuditLog.create({ userId: owner, entity: 'transaction', entityId: doc._id, action: 'delete', before });
}

export async function listTransactions(
  userId: string,
  query: { month?: string; type?: string; accountId?: string; creditCardId?: string },
): Promise<TransactionDto[]> {
  const owner = new Types.ObjectId(userId);
  const filter: Record<string, unknown> = { userId: owner, deletedAt: null };
  if (query.month) filter.monthKey = query.month;
  if (query.type) filter.type = query.type;
  if (query.accountId) {
    const accountId = new Types.ObjectId(query.accountId);
    filter.$or = [{ accountId }, { toAccountId: accountId }];
  }
  if (query.creditCardId) filter.creditCardId = new Types.ObjectId(query.creditCardId);
  const docs = await Transaction.find(filter).sort({ date: -1, createdAt: -1 }).limit(1000).lean();
  return docs.map((doc) => toDto(doc as TransactionLean));
}
