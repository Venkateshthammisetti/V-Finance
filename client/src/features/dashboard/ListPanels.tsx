import {
  type AccountBalance,
  type DashboardSummary,
  type GoalProgress,
  type UpcomingItem,
  formatINR,
  formatMonth,
  formatPercentBp,
} from '@vfin/shared';
import { ArrowDownLeft, CalendarClock, CircleAlert, CreditCard, Landmark, Repeat } from 'lucide-react';
import { Link } from 'react-router';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { formatWhen } from './display';

const UPCOMING_ICON = { credit_card: CreditCard, sip: Repeat, income: ArrowDownLeft, recurring: CalendarClock } as const;

export function UpcomingPanel({ items }: { items: UpcomingItem[] }) {
  return (
    <Panel aria-labelledby="upcoming-heading">
      <PanelHeader id="upcoming-heading" title="Upcoming" hint="Bills to pay and money expected in" />
      <ul className="-mx-1 flex flex-col">
        {items.map((item) => {
          const Icon = UPCOMING_ICON[item.category];
          return (
            <li key={item.id} className="flex items-center gap-3 rounded-xl px-1 py-2.5">
              <span
                className={cn(
                  'grid size-10 shrink-0 place-items-center rounded-xl',
                  item.needsAttention ? 'bg-warn-soft text-warn' : 'bg-surface-2 text-ink-2',
                )}
              >
                {item.needsAttention ? <CircleAlert className="size-5" /> : <Icon className="size-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink">{item.title}</p>
                <p className={cn('text-[0.8125rem] leading-snug', item.needsAttention ? 'text-warn' : 'text-ink-3')}>
                  {item.when.kind === 'unscheduled' ? item.detail : `${formatWhen(item.when)}. ${item.detail}`}
                </p>
              </div>
              <p
                className={cn(
                  'num shrink-0 text-right font-semibold',
                  item.direction === 'in' ? 'text-income' : 'text-ink',
                )}
              >
                {item.direction === 'in' ? '+' : '−'}
                {formatINR(item.amountPaise)}
                {item.category === 'income' ? (
                  <span className="block text-xs font-normal text-ink-3">expected</span>
                ) : null}
              </p>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export function goalStatusText(goal: GoalProgress): { text: string; tone: 'ok' | 'warn' | 'muted' } {
  switch (goal.status) {
    case 'complete':
      return { text: 'Reached', tone: 'ok' };
    case 'on_track':
      return { text: `On track for ${formatMonth(goal.targetDate!, 'long')}`, tone: 'ok' };
    case 'behind':
      return {
        text: `Needs ${formatINR(goal.requiredMonthlyPaise ?? 0)}/month to finish by ${formatMonth(goal.targetDate!, 'long')}`,
        tone: 'warn',
      };
    case 'no_deadline':
      return {
        text: goal.projectedCompletion
          ? `At ${formatINR(goal.monthlyContributionPaise)}/month, reached by ${formatMonth(goal.projectedCompletion, 'long')}`
          : 'No monthly contribution set',
        tone: 'muted',
      };
  }
}

export function GoalsPanel({ goals }: { goals: GoalProgress[] }) {
  return (
    <Panel aria-labelledby="goals-heading">
      <PanelHeader
        id="goals-heading"
        title="Goals"
        hint="Only confirmed contributions count"
        action={<Link to="/goals" className="shrink-0 text-sm font-medium text-accent hover:underline">Open</Link>}
      />
      <ul className="flex flex-col gap-5">
        {goals.map((goal) => {
          const status = goalStatusText(goal);
          return (
            <li key={goal.id}>
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-medium text-ink">{goal.name}</p>
                <p className="num text-sm text-ink-3">{formatPercentBp(goal.completionBp)}</p>
              </div>
              <Progress className="mt-2" valueBp={goal.completionBp} label={`${goal.name} progress`} />
              <p className="num mt-2 text-sm text-ink-2">
                {formatINR(goal.savedPaise)} <span className="text-ink-3">of {formatINR(goal.targetPaise)}</span>
              </p>
              <p
                className={cn(
                  'mt-0.5 text-[0.8125rem]',
                  status.tone === 'warn' && 'text-warn',
                  status.tone === 'ok' && 'text-income',
                  status.tone === 'muted' && 'text-ink-3',
                )}
              >
                {status.text}
              </p>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export function SavingsPlanPanel({
  lines,
  totalPaise,
}: {
  lines: DashboardSummary['savingsPlan'];
  totalPaise: number;
}) {
  const sorted = [...lines].sort((a, b) => b.plannedPaise - a.plannedPaise);
  const max = sorted[0]?.plannedPaise ?? 1;
  return (
    <Panel aria-labelledby="savings-plan-heading">
      <PanelHeader
        id="savings-plan-heading"
        title="Savings plan"
        action={<Link to="/budget" className="shrink-0 text-sm font-medium text-accent hover:underline">Plan</Link>}
        hint={
          <>
            <span className="num">{formatINR(totalPaise)}</span> a month planned for investing and goals
          </>
        }
      />
      <ul className="flex flex-col gap-3">
        {sorted.map((line) => (
          <li key={line.key} className="grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate text-ink-2">{line.label}</span>
            <span className="h-2 rounded-full bg-surface-2">
              <span
                className="block h-full rounded-full bg-[var(--chart-savings)]"
                style={{ width: `${(line.plannedPaise / max) * 100}%` }}
              />
            </span>
            <span className="num w-[4.75rem] text-right font-medium text-ink">{formatINR(line.plannedPaise)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const ACCOUNT_TYPE_LABEL = { salary: 'Salary account', savings: 'Savings account', current: 'Current account' } as const;

export function AccountsPanel({ accounts, totalPaise }: { accounts: AccountBalance[]; totalPaise: number }) {
  return (
    <Panel aria-labelledby="accounts-heading">
      <PanelHeader
        id="accounts-heading"
        title="Bank accounts"
        hint={
          <>
            <span className="num">{formatINR(totalPaise)}</span> across {accounts.length} accounts
          </>
        }
      />
      <ul className="flex flex-col divide-y divide-line">
        {accounts.map((account) => (
          <li key={account.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2">
              <Landmark className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-ink">{account.bankName}</p>
              <p className="text-[0.8125rem] text-ink-3">{ACCOUNT_TYPE_LABEL[account.accountType]}</p>
            </div>
            <p className="num font-semibold text-ink">{formatINR(account.balancePaise)}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
