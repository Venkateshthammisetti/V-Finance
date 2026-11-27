/**
 * Request schemas shared by the API (authoritative validation) and the client forms.
 * Imported via "@vfin/shared/schemas" so zod stays out of bundles that don't need it.
 */
import { z } from 'zod';
import {
  EXPENSE_CATEGORY_KEYS,
  INCOME_CATEGORY_KEYS,
  PAYMENT_METHOD_KEYS,
} from './categories.js';
import { isValidDateKey } from './time.js';

/** ₹1,000 crore — far above any personal transaction; catches typos with extra zeros. */
export const MAX_TRANSACTION_PAISE = 1_000_00_00_000_00;

export const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Invalid id');

export const amountPaise = z
  .number({ error: 'Enter an amount' })
  .int('Amount must be in whole paise')
  .positive('Amount must be greater than zero')
  .max(MAX_TRANSACTION_PAISE, 'Amount looks too large — check the number of zeros');

export const dateKey = z.string().refine(isValidDateKey, 'Enter a valid date');

const notes = z.string().trim().max(500, 'Notes can be up to 500 characters').optional().default('');

export const recurrenceSchema = z
  .object({
    frequency: z.literal('monthly'),
    dayOfMonth: z.number().int().min(1).max(28, 'Use a day from 1 to 28 so it exists every month'),
  })
  .nullable()
  .default(null);

const incomeInput = z.object({
  type: z.literal('income'),
  amountPaise,
  date: dateKey,
  accountId: objectId,
  incomeSourceId: objectId.nullable().default(null),
  category: z.enum(INCOME_CATEGORY_KEYS),
  notes,
});

const expenseInput = z
  .object({
    type: z.literal('expense'),
    amountPaise,
    date: dateKey,
    category: z.enum(EXPENSE_CATEGORY_KEYS),
    paymentMethod: z.enum(PAYMENT_METHOD_KEYS),
    accountId: objectId.nullable().default(null),
    creditCardId: objectId.nullable().default(null),
    recurrence: recurrenceSchema,
    notes,
  })
  .superRefine((value, ctx) => {
    if (value.paymentMethod === 'credit_card') {
      if (!value.creditCardId) ctx.addIssue({ code: 'custom', path: ['creditCardId'], message: 'Choose the card' });
      if (value.accountId) {
        ctx.addIssue({ code: 'custom', path: ['accountId'], message: 'A card payment does not use a bank account' });
      }
    } else {
      if (!value.accountId) ctx.addIssue({ code: 'custom', path: ['accountId'], message: 'Choose the account' });
      if (value.creditCardId) {
        ctx.addIssue({ code: 'custom', path: ['creditCardId'], message: 'Only card payments use a credit card' });
      }
    }
  });

const transferInput = z
  .object({
    type: z.literal('transfer'),
    amountPaise,
    date: dateKey,
    accountId: objectId,
    toAccountId: objectId,
    notes,
  })
  .refine((value) => value.accountId !== value.toAccountId, {
    path: ['toAccountId'],
    message: 'Choose a different account to transfer to',
  });

export const transactionInputSchema = z.discriminatedUnion('type', [incomeInput, expenseInput, transferInput]);
export type TransactionInput = z.infer<typeof transactionInputSchema>;
export type TransactionFormValues = z.input<typeof transactionInputSchema>;

export const transactionListQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM').optional(),
  type: z.enum(['income', 'expense', 'transfer']).optional(),
  accountId: objectId.optional(),
  creditCardId: objectId.optional(),
});

export const idempotencyKey = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, 'Idempotency-Key must be 16–64 URL-safe characters');

export const accountInputSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(80),
  bankName: z.string().trim().min(1, 'Enter the bank').max(80),
  accountType: z.enum(['salary', 'savings', 'current']),
  purpose: z.string().trim().max(200).optional().default(''),
  openingBalancePaise: z.number().int('Use whole paise').min(-MAX_TRANSACTION_PAISE).max(MAX_TRANSACTION_PAISE),
  openingDate: dateKey,
});
export type AccountInput = z.infer<typeof accountInputSchema>;

/** Opening balance and date are fixed once transactions depend on them, so they are not editable here. */
export const accountUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    bankName: z.string().trim().min(1).max(80),
    purpose: z.string().trim().max(200),
    isArchived: z.boolean(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');

/* ---------------------------------------------------------------- Phase 3 */

export const budgetLineSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]{1,40}$/, 'Use lowercase letters, numbers and _'),
  label: z.string().trim().min(1, 'Enter a name').max(80),
  kind: z.enum(['spend', 'invest', 'save', 'reserve', 'buffer']),
  plannedPaise: z.number().int('Use whole paise').min(0, 'Amount cannot be negative').max(MAX_TRANSACTION_PAISE),
  priority: z.number().int().min(0).max(1000),
  goalId: objectId.nullable().default(null),
});

export const budgetUpdateSchema = z
  .object({ lines: z.array(budgetLineSchema).min(1).max(30) })
  .superRefine(({ lines }, ctx) => {
    const keys = new Set<string>();
    lines.forEach((line, index) => {
      if (keys.has(line.key)) ctx.addIssue({ code: 'custom', path: ['lines', index, 'key'], message: 'Each line needs its own key' });
      keys.add(line.key);
      if (line.goalId && line.kind !== 'save') {
        ctx.addIssue({ code: 'custom', path: ['lines', index, 'goalId'], message: 'Only savings lines can fund a goal' });
      }
    });
    const goals = lines.map((l) => l.goalId).filter(Boolean);
    if (new Set(goals).size !== goals.length) ctx.addIssue({ code: 'custom', path: ['lines'], message: 'A goal can be funded by one line only' });
    if (!lines.some((l) => l.kind === 'spend')) ctx.addIssue({ code: 'custom', path: ['lines'], message: 'Keep a personal spending line' });
  });
export type BudgetUpdate = z.infer<typeof budgetUpdateSchema>;

const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');

export const goalInputSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(80),
  targetPaise: amountPaise,
  monthlyContributionPaise: z.number().int().min(0).max(MAX_TRANSACTION_PAISE),
  targetMonth: monthKeySchema.nullable().default(null),
});
export type GoalInputBody = z.infer<typeof goalInputSchema>;

export const contributionInputSchema = z.object({
  kind: z.enum(['contribution', 'withdrawal']).default('contribution'),
  amountPaise,
  date: dateKey,
  notes,
});
export type ContributionInput = z.infer<typeof contributionInputSchema>;

export const allocationConfirmSchema = z.object({
  month: monthKeySchema,
  lines: z
    .array(z.object({ key: z.string().regex(/^[a-z0-9_]{1,40}$/), amountPaise }))
    .min(1, 'Confirm at least one line')
    .max(30),
});
export type AllocationConfirm = z.infer<typeof allocationConfirmSchema>;
