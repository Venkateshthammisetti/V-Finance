import { describe, expect, it } from 'vitest';
import {
  type LedgerTransaction,
  computeAcademyMonth,
  computeBalances,
  computeMonthFlows,
  personalExpensesPaise,
} from './ledger.js';
import { rupees } from './money.js';

const OPENING = '2026-11-27';
const accounts = [
  { id: 'hdfc', openingBalancePaise: rupees(42_851), openingDate: OPENING },
  { id: 'sbi', openingBalancePaise: rupees(1_18_041), openingDate: OPENING },
];
const cards = [{ id: 'card', openingOutstandingPaise: rupees(25_000), openingDate: OPENING }];

let seq = 0;
function tx(partial: Partial<LedgerTransaction> & Pick<LedgerTransaction, 'type' | 'amountPaise'>): LedgerTransaction {
  seq += 1;
  return {
    id: `t${seq}`,
    date: '2026-12-02',
    accountId: null,
    toAccountId: null,
    creditCardId: null,
    category: partial.type === 'transfer' ? 'transfer' : 'other',
    incomeSourceId: null,
    ...partial,
  };
}

describe('computeBalances()', () => {
  it('starts every account at its opening balance', () => {
    const { accounts: balances, cards: cardBalances } = computeBalances(accounts, cards, []);
    expect(balances.get('hdfc')?.balancePaise).toBe(rupees(42_851));
    expect(balances.get('sbi')?.balancePaise).toBe(rupees(1_18_041));
    expect(cardBalances.get('card')).toBe(rupees(25_000));
  });

  it('credits income and debits bank-paid expenses', () => {
    const { accounts: balances } = computeBalances(accounts, cards, [
      tx({ type: 'income', amountPaise: rupees(55_000), accountId: 'hdfc', category: 'salary', incomeSourceId: 'sap' }),
      tx({ type: 'expense', amountPaise: rupees(1_250.5), accountId: 'hdfc', category: 'food' }),
    ]);
    const hdfc = balances.get('hdfc')!;
    expect(hdfc.balancePaise).toBe(rupees(42_851) + rupees(55_000) - rupees(1_250.5));
    expect(hdfc.inflowPaise).toBe(rupees(55_000));
    expect(hdfc.outflowPaise).toBe(rupees(1_250.5));
  });

  it('moves money on transfer without changing the combined bank total', () => {
    const before = rupees(42_851) + rupees(1_18_041);
    const { accounts: balances } = computeBalances(accounts, cards, [
      tx({ type: 'transfer', amountPaise: rupees(20_000), accountId: 'sbi', toAccountId: 'hdfc' }),
    ]);
    expect(balances.get('sbi')?.balancePaise).toBe(rupees(98_041));
    expect(balances.get('hdfc')?.balancePaise).toBe(rupees(62_851));
    expect(balances.get('sbi')!.balancePaise + balances.get('hdfc')!.balancePaise).toBe(before);
  });

  it('adds card spending to the card outstanding, not to any bank account', () => {
    const { accounts: balances, cards: cardBalances } = computeBalances(accounts, cards, [
      tx({ type: 'expense', amountPaise: rupees(3_000), creditCardId: 'card', category: 'shopping' }),
    ]);
    expect(cardBalances.get('card')).toBe(rupees(28_000));
    expect(balances.get('hdfc')?.balancePaise).toBe(rupees(42_851));
    expect(balances.get('sbi')?.balancePaise).toBe(rupees(1_18_041));
  });

  it('does not apply transactions dated before the opening date (already in the opening balance)', () => {
    const { accounts: balances, cards: cardBalances } = computeBalances(accounts, cards, [
      tx({ type: 'income', amountPaise: rupees(55_000), accountId: 'hdfc', date: '2026-11-03', category: 'salary' }),
      tx({ type: 'expense', amountPaise: rupees(500), creditCardId: 'card', date: '2026-11-20', category: 'food' }),
      tx({ type: 'income', amountPaise: rupees(100), accountId: 'hdfc', date: OPENING, category: 'interest' }),
    ]);
    const hdfc = balances.get('hdfc')!;
    expect(hdfc.balancePaise).toBe(rupees(42_951)); // only the opening-day ₹100 applies
    expect(hdfc.preOpeningCount).toBe(1);
    expect(cardBalances.get('card')).toBe(rupees(25_000));
  });

  it('applies each side of a transfer against that account’s own opening date', () => {
    const staggered = [
      { id: 'hdfc', openingBalancePaise: 0, openingDate: '2026-12-01' },
      { id: 'sbi', openingBalancePaise: 0, openingDate: '2026-11-01' },
    ];
    const { accounts: balances } = computeBalances(staggered, [], [
      tx({ type: 'transfer', amountPaise: 100, accountId: 'sbi', toAccountId: 'hdfc', date: '2026-11-15' }),
    ]);
    expect(balances.get('sbi')?.balancePaise).toBe(-100);
    expect(balances.get('hdfc')?.balancePaise).toBe(0);
    expect(balances.get('hdfc')?.preOpeningCount).toBe(1);
  });

  it('rejects malformed transactions and unknown references', () => {
    const bad: LedgerTransaction[] = [
      tx({ type: 'income', amountPaise: 0, accountId: 'hdfc' }),
      tx({ type: 'income', amountPaise: 1.5, accountId: 'hdfc' }),
      tx({ type: 'expense', amountPaise: 100, accountId: 'hdfc', creditCardId: 'card' }),
      tx({ type: 'expense', amountPaise: 100 }),
      tx({ type: 'transfer', amountPaise: 100, accountId: 'hdfc', toAccountId: 'hdfc' }),
      tx({ type: 'transfer', amountPaise: 100, accountId: 'hdfc' }),
      tx({ type: 'income', amountPaise: 100, accountId: 'nope' }),
      tx({ type: 'expense', amountPaise: 100, creditCardId: 'nope' }),
    ];
    for (const t of bad) expect(() => computeBalances(accounts, cards, [t]), JSON.stringify(t)).toThrow();
  });
});

