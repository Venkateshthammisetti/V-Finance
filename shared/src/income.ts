/**
 * Expected vs received income. Expected income is a plan, never money:
 * nothing here makes an expected amount available to spend or allocate.
 */
import { type Paise } from './money.js';
import { type CalendarDate, type DayWindow } from './time.js';

export type WindowPhase = 'before' | 'during' | 'after';

export function windowPhase(today: CalendarDate, window: DayWindow): WindowPhase {
  if (today.day < window.fromDay) return 'before';
  if (today.day <= window.toDay) return 'during';
  return 'after';
}

export type IncomeStatus =
  /** Window not started and nothing received. */
  | 'upcoming'
  /** Inside the window, nothing or part received. */
  | 'collecting'
  /** Window over, less than expected. */
  | 'short'
  /** Received at least the expected amount. */
  | 'received';

export interface IncomeProgress {
  expectedPaise: Paise;
  /** Salary: credited amount. Academy: actual profit (fees − academy costs). */
  actualPaise: Paise;
  /** actual ÷ expected in basis points, floored and clamped to 0–10_000 (for progress bars). */
  progressBp: number;
  /** max(expected − actual, 0): still to come, or the shortfall once the window has passed. */
  pendingPaise: Paise;
  phase: WindowPhase;
  status: IncomeStatus;
}

export function computeIncomeProgress(
  expectedPaise: Paise,
  actualPaise: Paise,
  today: CalendarDate,
  window: DayWindow,
): IncomeProgress {
  const phase = windowPhase(today, window);
  const pendingPaise = Math.max(expectedPaise - actualPaise, 0);
  let status: IncomeStatus;
  if (pendingPaise === 0) status = 'received';
  else if (phase === 'after') status = 'short';
  else if (phase === 'during' || actualPaise > 0) status = 'collecting';
  else status = 'upcoming';
  const progressBp =
    expectedPaise > 0 ? Math.min(10_000, Math.max(0, Math.floor((actualPaise * 10_000) / expectedPaise))) : 0;
  return { expectedPaise, actualPaise, pendingPaise, progressBp, phase, status };
}
