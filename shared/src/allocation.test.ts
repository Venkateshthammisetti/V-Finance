import { describe, expect, it } from 'vitest';
import { type AllocationInput, computeAllocation, validateAllocationConfirmation } from './allocation.js';
import { rupees } from './money.js';

const LINES: AllocationInput['lines'] = [
  { key: 'personal', label: 'Personal expenses', kind: 'spend', plannedPaise: rupees(30_000), priority: 0, goalId: null },
  { key: 'mf_sip', label: 'Mutual fund SIP', kind: 'invest', plannedPaise: rupees(7_000), priority: 1, goalId: null },
  { key: 'gold_scheme', label: 'Gold scheme', kind: 'invest', plannedPaise: rupees(15_000), priority: 2, goalId: null },
  { key: 'tax_reserve', label: 'Tax reserve', kind: 'reserve', plannedPaise: rupees(20_000), priority: 3, goalId: null },
  { key: 'emergency', label: 'Emergency fund', kind: 'save', plannedPaise: rupees(15_000), priority: 4, goalId: 'g-ef' },
  { key: 'car', label: 'Car savings', kind: 'save', plannedPaise: rupees(35_000), priority: 5, goalId: 'g-car' },
  { key: 'house', label: 'House savings', kind: 'save', plannedPaise: rupees(30_000), priority: 6, goalId: 'g-house' },
  { key: 'buffer', label: 'Buffer', kind: 'buffer', plannedPaise: rupees(3_000), priority: 0, goalId: null },
];

function input(overrides: Partial<AllocationInput>): AllocationInput {
  return {
    today: { year: 2026, month: 12, day: 3 },
    isCurrentMonth: true,
    lines: LINES,
    salaryReceivedPaise: 0,
    academyCollectedPaise: 0,
    academyCostsPaise: 0,
    otherIncomePaise: 0,
    personalSpentPaise: 0,
    bankBalancePaise: rupees(10_00_000),
    cardOutstandingPaise: 0,
    earmarkedPaise: 0,
    doneByLine: {},
    academyWindow: { fromDay: 10, toDay: 20 },
    ...overrides,
  };
}

const rec = (result: ReturnType<typeof computeAllocation>) =>
  Object.fromEntries(result.lines.map((l) => [l.key, l.recommendedPaise / 100]));

describe('computeAllocation(): salary stage', () => {
  it('reproduces the brief: salary ₹55,000 → personal ₹30,000, SIP ₹7,000, gold ₹15,000, buffer ₹3,000', () => {
    const result = computeAllocation(input({ salaryReceivedPaise: rupees(55_000) }));
    expect(result.stage).toBe('provisional');
    expect(result.personalRemainingPaise).toBe(rupees(30_000));
    expect(result.bufferPaise).toBe(rupees(3_000));
    expect(result.allocatablePaise).toBe(rupees(22_000));
    expect(rec(result)).toEqual({ mf_sip: 7_000, gold_scheme: 15_000, tax_reserve: 0, emergency: 0, car: 0, house: 0 });
    expect(result.unallocatedPaise).toBe(0);
  });

  it('allocates nothing when no income has been received, whatever is expected', () => {
    const result = computeAllocation(input({}));
    expect(result.allocatablePaise).toBe(0);
    expect(result.recommendedTotalPaise).toBe(0);
    expect(result.notes[0]).toMatch(/No income/);
  });
});

describe('computeAllocation(): after academy collections (21st)', () => {
  const after21 = { today: { year: 2026, month: 12, day: 21 } };

  it('uses actual academy profit (₹75,000 collected − ₹15,500 costs), not the ₹1,00,000 expectation', () => {
    const result = computeAllocation(
      input({
        ...after21,
        salaryReceivedPaise: rupees(55_000),
        academyCollectedPaise: rupees(75_000),
        academyCostsPaise: rupees(15_500),
        personalSpentPaise: rupees(28_000),
        doneByLine: { mf_sip: rupees(7_000), gold_scheme: rupees(15_000) },
      }),
    );
    expect(result.stage).toBe('final');
    expect(result.netReceivedPaise).toBe(rupees(1_14_500));
    // 114,500 − 28,000 spent − 2,000 personal left − 3,000 buffer − 22,000 already allocated
    expect(result.monthSurplusPaise).toBe(rupees(59_500));
    expect(rec(result)).toEqual({ mf_sip: 0, gold_scheme: 0, tax_reserve: 20_000, emergency: 15_000, car: 24_500, house: 0 });
    expect(result.lines.find((l) => l.key === 'car')?.shortfallPaise).toBe(rupees(10_500));
    expect(result.lines.find((l) => l.key === 'house')?.shortfallPaise).toBe(rupees(30_000));
  });

  it('covers every line and reports the rest as unallocated when income is high', () => {
    const result = computeAllocation(
      input({ ...after21, salaryReceivedPaise: rupees(55_000), academyCollectedPaise: rupees(2_00_000) }),
    );
    expect(result.recommendedTotalPaise).toBe(rupees(1_22_000));
    expect(result.unallocatedPaise).toBe(rupees(2_55_000 - 30_000 - 3_000 - 1_22_000));
    expect(result.lines.every((l) => l.shortfallPaise === 0)).toBe(true);
  });
});

