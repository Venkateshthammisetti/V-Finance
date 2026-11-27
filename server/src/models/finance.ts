/**
 * Financial collections. Every document carries userId; services must filter by it on every query.
 * Balances and outstanding amounts are never stored — they are derived from the ledger.
 */
import {
  CARD_PAYMENT_CATEGORY,
  EXPENSE_CATEGORY_KEYS,
  INCOME_CATEGORY_KEYS,
  INVESTMENT_CATEGORY,
  PAYMENT_METHOD_KEYS,
  TRANSFER_CATEGORY,
} from '@vfin/shared';
import { type InferSchemaType, Schema, model } from 'mongoose';
import { dateKeyField, paise, paiseOrNull, schemaOptions, softDeleteField, userIdField } from './common.js';

const objectIdOrNull = (ref: string) => ({ type: Schema.Types.ObjectId, ref, default: null });

/* ---------------------------------------------------------------- Account */

const accountSchema = new Schema(
  {
    userId: userIdField,
    name: { type: String, required: true, trim: true, maxlength: 80 },
    bankName: { type: String, required: true, trim: true, maxlength: 80 },
    accountType: { type: String, enum: ['salary', 'savings', 'current'], required: true },
    purpose: { type: String, default: '', trim: true, maxlength: 200 },
    openingBalancePaise: paise(),
    /** Balance is the opening balance plus transactions dated on or after this IST day. */
    openingDate: { ...dateKeyField, immutable: true },
    isArchived: { type: Boolean, default: false },
    deletedAt: softDeleteField,
  },
  schemaOptions,
);
accountSchema.index({ userId: 1, deletedAt: 1 });

export const Account = model('Account', accountSchema);
export type AccountDoc = InferSchemaType<typeof accountSchema>;

/* ------------------------------------------------------------- CreditCard */

const creditCardSchema = new Schema(
  {
    userId: userIdField,
    name: { type: String, required: true, trim: true, maxlength: 80 },
    bankName: { type: String, default: null, trim: true, maxlength: 80 },
    creditLimitPaise: paiseOrNull({ min: 0 }),
    openingOutstandingPaise: paise({ min: 0 }),
    openingDate: { ...dateKeyField, immutable: true },
    billingDay: { type: Number, min: 1, max: 31, default: null },
    /** Latest statement entered by the user. Paid status comes only from recorded payments. */
    statementDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null },
    statementBalancePaise: paiseOrNull({ min: 0 }),
    dueDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null },
    minimumDuePaise: paiseOrNull({ min: 0 }),
    deletedAt: softDeleteField,
  },
  schemaOptions,
);
export const CreditCard = model('CreditCard', creditCardSchema);

/* ----------------------------------------------------------- IncomeSource */

const incomeSourceSchema = new Schema(
  {
    userId: userIdField,
    name: { type: String, required: true, trim: true, maxlength: 80 },
    kind: { type: String, enum: ['salary', 'business'], required: true },
    expectedMonthlyPaise: paise({ min: 0 }),
    expectedBasis: { type: String, enum: ['in_hand', 'net_profit'], required: true },
    windowFromDay: { type: Number, min: 1, max: 31, required: true },
    windowToDay: { type: Number, min: 1, max: 31, required: true },
    receivingAccountId: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
    isActive: { type: Boolean, default: true },
    deletedAt: softDeleteField,
  },
  schemaOptions,
);
export const IncomeSource = model('IncomeSource', incomeSourceSchema);

/* ------------------------------------------------------------- Investment */

const investmentSchema = new Schema(
  {
    userId: userIdField,
    name: { type: String, required: true, trim: true, maxlength: 80 },
    assetClass: {
      type: String,
      enum: ['mutual_fund', 'stock', 'gold', 'fixed_deposit', 'other_investment'],
      required: true,
    },
    investedPaise: paiseOrNull({ min: 0 }),
    currentValuePaise: paise({ min: 0 }),
    valuedOn: dateKeyField,
    monthlySipPaise: paiseOrNull({ min: 0 }),
    sipDay: { type: Number, min: 1, max: 28, default: null },
    /** Budget line this holding fulfils (e.g. mf_sip), so purchases count towards that line. */
    budgetLineKey: { type: String, default: null, maxlength: 40 },
    gold: {
      type: new Schema(
        {
          weightMg: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
          purity: { type: String, enum: ['24K', '22K', '18K'], required: true },
          pricePerGramPaise: paise({ min: 0 }),
        },
        { _id: false },
      ),
      default: null,
    },
    deletedAt: softDeleteField,
  },
  schemaOptions,
);
export const Investment = model('Investment', investmentSchema);

