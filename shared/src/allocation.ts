/**
 * Smart allocation engine — recommendations only, never transactions.
 *
 *   net received   = salary received + academy fees collected + other income − academy costs paid
 *   month surplus  = net received − personal spending so far − rest of the personal budget
 *                    − buffer − already allocated this month
 *   free cash      = bank balance − money already set aside − unpaid card bills
 *                    − rest of the personal budget − buffer
 *   allocatable    = max(0, min(month surplus, free cash))
 *
 * Allocatable money fills budget lines in priority order, each up to what is still
 * planned for the month. Expected income never counts; money already committed to
 * spending, card bills or earlier set-asides is never allocated again.
 */
import { formatINR } from './format.js';
import { type Paise, assertPaise } from './money.js';
import { type CalendarDate, type DayWindow } from './time.js';

import { type BudgetLineKind } from './seed.js';

export interface AllocationBudgetLine {
  key: string;
  label: string;
  kind: BudgetLineKind;
  plannedPaise: Paise;
  /** Lower fills first. Only invest/save/reserve lines are allocated. */
  priority: number;
  goalId: string | null;
}

export interface AllocationInput {
  today: CalendarDate;
  /** Is the month being evaluated the current month? Past months are final. */
  isCurrentMonth: boolean;
  lines: AllocationBudgetLine[];
  salaryReceivedPaise: Paise;
  academyCollectedPaise: Paise;
  academyCostsPaise: Paise;
  otherIncomePaise: Paise;
  /** Personal (non-academy) spending this month, by bank or card. */
  personalSpentPaise: Paise;
  /** All bank balances right now. */
  bankBalancePaise: Paise;
  /** Unpaid credit-card outstanding. Paid from cash, separate from the personal budget. */
  cardOutstandingPaise: Paise;
  /** Money already set aside in the bank (goal contributions, reserves) that must not be reallocated. */
  earmarkedPaise: Paise;
  /** What has already been confirmed this month, per budget line key. */
  doneByLine: Partial<Record<string, Paise>>;
  academyWindow: DayWindow;
}

export type AllocationStage =
  /** Before the academy collection window has closed: salary-only plan, may grow. */
  | 'provisional'
  /** On or after the day after the academy window (the 21st): the month's recommendation. */
  | 'final';

export interface AllocationLineResult {
  key: string;
  label: string;
  kind: BudgetLineKind;
  goalId: string | null;
  priority: number;
  plannedPaise: Paise;
  donePaise: Paise;
  /** Still planned this month: max(planned − done, 0). */
  remainingPaise: Paise;
  recommendedPaise: Paise;
  /** remaining − recommended: what this month's money could not cover. */
  shortfallPaise: Paise;
}

export interface AllocationResult {
  stage: AllocationStage;
  receivedPaise: Paise;
  academyCostsPaise: Paise;
  netReceivedPaise: Paise;
  personalPlannedPaise: Paise;
  personalSpentPaise: Paise;
  personalRemainingPaise: Paise;
  /** Personal spending beyond the personal budget. */
  personalOverspendPaise: Paise;
  bufferPaise: Paise;
  alreadyAllocatedPaise: Paise;
  monthSurplusPaise: Paise;
  freeCashPaise: Paise;
  allocatablePaise: Paise;
  lines: AllocationLineResult[];
  recommendedTotalPaise: Paise;
  /** Allocatable money left after every line is full. */
  unallocatedPaise: Paise;
  /** Plain-language explanations of anything the user should know. */
  notes: string[];
}

const ALLOCATED_KINDS: readonly BudgetLineKind[] = ['invest', 'save', 'reserve'];

