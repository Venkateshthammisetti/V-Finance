import { type BasisPoints, type Paise, BP_PER_WHOLE, PAISE_PER_RUPEE, assertPaise } from './money.js';
import { type YearMonth, addMonths, monthsBetween } from './time.js';

export interface GoalInput {
  id: string;
  name: string;
  targetPaise: Paise;
  /** Sum of CONFIRMED contributions only. Planned amounts never count. */
  savedPaise: Paise;
  monthlyContributionPaise: Paise;
  targetDate: YearMonth | null;
}

export type GoalStatus = 'complete' | 'on_track' | 'behind' | 'no_deadline';

export interface GoalProgress extends GoalInput {
  remainingPaise: Paise;
  /** Floored so a goal never shows 100% before it is actually complete. */
  completionBp: BasisPoints;
  /** Whole months left until the target month; null without a target date. */
  monthsRemaining: number | null;
  /** Monthly amount needed to finish on time, rounded up to a whole rupee. */
  requiredMonthlyPaise: Paise | null;
  /** When the goal completes at the planned monthly contribution. */
  projectedCompletion: YearMonth | null;
  status: GoalStatus;
}

export function computeGoalProgress(goal: GoalInput, asOf: YearMonth): GoalProgress {
  assertPaise(goal.targetPaise, 'goal target');
  assertPaise(goal.savedPaise, 'goal saved amount');
  assertPaise(goal.monthlyContributionPaise, 'monthly contribution');
  if (goal.targetPaise <= 0) throw new RangeError('Goal target must be greater than zero');
  if (goal.savedPaise < 0) throw new RangeError('Saved amount cannot be negative');

  const remainingPaise = Math.max(goal.targetPaise - goal.savedPaise, 0);
  const completionBp = Math.min(
    BP_PER_WHOLE,
    Math.floor((goal.savedPaise * BP_PER_WHOLE) / goal.targetPaise),
  );

  const projectedCompletion =
    remainingPaise === 0
      ? asOf
      : goal.monthlyContributionPaise > 0
        ? addMonths(asOf, Math.ceil(remainingPaise / goal.monthlyContributionPaise))
        : null;

  if (remainingPaise === 0) {
    return {
      ...goal,
      remainingPaise,
      completionBp,
      monthsRemaining: goal.targetDate ? Math.max(monthsBetween(asOf, goal.targetDate), 0) : null,
      requiredMonthlyPaise: 0,
      projectedCompletion,
      status: 'complete',
    };
  }

  if (!goal.targetDate) {
    return {
      ...goal,
      remainingPaise,
      completionBp,
      monthsRemaining: null,
      requiredMonthlyPaise: null,
      projectedCompletion,
      status: 'no_deadline',
    };
  }

  const monthsRemaining = Math.max(monthsBetween(asOf, goal.targetDate), 0);
  // Rounded UP to a whole rupee: guidance must never understate what is needed.
  const requiredMonthlyPaise =
    monthsRemaining === 0
      ? remainingPaise
      : Math.ceil(remainingPaise / monthsRemaining / PAISE_PER_RUPEE) * PAISE_PER_RUPEE;

  return {
    ...goal,
    remainingPaise,
    completionBp,
    monthsRemaining,
    requiredMonthlyPaise,
    projectedCompletion,
    status:
      monthsRemaining > 0 && goal.monthlyContributionPaise >= requiredMonthlyPaise
        ? 'on_track'
        : 'behind',
  };
}
