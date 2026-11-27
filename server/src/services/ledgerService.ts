import { type LedgerAccount, type LedgerCard, type LedgerTransaction, computeBalances } from '@vfin/shared';
import { Types } from 'mongoose';
import { Account, CreditCard, Transaction } from '../models/finance.js';

const idOrNull = (value: Types.ObjectId | null | undefined) => (value ? String(value) : null);

export function toLedgerTransaction(doc: {
  _id: Types.ObjectId;
  type: string;
  amountPaise: number;
  date: string;
  accountId?: Types.ObjectId | null;
  toAccountId?: Types.ObjectId | null;
  creditCardId?: Types.ObjectId | null;
  category: string;
  incomeSourceId?: Types.ObjectId | null;
  investmentId?: Types.ObjectId | null;
}): LedgerTransaction {
  return {
    id: String(doc._id),
    type: doc.type as LedgerTransaction['type'],
    amountPaise: doc.amountPaise,
    date: doc.date,
    accountId: idOrNull(doc.accountId),
    toAccountId: idOrNull(doc.toAccountId),
    creditCardId: idOrNull(doc.creditCardId),
    category: doc.category,
    incomeSourceId: idOrNull(doc.incomeSourceId),
    investmentId: idOrNull(doc.investmentId),
  };
}

/** Loads one user's accounts, cards and live transactions, and derives balances. */
export async function loadLedger(userId: string) {
  const owner = new Types.ObjectId(userId);
  const [accounts, cards, transactions] = await Promise.all([
    Account.find({ userId: owner, deletedAt: null }).sort({ createdAt: 1 }).lean(),
    CreditCard.find({ userId: owner, deletedAt: null }).sort({ createdAt: 1 }).lean(),
    Transaction.find(
      { userId: owner, deletedAt: null },
      { type: 1, amountPaise: 1, date: 1, accountId: 1, toAccountId: 1, creditCardId: 1, category: 1, incomeSourceId: 1, investmentId: 1 },
    ).lean(),
  ]);

  const ledgerAccounts: LedgerAccount[] = accounts.map((a) => ({
    id: String(a._id),
    openingBalancePaise: a.openingBalancePaise,
    openingDate: a.openingDate,
  }));
  const ledgerCards: LedgerCard[] = cards.map((c) => ({
    id: String(c._id),
    openingOutstandingPaise: c.openingOutstandingPaise,
    openingDate: c.openingDate,
  }));
  const ledgerTransactions = transactions.map(toLedgerTransaction);
  const balances = computeBalances(ledgerAccounts, ledgerCards, ledgerTransactions);

  return { accounts, cards, transactions: ledgerTransactions, balances };
}
