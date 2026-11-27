/**
 * Ledger rules. Balances are derived, never stored:
 *
 *   account balance  = opening balance
 *                    + income into the account
 *                    − bank-paid expenses from the account
 *                    − transfers out + transfers in
 *                    − card bill payments − investment purchases
 *   card outstanding = opening outstanding + expenses charged to the card − bill payments
 *
 * Only transactions dated ON OR AFTER an account's opening date move its balance —
 * the opening balance is a snapshot that already includes everything before it.
 * Earlier transactions still count in monthly income/expense reports.
 *
 * Transfers between the user's own accounts, card bill payments and investment purchases
 * are never income or expense: they move money the user already has.
 */
import {
  ACADEMY_EXPENSE_CATEGORIES,
  type ExpenseCategory,
  TAX_EXPENSE_CATEGORIES,
  type TransactionType,
} from './categories.js';
import { type Paise, assertPaise } from './money.js';
import { type DateKey, monthKeyOfDate } from './time.js';

export interface LedgerTransaction {
  id: string;
  type: TransactionType;
  amountPaise: Paise;
  date: DateKey;
  /** income: credited account; expense: debited bank account (null when charged to a card); transfer: source. */
  accountId: string | null;
  /** transfer destination */
  toAccountId: string | null;
  /** expense charged to a credit card, or the card a bill payment settles */
  creditCardId: string | null;
  /** investment purchase: the holding bought into */
  investmentId?: string | null;
  category: string;
  incomeSourceId: string | null;
}

export interface LedgerAccount {
  id: string;
  openingBalancePaise: Paise;
  openingDate: DateKey;
}

export interface LedgerCard {
  id: string;
  openingOutstandingPaise: Paise;
  openingDate: DateKey;
}

export interface AccountBalanceResult {
  balancePaise: Paise;
  inflowPaise: Paise;
  outflowPaise: Paise;
  /** Transactions dated before the opening date: reported, but not applied to the balance. */
  preOpeningCount: number;
}

export interface LedgerBalances {
  accounts: Map<string, AccountBalanceResult>;
  cards: Map<string, Paise>;
}

export function assertValidTransaction(t: LedgerTransaction): void {
  assertPaise(t.amountPaise, 'transaction amount');
  if (t.amountPaise <= 0) throw new RangeError('Transaction amount must be greater than zero');
  switch (t.type) {
    case 'income':
      if (!t.accountId || t.toAccountId || t.creditCardId) {
        throw new Error('Income must be credited to exactly one bank account');
      }
      break;
    case 'expense':
      if (Boolean(t.accountId) === Boolean(t.creditCardId) || t.toAccountId) {
        throw new Error('An expense is paid from either one bank account or one credit card');
      }
      break;
    case 'transfer':
      if (!t.accountId || !t.toAccountId || t.creditCardId) {
        throw new Error('A transfer needs a source and a destination account');
      }
      if (t.accountId === t.toAccountId) throw new Error('A transfer needs two different accounts');
      break;
    case 'card_payment':
      if (!t.accountId || !t.creditCardId || t.toAccountId) {
        throw new Error('A card payment goes from one bank account to one credit card');
      }
      break;
    case 'investment':
      if (!t.accountId || !t.investmentId || t.toAccountId || t.creditCardId) {
        throw new Error('An investment purchase goes from one bank account into one holding');
      }
      break;
    default:
      throw new Error(`Unknown transaction type ${String((t as { type: unknown }).type)}`);
  }
}

export function computeBalances(
  accounts: readonly LedgerAccount[],
  cards: readonly LedgerCard[],
  transactions: readonly LedgerTransaction[],
): LedgerBalances {
  const accountState = new Map<string, AccountBalanceResult & { openingDate: DateKey }>();
  for (const account of accounts) {
    assertPaise(account.openingBalancePaise, 'opening balance');
    accountState.set(account.id, {
      balancePaise: account.openingBalancePaise,
      inflowPaise: 0,
      outflowPaise: 0,
      preOpeningCount: 0,
      openingDate: account.openingDate,
    });
  }
  const cardState = new Map<string, { outstanding: Paise; openingDate: DateKey }>();
  for (const card of cards) {
    assertPaise(card.openingOutstandingPaise, 'opening card outstanding');
    cardState.set(card.id, { outstanding: card.openingOutstandingPaise, openingDate: card.openingDate });
  }

  const account = (id: string) => {
    const state = accountState.get(id);
    if (!state) throw new Error(`Transaction references unknown account ${id}`);
    return state;
  };

  const card = (id: string) => {
    const state = cardState.get(id);
    if (!state) throw new Error(`Transaction references unknown credit card ${id}`);
    return state;
  };

  const credit = (id: string, amount: Paise, date: DateKey) => {
    const state = account(id);
    if (date < state.openingDate) {
      state.preOpeningCount += 1;
      return;
    }
    state.balancePaise += amount;
    state.inflowPaise += amount;
  };
  const debit = (id: string, amount: Paise, date: DateKey) => {
    const state = account(id);
    if (date < state.openingDate) {
      state.preOpeningCount += 1;
      return;
    }
    state.balancePaise -= amount;
    state.outflowPaise += amount;
  };

  for (const t of transactions) {
    assertValidTransaction(t);
    switch (t.type) {
      case 'income':
        credit(t.accountId!, t.amountPaise, t.date);
        break;
      case 'transfer':
        debit(t.accountId!, t.amountPaise, t.date);
        credit(t.toAccountId!, t.amountPaise, t.date);
        break;
      case 'expense':
        if (t.accountId) {
          debit(t.accountId, t.amountPaise, t.date);
        } else {
          const charged = card(t.creditCardId!);
          if (t.date >= charged.openingDate) charged.outstanding += t.amountPaise;
        }
        break;
      case 'card_payment': {
        debit(t.accountId!, t.amountPaise, t.date);
        const paid = card(t.creditCardId!);
        if (t.date >= paid.openingDate) paid.outstanding -= t.amountPaise;
        break;
      }
      case 'investment':
        debit(t.accountId!, t.amountPaise, t.date);
        break;
    }
  }

  return {
    accounts: new Map(
      [...accountState].map(([id, { openingDate: _openingDate, ...result }]) => [id, result]),
    ),
    cards: new Map([...cardState].map(([id, state]) => [id, state.outstanding])),
  };
}

