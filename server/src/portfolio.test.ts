import { rupees } from '@vfin/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startHarness } from './test/harness.js';

const NOW = new Date('2026-12-21T06:00:00Z'); // 21 Dec 2026 IST
let h: Awaited<ReturnType<typeof startHarness>>;
let ids: Awaited<ReturnType<typeof h.ids>>;

beforeAll(async () => {
  h = await startHarness(NOW, 'vfinance_portfolio_test');
  await h.api.post('/setup/import', {});
  ids = await h.ids();
}, 180_000);
afterAll(async () => h?.stop());

const card = async () => (await h.api.get('/cards')).body.cards[0];
const balances = async () => {
  const { body } = await h.api.get('/accounts');
  return Object.fromEntries(body.accounts.map((a: { bankName: string; balancePaise: number }) => [a.bankName, a.balancePaise]));
};
const holding = async (name: string) =>
  (await h.api.get('/investments')).body.holdings.find((x: { name: string }) => x.name === name);

describe('credit card', () => {
  it('owes the whole outstanding until a statement is entered', async () => {
    expect(await card()).toMatchObject({ status: 'no_statement', amountDuePaise: rupees(25_000), outstandingPaise: rupees(25_000) });
  });

  it('entering a statement never marks it paid', async () => {
    const res = await h.api.put(`/cards/${ids.card}`, {
      name: 'Credit card', bankName: 'HDFC Bank', creditLimitPaise: rupees(2_00_000), billingDay: 1,
      statementDate: '2026-12-01', statementBalancePaise: rupees(25_000), minimumDuePaise: rupees(1_250), dueDate: '2026-12-25',
    });
    expect(res.status).toBe(204);
    expect(await card()).toMatchObject({ status: 'unpaid', amountDuePaise: rupees(25_000), utilisationBp: 1250 });
  });

  it('rejects an inconsistent statement', async () => {
    const res = await h.api.put(`/cards/${ids.card}`, { name: 'Credit card', statementDate: '2026-12-01', statementBalancePaise: rupees(1_000), minimumDuePaise: rupees(2_000) });
    expect(res.status).toBe(400);
  });

  it('records payments from the bank and moves to minimum paid, then paid', async () => {
    const before = await balances();
    await h.api.post('/transactions', { type: 'card_payment', amountPaise: rupees(1_250), date: '2026-12-21', accountId: ids.hdfc, creditCardId: ids.card });
    expect((await card()).status).toBe('minimum_paid');
    const tooMuch = await h.api.post('/transactions', { type: 'card_payment', amountPaise: rupees(30_000), date: '2026-12-21', accountId: ids.hdfc, creditCardId: ids.card });
    expect(tooMuch.status).toBe(422);
    await h.api.post('/transactions', { type: 'card_payment', amountPaise: rupees(23_750), date: '2026-12-21', accountId: ids.hdfc, creditCardId: ids.card });
    const paid = await card();
    expect(paid).toMatchObject({ status: 'paid', amountDuePaise: 0, outstandingPaise: 0 });
    expect(paid.payments).toHaveLength(2);
    expect((await balances())['HDFC Bank']).toBe(before['HDFC Bank'] - rupees(25_000));
  });

  it('does not count bill payments as expenses, and clears the liability', async () => {
    const income = await h.api.get('/income?month=2026-12');
    expect(income.body.flows.expensesPaise).toBe(0);
    expect(income.body.flows.cardPaymentsPaise).toBe(rupees(25_000));
    const { body } = await h.api.get('/dashboard/summary');
    expect(body.summary.netWorth.liabilitiesPaise).toBe(0);
    expect(body.summary.netWorth.netWorthPaise).toBe(rupees(6_48_392)); // paying a bill doesn't change net worth
  });
});