export function computeAllocation(input: AllocationInput): AllocationResult {
  const money = [
    input.salaryReceivedPaise,
    input.academyCollectedPaise,
    input.academyCostsPaise,
    input.otherIncomePaise,
    input.personalSpentPaise,
    input.bankBalancePaise,
    input.cardOutstandingPaise,
    input.earmarkedPaise,
  ];
  money.forEach((value) => assertPaise(value));
  for (const line of input.lines) {
    assertPaise(line.plannedPaise, `planned amount for ${line.label}`);
    if (line.plannedPaise < 0) throw new RangeError(`Planned amount for ${line.label} cannot be negative`);
  }

  const sum = (kind: BudgetLineKind) =>
    input.lines.filter((l) => l.kind === kind).reduce((total, l) => total + l.plannedPaise, 0);

  const receivedPaise = input.salaryReceivedPaise + input.academyCollectedPaise + input.otherIncomePaise;
  const netReceivedPaise = receivedPaise - input.academyCostsPaise;
  const personalPlannedPaise = sum('spend');
  const personalRemainingPaise = Math.max(personalPlannedPaise - input.personalSpentPaise, 0);
  const personalOverspendPaise = Math.max(input.personalSpentPaise - personalPlannedPaise, 0);
  // A past month's buffer and personal budget are settled; only the current month holds them back.
  const bufferPaise = sum('buffer');
  const heldForMonth = input.isCurrentMonth ? personalRemainingPaise + bufferPaise : bufferPaise;

  const allocatedLines = input.lines
    .filter((l) => ALLOCATED_KINDS.includes(l.kind))
    .sort((a, b) => a.priority - b.priority || a.key.localeCompare(b.key));
  const alreadyAllocatedPaise = allocatedLines.reduce((total, l) => total + (input.doneByLine[l.key] ?? 0), 0);

  const monthSurplusPaise =
    netReceivedPaise - input.personalSpentPaise - heldForMonth - alreadyAllocatedPaise;
  const freeCashPaise =
    input.bankBalancePaise - input.earmarkedPaise - input.cardOutstandingPaise - heldForMonth;
  const allocatablePaise = Math.max(0, Math.min(monthSurplusPaise, freeCashPaise));

  let left = allocatablePaise;
  const lines: AllocationLineResult[] = allocatedLines.map((line) => {
    const donePaise = input.doneByLine[line.key] ?? 0;
    const remainingPaise = Math.max(line.plannedPaise - donePaise, 0);
    const recommendedPaise = Math.min(remainingPaise, left);
    left -= recommendedPaise;
    return {
      key: line.key,
      label: line.label,
      kind: line.kind,
      goalId: line.goalId,
      priority: line.priority,
      plannedPaise: line.plannedPaise,
      donePaise,
      remainingPaise,
      recommendedPaise,
      shortfallPaise: remainingPaise - recommendedPaise,
    };
  });
  const recommendedTotalPaise = allocatablePaise - left;

  const academyClosed = !input.isCurrentMonth || input.today.day > input.academyWindow.toDay;
  const stage: AllocationStage = academyClosed ? 'final' : 'provisional';

  const notes: string[] = [];
  if (receivedPaise === 0) notes.push('No income has been recorded for this month yet, so there is nothing to allocate.');
  if (stage === 'provisional') {
    notes.push(
      `Academy fees are collected until the ${input.academyWindow.toDay}th. This is a salary-stage plan; the full recommendation is ready on the ${input.academyWindow.toDay + 1}st.`,
    );
  }
  if (personalOverspendPaise > 0) notes.push('Personal spending is above the personal budget this month, which reduces what can be allocated.');
  if (input.cardOutstandingPaise > 0) notes.push('Cash for the unpaid credit-card bill is held back before anything is allocated.');
  if (freeCashPaise < monthSurplusPaise && monthSurplusPaise > 0) {
    notes.push('Your bank balance, after set-asides and bills, is lower than this month’s surplus, so the plan is limited by available cash.');
  }
  if (allocatablePaise > 0 && lines.some((l) => l.shortfallPaise > 0)) {
    notes.push('Income this month does not cover every line. Lines are filled in priority order; the shortfall is shown on each.');
  }
  if (left > 0) notes.push('Every line is fully covered. The rest is unallocated; keep it in your buffer or decide where it goes.');

  return {
    stage,
    receivedPaise,
    academyCostsPaise: input.academyCostsPaise,
    netReceivedPaise,
    personalPlannedPaise,
    personalSpentPaise: input.personalSpentPaise,
    personalRemainingPaise,
    personalOverspendPaise,
    bufferPaise,
    alreadyAllocatedPaise,
    monthSurplusPaise,
    freeCashPaise,
    allocatablePaise,
    lines,
    recommendedTotalPaise,
    unallocatedPaise: left,
    notes,
  };
}

/**
 * Validates a user's confirmation against the recommendation: amounts may be lowered
 * or moved between lines, but the total can never exceed what is allocatable.
 */
export function validateAllocationConfirmation(
  result: AllocationResult,
  confirmations: readonly { key: string; amountPaise: Paise }[],
): string | null {
  const known = new Map(result.lines.map((l) => [l.key, l]));
  let total = 0;
  for (const c of confirmations) {
    assertPaise(c.amountPaise);
    if (c.amountPaise <= 0) return 'Each confirmed amount must be greater than zero';
    const line = known.get(c.key);
    if (!line) return `“${c.key}” is not a budget line that can be allocated`;
    if (c.amountPaise > line.remainingPaise) return `${line.label} only has ${formatINR(line.remainingPaise)} left to plan this month`;
    total += c.amountPaise;
  }
  if (new Set(confirmations.map((c) => c.key)).size !== confirmations.length) return 'Each line can appear once';
  if (total > result.allocatablePaise) return 'That is more than the money available to allocate this month';
  return null;
}

/** Default fill order: commitments (SIP, gold scheme) and tax first, then safety, then long-term goals. */
export const DEFAULT_LINE_PRIORITY: Readonly<Record<string, number>> = {
  personal: 0,
  buffer: 0,
  mf_sip: 1,
  gold_scheme: 2,
  tax_reserve: 3,
  emergency: 4,
  car: 5,
  house: 6,
};

export function priorityFor(key: string, storedPriority: number | null | undefined, index: number): number {
  return storedPriority ?? DEFAULT_LINE_PRIORITY[key] ?? 100 + index;
}