export interface MonthFlows {
  monthKey: string;
  incomePaise: Paise;
  expensesPaise: Paise;
  /** Moved between own accounts — shown for information, excluded from income and expenses. */
  transfersPaise: Paise;
  /** Card bills paid from bank accounts (the spending itself was counted when charged). */
  cardPaymentsPaise: Paise;
  /** Money moved from bank accounts into investments. */
  investedPaise: Paise;
  investedByHolding: Partial<Record<string, Paise>>;
  expensesByCategory: Partial<Record<string, Paise>>;
  incomeBySource: Partial<Record<string, Paise>>;
  /** Income with no linked source, by category. */
  otherIncomeByCategory: Partial<Record<string, Paise>>;
}

export function computeMonthFlows(transactions: readonly LedgerTransaction[], monthKey: string): MonthFlows {
  const flows: MonthFlows = {
    monthKey,
    incomePaise: 0,
    expensesPaise: 0,
    transfersPaise: 0,
    cardPaymentsPaise: 0,
    investedPaise: 0,
    investedByHolding: {},
    expensesByCategory: {},
    incomeBySource: {},
    otherIncomeByCategory: {},
  };
  const add = (bucket: Partial<Record<string, Paise>>, key: string, amount: Paise) => {
    bucket[key] = (bucket[key] ?? 0) + amount;
  };

  for (const t of transactions) {
    if (monthKeyOfDate(t.date) !== monthKey) continue;
    assertValidTransaction(t);
    switch (t.type) {
      case 'income':
        flows.incomePaise += t.amountPaise;
        if (t.incomeSourceId) add(flows.incomeBySource, t.incomeSourceId, t.amountPaise);
        else add(flows.otherIncomeByCategory, t.category, t.amountPaise);
        break;
      case 'expense':
        flows.expensesPaise += t.amountPaise;
        add(flows.expensesByCategory, t.category, t.amountPaise);
        break;
      case 'transfer':
        flows.transfersPaise += t.amountPaise;
        break;
      case 'card_payment':
        flows.cardPaymentsPaise += t.amountPaise;
        break;
      case 'investment':
        flows.investedPaise += t.amountPaise;
        add(flows.investedByHolding, t.investmentId!, t.amountPaise);
        break;
    }
  }
  return flows;
}

export interface AcademyMonth {
  /** Parent fees actually received. */
  collectedPaise: Paise;
  operatingExpensesPaise: Paise;
  teacherPaymentsPaise: Paise;
  /** collected − operating expenses − teacher payments. Can be negative. */
  profitPaise: Paise;
}

export function computeAcademyMonth(flows: MonthFlows, academySourceId: string | null): AcademyMonth {
  const collectedPaise = academySourceId ? (flows.incomeBySource[academySourceId] ?? 0) : 0;
  const expense = (category: ExpenseCategory) => flows.expensesByCategory[category] ?? 0;
  const operatingExpensesPaise = expense('academy_expenses');
  const teacherPaymentsPaise = expense('teacher_payments');
  return {
    collectedPaise,
    operatingExpensesPaise,
    teacherPaymentsPaise,
    profitPaise: collectedPaise - operatingExpensesPaise - teacherPaymentsPaise,
  };
}

/** Personal spending = all expenses except academy costs and tax payments. */
export function personalExpensesPaise(flows: MonthFlows): Paise {
  return Object.entries(flows.expensesByCategory).reduce(
    (sum, [category, amount]) =>
      ACADEMY_EXPENSE_CATEGORIES.includes(category as ExpenseCategory) ||
      TAX_EXPENSE_CATEGORIES.includes(category as ExpenseCategory)
        ? sum
        : sum + (amount ?? 0),
    0,
  );
}