/* ---------------------------------------------------------- FinancialGoal */

const goalSchema = new Schema(
  {
    userId: userIdField,
    key: { type: String, default: null, maxlength: 40 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    targetPaise: paise({ min: 1 }),
    monthlyContributionPaise: paise({ min: 0 }),
    /** "YYYY-MM" */
    targetMonth: { type: String, match: /^\d{4}-\d{2}$/, default: null },
    deletedAt: softDeleteField,
  },
  schemaOptions,
);
export const FinancialGoal = model('FinancialGoal', goalSchema);

/* ----------------------------------------------------------------- Budget */

const budgetSchema = new Schema(
  {
    userId: { ...userIdField, unique: true },
    lines: [
      new Schema(
        {
          key: { type: String, required: true, maxlength: 40 },
          label: { type: String, required: true, maxlength: 80 },
          kind: { type: String, enum: ['spend', 'invest', 'save', 'reserve', 'buffer'], required: true },
          plannedPaise: paise({ min: 0 }),
          /** Allocation order; null on budgets created before priorities existed (defaults apply). */
          priority: { type: Number, default: null, min: 0, max: 1000 },
          goalId: objectIdOrNull('FinancialGoal'),
        },
        { _id: false },
      ),
    ],
  },
  schemaOptions,
);
export const Budget = model('Budget', budgetSchema);

/* ------------------------------------------------------------ Transaction */

const transactionSchema = new Schema(
  {
    userId: userIdField,
    type: { type: String, enum: ['income', 'expense', 'transfer', 'card_payment', 'investment'], required: true },
    amountPaise: paise({ min: 1 }),
    /** IST calendar day */
    date: dateKeyField,
    /** "YYYY-MM", derived from date, for monthly queries */
    monthKey: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    /** UTC instant of IST midnight on `date` */
    occurredAt: { type: Date, required: true },
    accountId: objectIdOrNull('Account'),
    toAccountId: objectIdOrNull('Account'),
    creditCardId: objectIdOrNull('CreditCard'),
    incomeSourceId: objectIdOrNull('IncomeSource'),
    investmentId: objectIdOrNull('Investment'),
    category: {
      type: String,
      required: true,
      enum: [...EXPENSE_CATEGORY_KEYS, ...INCOME_CATEGORY_KEYS, TRANSFER_CATEGORY, CARD_PAYMENT_CATEGORY, INVESTMENT_CATEGORY],
    },
    paymentMethod: { type: String, enum: [...PAYMENT_METHOD_KEYS, null], default: null },
    recurrence: {
      type: new Schema(
        {
          frequency: { type: String, enum: ['monthly'], required: true },
          dayOfMonth: { type: Number, min: 1, max: 28, required: true },
        },
        { _id: false },
      ),
      default: null,
    },
    notes: { type: String, default: '', maxlength: 500 },
    /** Client-generated Idempotency-Key; a retried request returns the original record. */
    clientRequestId: { type: String, default: undefined, maxlength: 64 },
    requestHash: { type: String, default: undefined, maxlength: 64 },
    deletedAt: softDeleteField,
  },
  schemaOptions,
);
transactionSchema.index({ userId: 1, monthKey: 1, date: -1 });
transactionSchema.index({ userId: 1, accountId: 1, date: -1 });
transactionSchema.index({ userId: 1, toAccountId: 1, date: -1 });
transactionSchema.index(
  { userId: 1, clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } },
);
export const Transaction = model('Transaction', transactionSchema);
export type TransactionDoc = InferSchemaType<typeof transactionSchema>;

/* --------------------------------------------------------------- AuditLog */

