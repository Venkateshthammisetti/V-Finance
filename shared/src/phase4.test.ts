import { describe, expect, it } from 'vitest';
import { computeCardBill } from './cards.js';
import { computeInvestmentPosition } from './investments.js';
import { type LedgerTransaction, computeBalances, computeMonthFlows, personalExpensesPaise } from './ledger.js';
import { rupees } from './money.js';
import { computeTaxReserve, financialYearOf } from './tax.js';

const base: Omit<LedgerTransaction, 'id' | 'type' | 'amountPaise'> = {
  date: '2026-12-10', accountId: null, toAccountId: null, creditCardId: null, category: 'other', incomeSourceId: null, investmentId: null,
};
const accounts = [{ id: 'hdfc', openingBalancePaise: rupees(42_851), openingDate: '2026-11-27' }];
const cards = [{ id: 'card', openingOutstandingPaise: rupees(25_000), openingDate: '2026-11-27' }];

describe('card payments and investment purchases in the ledger', () => {
  const txs: LedgerTransaction[] = [
    { ...base, id: '1', type: 'expense', amountPaise: rupees(3_000), creditCardId: 'card', category: 'shopping' },
    { ...base, id: '2', type: 'card_payment', amountPaise: rupees(25_000), accountId: 'hdfc', creditCardId: 'card', category: 'card_payment' },
    { ...base, id: '3', type: 'investment', amountPaise: rupees(7_000), accountId: 'hdfc', investmentId: 'mf', category: 'investment' },
    { ...base, id: '4', type: 'expense', amountPaise: rupees(10_000), accountId: 'hdfc', category: 'taxes' },
  ];

  it('moves money out of the bank and reduces the card bill', () => {
    const { accounts: a, cards: c } = computeBalances(accounts, cards, txs);
    expect(a.get('hdfc')?.balancePaise).toBe(rupees(42_851 - 25_000 - 7_000 - 10_000));
    expect(c.get('card')).toBe(rupees(3_000));
  });

  it('counts neither as income nor expense; card spending counts once, when charged', () => {
    const flows = computeMonthFlows(txs, '2026-12');
    expect(flows.expensesPaise).toBe(rupees(13_000)); // ₹3,000 shopping + ₹10,000 tax
    expect(flows.cardPaymentsPaise).toBe(rupees(25_000));
    expect(flows.investedPaise).toBe(rupees(7_000));
    expect(flows.investedByHolding).toEqual({ mf: rupees(7_000) });
  });

  it('keeps tax payments out of personal spending', () => {
    expect(personalExpensesPaise(computeMonthFlows(txs, '2026-12'))).toBe(rupees(3_000));
  });

  it('validates the shape of the new types', () => {
    const bad: LedgerTransaction[] = [
      { ...base, id: 'x', type: 'card_payment', amountPaise: 100, accountId: 'hdfc', creditCardId: null, category: 'card_payment' },
      { ...base, id: 'y', type: 'investment', amountPaise: 100, accountId: 'hdfc', category: 'investment' },
      { ...base, id: 'z', type: 'card_payment', amountPaise: 100, accountId: 'hdfc', creditCardId: 'nope', category: 'card_payment' },
    ];
    for (const t of bad) expect(() => computeBalances(accounts, cards, [t])).toThrow();
  });
});

describe('computeCardBill()', () => {
  const today = '2026-12-10';
  const statement = { outstandingPaise: rupees(28_000), creditLimitPaise: rupees(2_00_000), statementDate: '2026-12-01', statementBalancePaise: rupees(25_000), minimumDuePaise: rupees(1_250), dueDate: '2026-12-20' };

  it('without a statement, owes the whole outstanding', () => {
    expect(computeCardBill({ ...statement, statementDate: null, statementBalancePaise: null, minimumDuePaise: null, dueDate: null, paidSinceStatementPaise: 0 }, today)).toMatchObject({
      status: 'no_statement',
      amountDuePaise: rupees(28_000),
    });
  });

  it('is unpaid until payments are recorded, never assumed', () => {
    expect(computeCardBill({ ...statement, paidSinceStatementPaise: 0 }, today)).toMatchObject({ status: 'unpaid', amountDuePaise: rupees(25_000), minimumRemainingPaise: rupees(1_250) });
  });

  it('moves to minimum paid, then paid, as payments are recorded', () => {
    expect(computeCardBill({ ...statement, paidSinceStatementPaise: rupees(5_000) }, today).status).toBe('minimum_paid');
    expect(computeCardBill({ ...statement, paidSinceStatementPaise: rupees(25_000) }, today)).toMatchObject({ status: 'paid', amountDuePaise: 0 });
  });

  it('is overdue after the due date when not even the minimum is paid', () => {
    expect(computeCardBill({ ...statement, paidSinceStatementPaise: rupees(1_000) }, '2026-12-21').status).toBe('overdue');
  });

  it('reports utilisation of the credit limit', () => {
    expect(computeCardBill({ ...statement, paidSinceStatementPaise: 0 }, today).utilisationBp).toBe(1400);
  });
});