describe('computeAllocation(): safety limits', () => {
  it('holds back cash for the unpaid card bill and earlier set-asides', () => {
    const result = computeAllocation(
      input({
        salaryReceivedPaise: rupees(55_000),
        bankBalancePaise: rupees(70_000),
        earmarkedPaise: rupees(20_000),
        cardOutstandingPaise: rupees(25_000),
      }),
    );
    // free cash: 70,000 − 20,000 − 25,000 − 30,000 − 3,000 = −8,000 → nothing allocatable
    expect(result.freeCashPaise).toBe(rupees(-8_000));
    expect(result.allocatablePaise).toBe(0);
  });

  it('is limited by free cash when the bank holds less than the month’s surplus', () => {
    const result = computeAllocation(
      input({ salaryReceivedPaise: rupees(55_000), bankBalancePaise: rupees(43_000) }),
    );
    expect(result.monthSurplusPaise).toBe(rupees(22_000));
    expect(result.freeCashPaise).toBe(rupees(10_000));
    expect(result.allocatablePaise).toBe(rupees(10_000));
    expect(rec(result).mf_sip).toBe(7_000);
    expect(rec(result).gold_scheme).toBe(3_000);
  });

  it('reduces the plan when personal spending overshoots the budget', () => {
    const result = computeAllocation(input({ salaryReceivedPaise: rupees(55_000), personalSpentPaise: rupees(40_000) }));
    expect(result.personalOverspendPaise).toBe(rupees(10_000));
    expect(result.allocatablePaise).toBe(rupees(12_000));
  });

  it('never re-allocates what was already confirmed this month', () => {
    const once = computeAllocation(input({ salaryReceivedPaise: rupees(55_000) }));
    const again = computeAllocation(
      input({ salaryReceivedPaise: rupees(55_000), doneByLine: { mf_sip: rupees(7_000), gold_scheme: rupees(15_000) }, bankBalancePaise: rupees(10_00_000) }),
    );
    expect(once.recommendedTotalPaise).toBe(rupees(22_000));
    expect(again.recommendedTotalPaise).toBe(0);
  });

  it('respects a custom priority order', () => {
    const lines = LINES.map((l) => (l.key === 'house' ? { ...l, priority: 0.5 } : l));
    const result = computeAllocation(input({ lines, salaryReceivedPaise: rupees(55_000) }));
    expect(rec(result).house).toBe(22_000);
    expect(rec(result).mf_sip).toBe(0);
  });

  it('treats past months as final and does not hold back their personal budget', () => {
    const result = computeAllocation(input({ isCurrentMonth: false, salaryReceivedPaise: rupees(55_000), personalSpentPaise: rupees(20_000) }));
    expect(result.stage).toBe('final');
    expect(result.allocatablePaise).toBe(rupees(32_000)); // 55,000 − 20,000 spent − 3,000 buffer
  });
});

describe('validateAllocationConfirmation()', () => {
  const result = computeAllocation(input({ salaryReceivedPaise: rupees(55_000) }));

  it('accepts the recommendation or a lower amount', () => {
    expect(validateAllocationConfirmation(result, [{ key: 'mf_sip', amountPaise: rupees(7_000) }, { key: 'gold_scheme', amountPaise: rupees(15_000) }])).toBeNull();
    expect(validateAllocationConfirmation(result, [{ key: 'gold_scheme', amountPaise: rupees(5_000) }])).toBeNull();
  });

  it('allows moving money between lines but never more than is allocatable', () => {
    expect(validateAllocationConfirmation(result, [{ key: 'emergency', amountPaise: rupees(15_000) }, { key: 'mf_sip', amountPaise: rupees(7_000) }])).toBeNull();
    expect(validateAllocationConfirmation(result, [{ key: 'car', amountPaise: rupees(22_001) }])).toMatch(/more than the money available/);
  });

  it('rejects unknown lines, duplicates, zero amounts and amounts above the plan', () => {
    expect(validateAllocationConfirmation(result, [{ key: 'personal', amountPaise: 100 }])).toMatch(/not a budget line/);
    expect(validateAllocationConfirmation(result, [{ key: 'mf_sip', amountPaise: 100 }, { key: 'mf_sip', amountPaise: 100 }])).toMatch(/once/);
    expect(validateAllocationConfirmation(result, [{ key: 'mf_sip', amountPaise: 0 }])).toMatch(/greater than zero/);
    expect(validateAllocationConfirmation(result, [{ key: 'mf_sip', amountPaise: rupees(7_001) }])).toMatch(/left to plan/);
  });
});
