/**
 * Randomised invariant checks over the money rules. A seeded PRNG makes failures reproducible.
 */
import { describe, expect, it } from 'vitest';
import { computeAllocation } from './allocation.js';
import { type LedgerTransaction, computeBalances, computeMonthFlows } from './ledger.js';
import { rupees } from './money.js';
import { netWorthAt } from './reports.js';

function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ACCOUNTS = [
  { id: 'hdfc', openingBalancePaise: rupees(42_851), openingDate: '2026-04-01' },
  { id: 'sbi', openingBalancePaise: rupees(1_18_041), openingDate: '2026-04-01' },
];
const CARDS = [{ id: 'card', openingOutstandingPaise: rupees(25_000), openingDate: '2026-04-01' }];
const HOLDINGS = [{ id: 'mf', assetClass: 'mutual_fund' as const, openingInvestedPaise: null, valuations: [{ valuePaise: rupees(1_06_000), date: '2026-03-31' }], purchases: [] as { amountPaise: number; date: string }[] }];

function randomLedger(seed: number, count: number) {
  const rand = prng(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!;
  const txs: LedgerTransaction[] = [];
  const purchases: { amountPaise: number; date: string }[] = [];
  for (let i = 0; i < count; i++) {
    const month = 4 + Math.floor(rand() * 9); // Apr–Dec
    const day = 1 + Math.floor(rand() * 28);
    const date = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const amountPaise = 1 + Math.floor(rand() * 5_000_000); // up to ₹50,000, any paise
    const base = { id: `t${i}`, amountPaise, date, accountId: null, toAccountId: null, creditCardId: null, category: 'other', incomeSourceId: null, investmentId: null };
    const kind = pick(['income', 'expense', 'card_expense', 'transfer', 'card_payment', 'investment'] as const);
    switch (kind) {
      case 'income':
        txs.push({ ...base, type: 'income', accountId: pick(['hdfc', 'sbi']), category: 'salary' });
        break;
      case 'expense':
        txs.push({ ...base, type: 'expense', accountId: pick(['hdfc', 'sbi']), category: pick(['food', 'rent', 'teacher_payments', 'taxes']) });
        break;
      case 'card_expense':
        txs.push({ ...base, type: 'expense', creditCardId: 'card', category: 'shopping' });
        break;
      case 'transfer': {
        const from = pick(['hdfc', 'sbi']);
        txs.push({ ...base, type: 'transfer', accountId: from, toAccountId: from === 'hdfc' ? 'sbi' : 'hdfc', category: 'transfer' });
        break;
      }
      case 'card_payment':
        txs.push({ ...base, type: 'card_payment', accountId: pick(['hdfc', 'sbi']), creditCardId: 'card', category: 'card_payment' });
        break;
      case 'investment':
        txs.push({ ...base, type: 'investment', accountId: pick(['hdfc', 'sbi']), investmentId: 'mf', category: 'investment' });
        purchases.push({ amountPaise, date });
        break;
    }
  }
  return { txs, purchases };
}

describe('money invariants (randomised, 2,000 transactions × 5 seeds)', () => {
  for (const seed of [1, 7, 42, 2026, 99_991]) {
    it(`holds for seed ${seed}`, () => {
      const { txs, purchases } = randomLedger(seed, 2_000);
      const { accounts, cards } = computeBalances(ACCOUNTS, CARDS, txs);

      const sum = (pred: (t: LedgerTransaction) => boolean) => txs.filter(pred).reduce((s, t) => s + t.amountPaise, 0);
      const income = sum((t) => t.type === 'income');
      const bankExpense = sum((t) => t.type === 'expense' && Boolean(t.accountId));
      const cardExpense = sum((t) => t.type === 'expense' && Boolean(t.creditCardId));
      const cardPayments = sum((t) => t.type === 'card_payment');
      const invested = sum((t) => t.type === 'investment');

      // 1. Bank total moves only by income, bank-paid expenses, card payments and investments — never by transfers.
      const bankTotal = [...accounts.values()].reduce((s, a) => s + a.balancePaise, 0);
      expect(bankTotal).toBe(rupees(42_851 + 1_18_041) + income - bankExpense - cardPayments - invested);

      // 2. Card outstanding = opening + charges − payments.
      expect(cards.get('card')).toBe(rupees(25_000) + cardExpense - cardPayments);

      // 3. Every balance is an exact integer of paise.
      for (const a of accounts.values()) expect(Number.isSafeInteger(a.balancePaise)).toBe(true);

      // 4. Net worth changes by exactly income − expenses (transfers, card payments and SIPs are neutral).
      const opening = netWorthAt({ accounts: ACCOUNTS, cards: CARDS, transactions: [], holdings: HOLDINGS }, '2026-04-01')!.netWorthPaise;
      const end = netWorthAt({ accounts: ACCOUNTS, cards: CARDS, transactions: txs, holdings: [{ ...HOLDINGS[0]!, purchases }] }, '2026-12-31')!.netWorthPaise;
      expect(end - opening).toBe(income - bankExpense - cardExpense);

      // 5. Monthly flows partition the totals exactly; transfers never count as income or expense.
      let monthlyIncome = 0;
      let monthlyExpenses = 0;
      for (let m = 4; m <= 12; m++) {
        const flows = computeMonthFlows(txs, `2026-${String(m).padStart(2, '0')}`);
        monthlyIncome += flows.incomePaise;
        monthlyExpenses += flows.expensesPaise;
      }
      expect(monthlyIncome).toBe(income);
      expect(monthlyExpenses).toBe(bankExpense + cardExpense);
    });
  }

  it('allocation never recommends more than money received or free cash, for random inputs', () => {
    const rand = prng(123);
    const r = (max: number) => Math.floor(rand() * max);
    const lines = [
      { key: 'personal', label: 'Personal', kind: 'spend' as const, plannedPaise: rupees(30_000), priority: 0, goalId: null },
      { key: 'buffer', label: 'Buffer', kind: 'buffer' as const, plannedPaise: rupees(3_000), priority: 0, goalId: null },
      { key: 'a', label: 'A', kind: 'invest' as const, plannedPaise: rupees(7_000), priority: 1, goalId: null },
      { key: 'b', label: 'B', kind: 'reserve' as const, plannedPaise: rupees(20_000), priority: 2, goalId: null },
      { key: 'c', label: 'C', kind: 'save' as const, plannedPaise: rupees(35_000), priority: 3, goalId: 'g' },
    ];
    for (let i = 0; i < 2_000; i++) {
      const salary = r(10_000_000);
      const academy = r(20_000_000);
      const costs = r(5_000_000);
      const spent = r(8_000_000);
      const bank = r(30_000_000);
      const result = computeAllocation({
        today: { year: 2026, month: 12, day: 1 + r(28) },
        isCurrentMonth: rand() > 0.2,
        lines,
        salaryReceivedPaise: salary,
        academyCollectedPaise: academy,
        academyCostsPaise: costs,
        otherIncomePaise: 0,
        personalSpentPaise: spent,
        bankBalancePaise: bank,
        cardOutstandingPaise: r(5_000_000),
        earmarkedPaise: r(10_000_000),
        doneByLine: { a: r(800_000) },
        academyWindow: { fromDay: 10, toDay: 20 },
      });
      expect(result.recommendedTotalPaise).toBeLessThanOrEqual(Math.max(0, salary + academy - costs));
      expect(result.recommendedTotalPaise).toBeLessThanOrEqual(Math.max(0, result.freeCashPaise));
      expect(result.recommendedTotalPaise + result.unallocatedPaise).toBe(result.allocatablePaise);
      for (const line of result.lines) {
        expect(line.recommendedPaise).toBeGreaterThanOrEqual(0);
        expect(line.recommendedPaise).toBeLessThanOrEqual(line.remainingPaise);
      }
    }
  });
});
