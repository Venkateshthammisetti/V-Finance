import { describe, expect, it } from 'vitest';
import { type LedgerTransaction } from './ledger.js';
import { rupees } from './money.js';
import { type LedgerSnapshotInput, buildMonthlyReport, netWorthAt, totalReport } from './reports.js';

const tx = (t: Partial<LedgerTransaction> & Pick<LedgerTransaction, 'id' | 'type' | 'amountPaise' | 'date'>): LedgerTransaction => ({
  accountId: null, toAccountId: null, creditCardId: null, category: 'other', incomeSourceId: null, investmentId: null, ...t,
});

const input: LedgerSnapshotInput & { academySourceId: string } = {
  academySourceId: 'academy',
  accounts: [
    { id: 'hdfc', openingBalancePaise: rupees(42_851), openingDate: '2026-11-27' },
    { id: 'sbi', openingBalancePaise: rupees(1_18_041), openingDate: '2026-11-27' },
  ],
  cards: [{ id: 'card', openingOutstandingPaise: rupees(25_000), openingDate: '2026-11-27' }],
  holdings: [
    { id: 'mf', assetClass: 'mutual_fund', openingInvestedPaise: null, valuations: [{ valuePaise: rupees(1_06_000), date: '2026-11-27' }, { valuePaise: rupees(1_20_000), date: '2027-01-15' }], purchases: [{ amountPaise: rupees(7_000), date: '2026-12-05' }] },
    { id: 'gold', assetClass: 'gold', openingInvestedPaise: null, valuations: [{ valuePaise: rupees(3_79_500), date: '2026-11-27' }], purchases: [] },
    { id: 'stocks', assetClass: 'stock', openingInvestedPaise: null, valuations: [{ valuePaise: rupees(27_000), date: '2026-11-27' }], purchases: [] },
  ],
  transactions: [
    tx({ id: '1', type: 'income', amountPaise: rupees(55_000), date: '2026-12-02', accountId: 'hdfc', category: 'salary', incomeSourceId: 'sap' }),
    tx({ id: '2', type: 'income', amountPaise: rupees(75_000), date: '2026-12-15', accountId: 'sbi', category: 'academy_fees', incomeSourceId: 'academy' }),
    tx({ id: '3', type: 'expense', amountPaise: rupees(15_500), date: '2026-12-20', accountId: 'sbi', category: 'teacher_payments' }),
    tx({ id: '4', type: 'expense', amountPaise: rupees(20_000), date: '2026-12-10', accountId: 'hdfc', category: 'rent' }),
    tx({ id: '5', type: 'investment', amountPaise: rupees(7_000), date: '2026-12-05', accountId: 'hdfc', investmentId: 'mf', category: 'investment' }),
    tx({ id: '6', type: 'card_payment', amountPaise: rupees(25_000), date: '2026-12-22', accountId: 'hdfc', creditCardId: 'card', category: 'card_payment' }),
    tx({ id: '7', type: 'income', amountPaise: rupees(55_000), date: '2026-11-03', accountId: 'hdfc', category: 'salary', incomeSourceId: 'sap' }),
  ],
};

describe('netWorthAt()', () => {
  it('is unknown before the opening figures', () => {
    expect(netWorthAt(input, '2026-11-26')).toBeNull();
  });

  it('equals the opening net worth on the opening day (pre-opening income is already inside it)', () => {
    expect(netWorthAt(input, '2026-11-27')?.netWorthPaise).toBe(rupees(6_48_392));
  });

  it('moves with income and spending, but not with SIP purchases or card payments', () => {
    // + 55,000 + 75,000 − 15,500 − 20,000 = +94,500; SIP and card payment are neutral
    expect(netWorthAt(input, '2026-12-31')).toEqual({
      bankPaise: rupees(1_60_892 + 55_000 + 75_000 - 15_500 - 20_000 - 7_000 - 25_000),
      investmentsPaise: rupees(5_12_500 + 7_000),
      cardCreditPaise: 0,
      liabilitiesPaise: 0,
      netWorthPaise: rupees(6_48_392 + 94_500),
    });
  });

  it('counts an overpaid card as money owed back, not as a negative liability', () => {
    const overpaid = { ...input, transactions: [tx({ id: 'p', type: 'card_payment', amountPaise: rupees(26_000), date: '2026-12-01', accountId: 'hdfc', creditCardId: 'card', category: 'card_payment' })] };
    const nw = netWorthAt(overpaid, '2026-12-01')!;
    expect(nw).toMatchObject({ liabilitiesPaise: 0, cardCreditPaise: rupees(1_000) });
    expect(nw.netWorthPaise).toBe(rupees(6_48_392)); // paying a card, even too much, is net-worth neutral
  });

  it('picks up a later revaluation from its date', () => {
    const before = netWorthAt(input, '2027-01-14')!.investmentsPaise;
    const after = netWorthAt(input, '2027-01-15')!.investmentsPaise;
    expect(after - before).toBe(rupees(1_20_000 - 1_13_000));
  });
});

describe('buildMonthlyReport()', () => {
  const report = buildMonthlyReport(input, { year: 2026, month: 11 }, { year: 2027, month: 1 }, { year: 2026, month: 12, day: 28 });

  it('reports each month with partial flags and no future net worth', () => {
    expect(report.map((m) => [m.monthKey, m.isPartial])).toEqual([['2026-11', false], ['2026-12', true], ['2027-01', true]]);
    expect(report[2]!.netWorth).toBeNull();
  });

  it('counts November’s pre-opening salary as income without double-counting net worth', () => {
    expect(report[0]).toMatchObject({ incomePaise: rupees(55_000), expensesPaise: 0 });
    expect(report[0]!.netWorth?.netWorthPaise).toBe(rupees(6_48_392));
  });

  it('computes December income, spending, academy profit and savings rate', () => {
    expect(report[1]).toMatchObject({
      incomePaise: rupees(1_30_000),
      expensesPaise: rupees(35_500),
      personalExpensesPaise: rupees(20_000),
      savingsPaise: rupees(94_500),
      savingsRateBp: 7269,
      investedPaise: rupees(7_000),
      cardPaymentsPaise: rupees(25_000),
      academy: { collectedPaise: rupees(75_000), costsPaise: rupees(15_500), profitPaise: rupees(59_500) },
    });
    expect(report[1]!.netWorth?.netWorthPaise).toBe(rupees(6_48_392 + 94_500));
  });

  it('totals a range', () => {
    expect(totalReport(report)).toMatchObject({ incomePaise: rupees(1_85_000), expensesPaise: rupees(35_500), academyProfitPaise: rupees(59_500) });
  });

  it('rejects reversed ranges', () => {
    expect(() => buildMonthlyReport(input, { year: 2027, month: 1 }, { year: 2026, month: 1 }, { year: 2026, month: 12, day: 1 })).toThrow(RangeError);
  });
});
