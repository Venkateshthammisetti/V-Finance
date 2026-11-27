/**
 * Transaction vocabulary. Keys are stored in the database; labels are for display.
 * Order here is the order shown in pickers.
 */

export type TransactionType = 'income' | 'expense' | 'transfer' | 'card_payment' | 'investment';

export const EXPENSE_CATEGORIES = [
  { key: 'food', label: 'Food', scope: 'personal' },
  { key: 'shopping', label: 'Shopping', scope: 'personal' },
  { key: 'travel', label: 'Travel', scope: 'personal' },
  { key: 'fuel', label: 'Fuel', scope: 'personal' },
  { key: 'rent', label: 'Rent', scope: 'personal' },
  { key: 'utilities', label: 'Utilities', scope: 'personal' },
  { key: 'medical', label: 'Medical', scope: 'personal' },
  { key: 'family', label: 'Family', scope: 'personal' },
  { key: 'entertainment', label: 'Entertainment', scope: 'personal' },
  { key: 'academy_expenses', label: 'Academy expenses', scope: 'academy' },
  { key: 'teacher_payments', label: 'Teacher payments', scope: 'academy' },
  { key: 'taxes', label: 'Tax payments', scope: 'tax' },
  { key: 'other', label: 'Other', scope: 'personal' },
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]['key'];
export const EXPENSE_CATEGORY_KEYS = EXPENSE_CATEGORIES.map((c) => c.key) as [ExpenseCategory, ...ExpenseCategory[]];

/** Academy costs reduce academy profit; tax payments draw down the tax reserve; everything else is personal spending. */
export const ACADEMY_EXPENSE_CATEGORIES: readonly ExpenseCategory[] = ['academy_expenses', 'teacher_payments'];
export const TAX_EXPENSE_CATEGORIES: readonly ExpenseCategory[] = ['taxes'];

export const INCOME_CATEGORIES = [
  { key: 'salary', label: 'Salary' },
  { key: 'academy_fees', label: 'Academy fees' },
  { key: 'interest', label: 'Interest' },
  { key: 'refund', label: 'Refund' },
  { key: 'gift', label: 'Gift' },
  { key: 'other_income', label: 'Other income' },
] as const;

export type IncomeCategory = (typeof INCOME_CATEGORIES)[number]['key'];
export const INCOME_CATEGORY_KEYS = INCOME_CATEGORIES.map((c) => c.key) as [IncomeCategory, ...IncomeCategory[]];

export const TRANSFER_CATEGORY = 'transfer' as const;
/** Paying a credit-card bill from a bank account. Not an expense: the spending was counted when charged. */
export const CARD_PAYMENT_CATEGORY = 'card_payment' as const;
/** Buying into an investment from a bank account. Not an expense: the money changes form. */
export const INVESTMENT_CATEGORY = 'investment' as const;

export const PAYMENT_METHODS = [
  { key: 'upi', label: 'UPI' },
  { key: 'debit_card', label: 'Debit card' },
  { key: 'credit_card', label: 'Credit card' },
  { key: 'net_banking', label: 'Net banking' },
  { key: 'auto_debit', label: 'Auto-debit' },
  { key: 'cash', label: 'Cash' },
  { key: 'cheque', label: 'Cheque' },
  { key: 'other', label: 'Other' },
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]['key'];
export const PAYMENT_METHOD_KEYS = PAYMENT_METHODS.map((m) => m.key) as [PaymentMethod, ...PaymentMethod[]];

export type TransactionCategory =
  | ExpenseCategory
  | IncomeCategory
  | typeof TRANSFER_CATEGORY
  | typeof CARD_PAYMENT_CATEGORY
  | typeof INVESTMENT_CATEGORY;

const LABELS: Record<string, string> = Object.fromEntries([
  ...EXPENSE_CATEGORIES.map((c) => [c.key, c.label]),
  ...INCOME_CATEGORIES.map((c) => [c.key, c.label]),
  [TRANSFER_CATEGORY, 'Transfer'],
  [CARD_PAYMENT_CATEGORY, 'Card bill payment'],
  [INVESTMENT_CATEGORY, 'Investment'],
]);

export function categoryLabel(key: string): string {
  return LABELS[key] ?? key;
}

export function paymentMethodLabel(key: string): string {
  return PAYMENT_METHODS.find((m) => m.key === key)?.label ?? key;
}