describe('investments', () => {
  it('lists imported holdings at their opening values', async () => {
    const { body } = await h.api.get('/investments');
    expect(body.totalValuePaise).toBe(rupees(5_12_500));
    expect(body.holdingsWithUnknownCost).toBe(3);
    expect((await holding('Mutual funds')).budgetLineKey).toBe('mf_sip');
  });

  it('adds an SIP purchase to the holding and debits the bank, without changing net worth', async () => {
    const before = await balances();
    const nwBefore = (await h.api.get('/dashboard/summary')).body.summary.netWorth.netWorthPaise;
    const res = await h.api.post('/transactions', { type: 'investment', amountPaise: rupees(7_000), date: '2026-12-21', accountId: ids.hdfc, investmentId: (await holding('Mutual funds')).id });
    expect(res.status).toBe(201);
    expect((await holding('Mutual funds')).currentValuePaise).toBe(rupees(1_13_000));
    expect((await balances())['HDFC Bank']).toBe(before['HDFC Bank'] - rupees(7_000));
    expect((await h.api.get('/dashboard/summary')).body.summary.netWorth.netWorthPaise).toBe(nwBefore);
  });

  it('counts the SIP purchase as this month’s SIP line in the allocation', async () => {
    const view = await h.api.get('/allocation?month=2026-12');
    expect(view.body.lines.find((l: { key: string }) => l.key === 'mf_sip')).toMatchObject({ donePaise: rupees(7_000), remainingPaise: 0 });
  });

  it('revalues manually and keeps the history', async () => {
    const mf = await holding('Mutual funds');
    expect((await h.api.post(`/investments/${mf.id}/valuations`, { valuePaise: rupees(1_20_000), date: '2026-12-21' })).status).toBe(201);
    const after = await holding('Mutual funds');
    expect(after.currentValuePaise).toBe(rupees(1_20_000));
    expect(after.valuations.map((v: { source: string }) => v.source)).toEqual(['opening', 'manual']);
  });

  it('values gold from weight and price, and refuses a plain value for gold', async () => {
    const gold = await holding('Gold (22K)');
    expect((await h.api.post(`/investments/${gold.id}/valuations`, { valuePaise: 100, date: '2026-12-21' })).status).toBe(422);
    await h.api.post(`/investments/${gold.id}/valuations`, { gold: { weightMg: 33_000, purity: '22K', pricePerGramPaise: rupees(12_000) }, date: '2026-12-21' });
    expect((await holding('Gold (22K)')).currentValuePaise).toBe(rupees(3_96_000));
  });

  it('shows profit once the invested amount is known', async () => {
    const stocks = await holding('Stocks');
    expect(stocks.profitPaise).toBeNull();
    await h.api.patch(`/investments/${stocks.id}`, { investedPaise: rupees(20_000) });
    expect(await holding('Stocks')).toMatchObject({ investedPaise: rupees(20_000), profitPaise: rupees(7_000), returnBp: 3500 });
  });

  it('adds a new holding with an opening valuation', async () => {
    const res = await h.api.post('/investments', { name: 'SBI FD', assetClass: 'fixed_deposit', investedPaise: rupees(50_000), currentValuePaise: rupees(50_000), valuedOn: '2026-12-21' });
    expect(res.status).toBe(201);
    expect((await h.api.post('/investments', { name: 'Coins', assetClass: 'gold', currentValuePaise: 1, valuedOn: '2026-12-21' })).status).toBe(400);
  });
});

describe('tax and business reserve', () => {
  it('estimates nothing until a rate is set, and labels it as an estimate', async () => {
    const { body } = await h.api.get('/tax');
    expect(body.settings).toBeNull();
    expect(body.estimatedTaxPaise).toBe(0);
    expect(body.financialYear.label).toBe('FY 2026–27');
    expect(body.disclaimer).toMatch(/not tax advice/);
  });

  it('estimates tax on academy profit and tracks payments against the reserve', async () => {
    await h.api.post('/transactions', { type: 'income', amountPaise: rupees(1_00_000), date: '2026-12-15', accountId: ids.sbi, incomeSourceId: ids.academy, category: 'academy_fees' });
    await h.api.post('/transactions', { type: 'expense', amountPaise: rupees(20_000), date: '2026-12-16', category: 'teacher_payments', paymentMethod: 'upi', accountId: ids.sbi });
    await h.api.post('/transactions', { type: 'expense', amountPaise: rupees(5_000), date: '2026-12-17', category: 'taxes', paymentMethod: 'net_banking', accountId: ids.sbi });
    expect((await h.api.put('/tax/settings', { estimatedRateBp: 1500, operatingReserveTargetPaise: rupees(10_000) })).status).toBe(204);
    const { body } = await h.api.get('/tax');
    expect(body).toMatchObject({
      academyProfitPaise: rupees(80_000),
      estimatedTaxPaise: rupees(12_000),
      taxPaidPaise: rupees(5_000),
      reserveGapPaise: rupees(7_000),
      distributableProfitPaise: rupees(58_000),
    });
    expect(body.monthly.at(-1)).toMatchObject({ monthKey: '2026-12', profitPaise: rupees(80_000) });
  });

  it('keeps tax payments out of personal spending in the allocation', async () => {
    const view = await h.api.get('/allocation?month=2026-12');
    expect(view.body.personalSpentPaise).toBe(0);
  });

  it('rejects invalid rates', async () => {
    expect((await h.api.put('/tax/settings', { estimatedRateBp: 20_000, operatingReserveTargetPaise: 0 })).status).toBe(400);
  });
});