const auditLogSchema = new Schema(
  {
    userId: userIdField,
    entity: {
      type: String,
      required: true,
      enum: ['account', 'transaction', 'profile', 'budget', 'goal', 'contribution', 'allocation', 'credit_card', 'investment', 'tax_settings'],
    },
    entityId: { type: Schema.Types.ObjectId, default: null },
    action: { type: String, required: true, enum: ['create', 'update', 'delete', 'seed', 'confirm'] },
    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
auditLogSchema.index({ userId: 1, entity: 1, entityId: 1, createdAt: -1 });
export const AuditLog = model('AuditLog', auditLogSchema);

/* ------------------------------------------------------- GoalContribution */

const goalContributionSchema = new Schema(
  {
    userId: userIdField,
    goalId: { type: Schema.Types.ObjectId, ref: 'FinancialGoal', required: true },
    /** A withdrawal reduces the goal (e.g. using the emergency fund). */
    kind: { type: String, enum: ['contribution', 'withdrawal'], required: true },
    amountPaise: paise({ min: 1 }),
    date: dateKeyField,
    monthKey: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    source: { type: String, enum: ['manual', 'allocation'], required: true },
    allocationId: { type: Schema.Types.ObjectId, ref: 'Allocation', default: null },
    notes: { type: String, default: '', maxlength: 500 },
    clientRequestId: { type: String, default: undefined, maxlength: 64 },
    deletedAt: softDeleteField,
  },
  schemaOptions,
);
goalContributionSchema.index({ userId: 1, goalId: 1, date: -1 });
goalContributionSchema.index(
  { userId: 1, clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } },
);
export const GoalContribution = model('GoalContribution', goalContributionSchema);

/* ------------------------------------------------------------- Allocation */

/**
 * A confirmed allocation line: money the user decided to set aside this month.
 * It records a decision — it never moves money between real accounts.
 */
const allocationSchema = new Schema(
  {
    userId: userIdField,
    monthKey: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    date: dateKeyField,
    lineKey: { type: String, required: true, maxlength: 40 },
    lineKind: { type: String, enum: ['invest', 'save', 'reserve'], required: true },
    label: { type: String, required: true, maxlength: 80 },
    amountPaise: paise({ min: 1 }),
    goalId: objectIdOrNull('FinancialGoal'),
    /** Idempotency-Key of the confirmation request that created this line. */
    batchKey: { type: String, required: true, maxlength: 64 },
    deletedAt: softDeleteField,
  },
  schemaOptions,
);
allocationSchema.index({ userId: 1, monthKey: 1 });
allocationSchema.index({ userId: 1, batchKey: 1, lineKey: 1 }, { unique: true });
export const Allocation = model('Allocation', allocationSchema);

/* ---------------------------------------------------- InvestmentValuation */

/** Manual valuation history. The latest one, plus later purchases, is the current value. */
const investmentValuationSchema = new Schema(
  {
    userId: userIdField,
    investmentId: { type: Schema.Types.ObjectId, ref: 'Investment', required: true },
    valuePaise: paise({ min: 0 }),
    date: dateKeyField,
    source: { type: String, enum: ['opening', 'manual'], required: true },
    gold: {
      type: new Schema(
        {
          weightMg: { type: Number, required: true, min: 0 },
          purity: { type: String, enum: ['24K', '22K', '18K'], required: true },
          pricePerGramPaise: paise({ min: 0 }),
        },
        { _id: false },
      ),
      default: null,
    },
  },
  schemaOptions,
);
investmentValuationSchema.index({ userId: 1, investmentId: 1, date: -1 });
export const InvestmentValuation = model('InvestmentValuation', investmentValuationSchema);

/* ------------------------------------------------ MonthlyFinancialSummary */

/**
 * Month-end snapshot written when a closed month is reported. It records what the
 * figures were at that time; reports still recompute from the ledger, so a later
 * correction to an old transaction shows up and the snapshot is refreshed.
 */
const monthlySummarySchema = new Schema(
  {
    userId: userIdField,
    monthKey: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    incomePaise: paise(),
    expensesPaise: paise(),
    savingsPaise: paise(),
    academyProfitPaise: paise(),
    investedPaise: paise(),
    netWorthPaise: paiseOrNull(),
    computedAt: { type: Date, required: true },
  },
  schemaOptions,
);
monthlySummarySchema.index({ userId: 1, monthKey: 1 }, { unique: true });
export const MonthlyFinancialSummary = model('MonthlyFinancialSummary', monthlySummarySchema);

/* --------------------------------------------------------------- Reminder */

/**
 * Custom reminders, plus dismissals of system reminders (card due dates, SIPs, income
 * windows, allocation day), keyed by occurrence so a dismissal hides only that one.
 */
const reminderSchema = new Schema(
  {
    userId: userIdField,
    kind: { type: String, enum: ['custom', 'dismissal'], required: true },
    title: { type: String, maxlength: 120, default: null },
    date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null },
    amountPaise: paiseOrNull({ min: 0 }),
    repeatMonthly: { type: Boolean, default: false },
    notes: { type: String, default: '', maxlength: 500 },
    /** For dismissals: the occurrence key of the system reminder being dismissed. */
    occurrenceKey: { type: String, default: null, maxlength: 120 },
    deletedAt: softDeleteField,
  },
  schemaOptions,
);
reminderSchema.index({ userId: 1, kind: 1, deletedAt: 1 });
reminderSchema.index(
  { userId: 1, occurrenceKey: 1 },
  { unique: true, partialFilterExpression: { kind: 'dismissal' } },
);
export const Reminder = model('Reminder', reminderSchema);