describe('computeMonthFlows()', () => {
  const transactions = [
    tx({ type: 'income', amountPaise: rupees(55_000), accountId: 'hdfc', category: 'salary', incomeSourceId: 'sap', date: '2026-12-02' }),
    tx({ type: 'income', amountPaise: rupees(40_000), accountId: 'sbi', category: 'academy_fees', incomeSourceId: 'academy', date: '2026-12-12' }),
    tx({ type: 'income', amountPaise: rupees(35_000), accountId: 'sbi', category: 'academy_fees', incomeSourceId: 'academy', date: '2026-12-18' }),
    tx({ type: 'income', amountPaise: rupees(410), accountId: 'sbi', category: 'interest', date: '2026-12-31' }),
    tx({ type: 'expense', amountPaise: rupees(12_000), accountId: 'sbi', category: 'teacher_payments', date: '2026-12-21' }),
    tx({ type: 'expense', amountPaise: rupees(3_500), accountId: 'sbi', category: 'academy_expenses', date: '2026-12-21' }),
    tx({ type: 'expense', amountPaise: rupees(15_000), accountId: 'hdfc', category: 'rent', date: '2026-12-05' }),
    tx({ type: 'expense', amountPaise: rupees(2_000), creditCardId: 'card', category: 'food', date: '2026-12-09' }),
    tx({ type: 'transfer', amountPaise: rupees(30_000), accountId: 'sbi', toAccountId: 'hdfc', date: '2026-12-22' }),
    tx({ type: 'expense', amountPaise: rupees(999), accountId: 'hdfc', category: 'food', date: '2027-01-01' }),
  ];
  const flows = computeMonthFlows(transactions, '2026-12');

  it('excludes transfers from income and expenses', () => {
    expect(flows.incomePaise).toBe(rupees(1_30_410));
    expect(flows.expensesPaise).toBe(rupees(32_500));
    expect(flows.transfersPaise).toBe(rupees(30_000));
  });

  it('counts card spending as an expense in the month it was charged', () => {
    expect(flows.expensesByCategory.food).toBe(rupees(2_000));
  });

  it('only includes the requested month', () => {
    expect(computeMonthFlows(transactions, '2027-01').expensesPaise).toBe(rupees(999));
  });

  it('groups income by source and unlinked income by category', () => {
    expect(flows.incomeBySource).toEqual({ sap: rupees(55_000), academy: rupees(75_000) });
    expect(flows.otherIncomeByCategory).toEqual({ interest: rupees(410) });
  });

  it('computes academy profit from collected fees minus academy costs', () => {
    expect(computeAcademyMonth(flows, 'academy')).toEqual({
      collectedPaise: rupees(75_000),
      operatingExpensesPaise: rupees(3_500),
      teacherPaymentsPaise: rupees(12_000),
      profitPaise: rupees(59_500),
    });
    expect(computeAcademyMonth(flows, null).collectedPaise).toBe(0);
  });

  it('separates personal spending from academy costs', () => {
    expect(personalExpensesPaise(flows)).toBe(rupees(17_000));
  });

  it('allows a negative academy profit', () => {
    const lossFlows = computeMonthFlows(
      [tx({ type: 'expense', amountPaise: rupees(5_000), accountId: 'sbi', category: 'teacher_payments' })],
      '2026-12',
    );
    expect(computeAcademyMonth(lossFlows, 'academy').profitPaise).toBe(rupees(-5_000));
  });
});
