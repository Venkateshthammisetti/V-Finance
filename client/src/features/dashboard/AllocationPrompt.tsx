import { type YearMonth, formatINR, formatYearMonthKey } from '@vfin/shared';
import { Sparkles } from 'lucide-react';
import { Link } from 'react-router';
import { useAllocation, useIsLive } from '@/features/finance/api';

/** Shows money waiting to be allocated this month. Hidden in demo mode and when nothing is available. */
export function AllocationPrompt({ month }: { month: YearMonth }) {
  const live = useIsLive();
  const { data } = useAllocation(formatYearMonthKey(month));
  if (!live || !data || data.allocatablePaise <= 0) return null;

  return (
    <Link
      to="/budget"
      className="flex items-center gap-3 rounded-panel border border-accent/40 bg-accent-soft px-5 py-4 hover:border-accent"
    >
      <Sparkles className="size-5 shrink-0 text-accent" />
      <span className="min-w-0 flex-1">
        <span className="num block font-semibold text-ink">{formatINR(data.allocatablePaise)} ready to allocate</span>
        <span className="block text-[0.8125rem] text-ink-2">
          {data.stage === 'final' ? 'Your monthly recommendation is ready.' : 'Salary-stage plan. Academy collections are still open.'} Review and confirm.
        </span>
      </span>
    </Link>
  );
}
