import { describe, expect, it } from 'vitest';
import { accountInputSchema, idempotencyKey, transactionInputSchema } from './schemas.js';

const ID_A = 'a'.repeat(24);
const ID_B = 'b'.repeat(24);

describe('transactionInputSchema', () => {
  it('accepts a valid income, expense and transfer', () => {
    expect(
      transactionInputSchema.parse({ type: 'income', amountPaise: 5_500_000, date: '2026-12-02', accountId: ID_A, incomeSourceId: ID_B, category: 'salary' }),
    ).toMatchObject({ type: 'income', notes: '' });
    expect(
      transactionInputSchema.parse({ type: 'expense', amountPaise: 125_050, date: '2026-12-02', category: 'food', paymentMethod: 'upi', accountId: ID_A }),
    ).toMatchObject({ creditCardId: null, recurrence: null });
    expect(
      transactionInputSchema.parse({ type: 'transfer', amountPaise: 100, date: '2026-12-02', accountId: ID_A, toAccountId: ID_B }),
    ).toMatchObject({ type: 'transfer' });
  });

  it('rejects zero, negative, fractional and absurd amounts', () => {
    for (const amountPaise of [0, -100, 10.5, 1e15]) {
      const result = transactionInputSchema.safeParse({ type: 'transfer', amountPaise, date: '2026-12-02', accountId: ID_A, toAccountId: ID_B });
      expect(result.success, String(amountPaise)).toBe(false);
    }
  });

  it('requires a card (and no bank account) for credit-card expenses', () => {
    const base = { type: 'expense', amountPaise: 100, date: '2026-12-02', category: 'food', paymentMethod: 'credit_card' };
    expect(transactionInputSchema.safeParse(base).success).toBe(false);
    expect(transactionInputSchema.safeParse({ ...base, creditCardId: ID_A, accountId: ID_B }).success).toBe(false);
    expect(transactionInputSchema.safeParse({ ...base, creditCardId: ID_A }).success).toBe(true);
  });

  it('requires a bank account (and no card) for other payment methods', () => {
    const base = { type: 'expense', amountPaise: 100, date: '2026-12-02', category: 'food', paymentMethod: 'upi' };
    expect(transactionInputSchema.safeParse(base).success).toBe(false);
    expect(transactionInputSchema.safeParse({ ...base, accountId: ID_A, creditCardId: ID_B }).success).toBe(false);
  });

  it('rejects transfers to the same account and unknown types or categories', () => {
    expect(transactionInputSchema.safeParse({ type: 'transfer', amountPaise: 100, date: '2026-12-02', accountId: ID_A, toAccountId: ID_A }).success).toBe(false);
    expect(transactionInputSchema.safeParse({ type: 'refund', amountPaise: 100, date: '2026-12-02' }).success).toBe(false);
    expect(
      transactionInputSchema.safeParse({ type: 'expense', amountPaise: 100, date: '2026-12-02', category: 'yachts', paymentMethod: 'upi', accountId: ID_A }).success,
    ).toBe(false);
  });

  it('rejects impossible dates, malformed ids and over-long notes', () => {
    const base = { type: 'transfer', amountPaise: 100, accountId: ID_A, toAccountId: ID_B };
    expect(transactionInputSchema.safeParse({ ...base, date: '2026-02-30' }).success).toBe(false);
    expect(transactionInputSchema.safeParse({ ...base, date: '2026-12-02', accountId: 'x' }).success).toBe(false);
    expect(transactionInputSchema.safeParse({ ...base, date: '2026-12-02', notes: 'x'.repeat(501) }).success).toBe(false);
    expect(transactionInputSchema.safeParse({ ...base, date: '2026-12-02', accountId: { $ne: null } }).success).toBe(false);
  });

  it('limits recurring expenses to days that exist every month', () => {
    const base = { type: 'expense', amountPaise: 100, date: '2026-12-02', category: 'rent', paymentMethod: 'net_banking', accountId: ID_A };
    expect(transactionInputSchema.safeParse({ ...base, recurrence: { frequency: 'monthly', dayOfMonth: 5 } }).success).toBe(true);
    expect(transactionInputSchema.safeParse({ ...base, recurrence: { frequency: 'monthly', dayOfMonth: 31 } }).success).toBe(false);
  });
});

describe('other schemas', () => {
  it('validates idempotency keys', () => {
    expect(idempotencyKey.safeParse('3f2c1a9e-7b4d-4c1e-9a8b-1234567890ab').success).toBe(true);
    expect(idempotencyKey.safeParse('short').success).toBe(false);
    expect(idempotencyKey.safeParse('has spaces in it please').success).toBe(false);
  });

  it('validates new accounts', () => {
    expect(
      accountInputSchema.safeParse({ name: 'ICICI', bankName: 'ICICI Bank', accountType: 'savings', openingBalancePaise: 0, openingDate: '2026-12-01' }).success,
    ).toBe(true);
    expect(accountInputSchema.safeParse({ name: '', bankName: 'x', accountType: 'savings', openingBalancePaise: 0, openingDate: '2026-12-01' }).success).toBe(false);
  });
});