describe('computeInvestmentPosition()', () => {
  it('values a holding at its manual valuation plus later purchases', () => {
    const position = computeInvestmentPosition(
      null,
      [{ valuePaise: rupees(1_06_000), date: '2026-11-27' }],
      [{ amountPaise: rupees(7_000), date: '2026-12-05' }, { amountPaise: rupees(7_000), date: '2026-11-27' }],
    );
    expect(position.currentValuePaise).toBe(rupees(1_13_000)); // a same-day purchase without timestamps is in the valuation
    expect(position.investedPaise).toBeNull();
    expect(position.profitPaise).toBeNull();
  });

  it('computes profit and return when the invested amount is known', () => {
    const position = computeInvestmentPosition(
      rupees(90_000),
      [{ valuePaise: rupees(1_00_000), date: '2026-11-01' }, { valuePaise: rupees(1_10_000), date: '2026-12-01' }],
      [{ amountPaise: rupees(10_000), date: '2026-11-15' }],
    );
    expect(position).toMatchObject({ currentValuePaise: rupees(1_10_000), investedPaise: rupees(1_00_000), profitPaise: rupees(10_000), returnBp: 1000, lastValuedOn: '2026-12-01' });
  });

  it('adds a same-day purchase recorded after the valuation, but not one recorded before it', () => {
    const valuation = [{ valuePaise: rupees(1_00_000), date: '2026-11-27', recordedAt: '2026-11-27T10:00:00.000Z' }];
    expect(computeInvestmentPosition(null, valuation, [{ amountPaise: rupees(7_000), date: '2026-11-27', recordedAt: '2026-11-27T12:00:00.000Z' }]).currentValuePaise).toBe(rupees(1_07_000));
    expect(computeInvestmentPosition(null, valuation, [{ amountPaise: rupees(7_000), date: '2026-11-27', recordedAt: '2026-11-27T09:00:00.000Z' }]).currentValuePaise).toBe(rupees(1_00_000));
  });

  it('rejects holdings without a valuation', () => {
    expect(() => computeInvestmentPosition(0, [], [])).toThrow();
  });
});

describe('tax and business reserve', () => {
  it('finds the Indian financial year', () => {
    expect(financialYearOf({ year: 2026, month: 11, day: 27 })).toMatchObject({ label: 'FY 2026–27', startKey: '2026-04-01', endKey: '2027-03-31' });
    expect(financialYearOf({ year: 2027, month: 3, day: 31 }).startYear).toBe(2026);
    expect(financialYearOf({ year: 2027, month: 4, day: 1 }).startYear).toBe(2027);
  });

  it('estimates tax on academy profit and the reserve gap', () => {
    const result = computeTaxReserve({
      academyProfitPaise: rupees(6_00_000),
      estimatedRateBp: 1500,
      reserveSetAsidePaise: rupees(60_000),
      taxPaidPaise: rupees(20_000),
      operatingReserveTargetPaise: rupees(50_000),
    });
    expect(result).toEqual({
      estimatedTaxPaise: rupees(90_000),
      reserveBalancePaise: rupees(40_000),
      reserveGapPaise: rupees(30_000),
      distributableProfitPaise: rupees(4_60_000),
    });
  });

  it('never estimates tax on a loss and validates the rate', () => {
    expect(computeTaxReserve({ academyProfitPaise: rupees(-10_000), estimatedRateBp: 3000, reserveSetAsidePaise: 0, taxPaidPaise: 0, operatingReserveTargetPaise: 0 }).estimatedTaxPaise).toBe(0);
    expect(() => computeTaxReserve({ academyProfitPaise: 0, estimatedRateBp: 10_001, reserveSetAsidePaise: 0, taxPaidPaise: 0, operatingReserveTargetPaise: 0 })).toThrow(RangeError);
  });
});
