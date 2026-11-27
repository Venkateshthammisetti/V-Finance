import { type DashboardSummary, type IncomeStatus, formatINR } from '@vfin/shared';
import { Link } from 'react-router';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

const STATUS: Record<IncomeStatus, { label: string; tone: 'ok' | 'warn' | 'muted' }> = {
  received: { label: 'Received', tone: 'ok' },
  collecting: { label: 'Arriving', tone: 'muted' },
  upcoming: { label: 'Not yet due', tone: 'muted' },
  short: { label: 'Below expected', tone: 'warn' },
};

export function IncomeStatusBadge({ status }: { status: IncomeStatus }) {
  const { label, tone } = STATUS[status];
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
        tone === 'ok' && 'bg-accent-soft text-income',
        tone === 'warn' && 'bg-warn-soft text-warn',
        tone === 'muted' && 'bg-surface-2 text-ink-2',
      )}
    >
      {label}
    </span>
  );
}

/** Expected vs actual for each income source this month. Expected money is never shown as received. */
export function IncomePanel({ income, academy, linkToDetails }: Pick<DashboardSummary, 'income' | 'academy'> & { linkToDetails: boolean }) {
  if (!income.length) return null;
  return (
    <Panel aria-labelledby="income-heading">
      <PanelHeader
        id="income-heading"
        title="Income this month"
        hint="Actual against expected"
        action={
          linkToDetails ? (
            <Link to="/income" className="shrink-0 text-sm font-medium text-accent hover:underline">
              Details
            </Link>
          ) : null
        }
      />
      <ul className="flex flex-col gap-5">
        {income.map((source) => (
          <li key={source.id}>
            <div className="flex items-center justify-between gap-3">
              <p className="font-medium text-ink">{source.name}</p>
              <IncomeStatusBadge status={source.status} />
            </div>
            <Progress className="mt-2" valueBp={source.progressBp} tone="accent" label={`${source.name} received`} />
            <p className="num mt-2 text-sm text-ink-2">
              {formatINR(source.actualPaise)}{' '}
              <span className="text-ink-3">
                of {formatINR(source.expectedPaise)} {source.expectedBasis === 'net_profit' ? 'expected profit' : 'expected'}
              </span>
            </p>
            {source.kind === 'business' && academy ? (
              <p className="num mt-0.5 text-[0.8125rem] text-ink-3">
                {formatINR(academy.collectedPaise)} fees in, {formatINR(academy.teacherPaymentsPaise + academy.operatingExpensesPaise)} academy costs out
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
