import { formatINR, formatMonth, formatPercentBp, parseDateKey, parseRupees, parseYearMonthKey } from '@vfin/shared';
import { goalInputSchema } from '@vfin/shared/schemas';
import { ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { Progress } from '@/components/ui/progress';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { goalStatusText } from '@/features/dashboard/ListPanels';
import { type GoalDto, useDeleteContribution, useGoals, useSaveGoal } from '@/features/finance/api';
import { FinanceGate } from '@/features/finance/components';
import { cn } from '@/lib/utils';
import { useContributionSheet } from '@/stores/contributionSheetStore';

const control =
  'h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink focus:border-accent focus:outline-none';

function shortDate(key: string) {
  const d = parseDateKey(key);
  return `${d.day} ${formatMonth(d)} ${d.year}`;
}

function GoalCard({ goal, onEdit }: { goal: GoalDto; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  const openFor = useContributionSheet((s) => s.openFor);
  const remove = useDeleteContribution();
  const toast = useToast((s) => s.show);
  const status = goalStatusText(goal);

  return (
    <Panel aria-labelledby={`goal-${goal.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`goal-${goal.id}`} className="text-[1.0625rem] font-semibold text-ink">{goal.name}</h2>
          <p className="text-sm text-ink-3">
            {goal.targetMonth ? `By ${formatMonth(parseYearMonthKey(goal.targetMonth), 'long')}` : 'No target date'}
            {`. ${formatINR(goal.monthlyContributionPaise)} a month planned`}
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onEdit} aria-label={`Edit ${goal.name}`}>
          <Pencil />
        </Button>
      </div>

      <p className="num mt-4 text-[1.75rem] font-semibold tracking-[-0.03em] text-ink">
        {formatINR(goal.savedPaise)}
        <span className="ml-2 text-base font-normal text-ink-3">of {formatINR(goal.targetPaise)}</span>
      </p>
      <Progress className="mt-3" valueBp={goal.completionBp} label={`${goal.name} progress`} />
      <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
        <div>
          <dt className="text-ink-3">Done</dt>
          <dd className="num font-medium text-ink">{formatPercentBp(goal.completionBp)}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Remaining</dt>
          <dd className="num font-medium text-ink">{formatINR(goal.remainingPaise)}</dd>
        </div>
        <div>
          <dt className="text-ink-3">{goal.requiredMonthlyPaise !== null ? 'Needed a month' : 'Months left'}</dt>
          <dd className="num font-medium text-ink">
            {goal.requiredMonthlyPaise !== null ? formatINR(goal.requiredMonthlyPaise) : '—'}
          </dd>
        </div>
      </dl>
      <p className={cn('mt-3 text-sm', status.tone === 'warn' ? 'text-warn' : status.tone === 'ok' ? 'text-income' : 'text-ink-3')}>{status.text}</p>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => openFor(goal.id)}>
          <Plus />
          Add contribution
        </Button>
        <Button variant="ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          History ({goal.contributions.length})
          <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
        </Button>
      </div>

      {open ? (
        goal.contributions.length ? (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
            {goal.contributions.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block text-ink">{shortDate(c.date)}</span>
                  <span className="block truncate text-[0.8125rem] text-ink-3">
                    {c.source === 'allocation' ? 'From monthly allocation' : 'Manual'}
                    {c.notes ? `. ${c.notes}` : ''}
                  </span>
                </span>
                <span className={cn('num font-medium', c.kind === 'withdrawal' ? 'text-expense' : 'text-income')}>
                  {c.kind === 'withdrawal' ? '−' : '+'}
                  {formatINR(c.amountPaise)}
                </span>
                {c.source === 'manual' ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remove this contribution"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(c.id, { onSuccess: () => toast('Contribution removed') })}
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-3">No contributions yet.</p>
        )
      ) : null}
    </Panel>
  );
}

interface GoalFormValues {
  name: string;
  target: string;
  monthly: string;
  targetMonth: string;
}

function GoalSheet({ goal, open, onOpenChange }: { goal: GoalDto | null; open: boolean; onOpenChange: (v: boolean) => void }) {
  const save = useSaveGoal();
  const toast = useToast((s) => s.show);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<GoalFormValues>({
    values: {
      name: goal?.name ?? '',
      target: goal ? String(goal.targetPaise / 100) : '',
      monthly: goal ? String(goal.monthlyContributionPaise / 100) : '',
      targetMonth: goal?.targetMonth ?? '',
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    let targetPaise: number;
    let monthlyContributionPaise: number;
    try {
      targetPaise = parseRupees(v.target);
    } catch {
      setError('target', { message: 'Enter the target in rupees' });
      return;
    }
    try {
      monthlyContributionPaise = v.monthly.trim() ? parseRupees(v.monthly) : 0;
    } catch {
      setError('monthly', { message: 'Enter the monthly amount in rupees' });
      return;
    }
    const parsed = goalInputSchema.safeParse({ name: v.name, targetPaise, monthlyContributionPaise, targetMonth: v.targetMonth || null });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(issue?.path[0] === 'name' ? 'name' : 'target', { message: issue?.message ?? 'Check the goal' });
      return;
    }
    await save.mutateAsync({ id: goal?.id, input: parsed.data });
    onOpenChange(false);
    toast(goal ? 'Goal updated' : 'Goal added');
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={goal ? 'Edit goal' : 'New goal'}>
        <form className="flex flex-col gap-4" onSubmit={(e) => void onSubmit(e)} noValidate>
          {([
            ['name', 'Name', 'text'],
            ['target', 'Target amount', 'decimal'],
            ['monthly', 'Monthly contribution', 'decimal'],
          ] as const).map(([field, label, mode]) => (
            <div key={field} className="flex flex-col gap-1.5">
              <label htmlFor={`goal-${field}`} className="text-sm font-medium text-ink-2">{label}</label>
              <input id={`goal-${field}`} {...register(field)} inputMode={mode === 'decimal' ? 'decimal' : 'text'} className={cn(control, mode === 'decimal' && 'num')} />
              {errors[field] ? <span className="text-sm text-expense">{errors[field]?.message}</span> : null}
            </div>
          ))}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="goal-month" className="text-sm font-medium text-ink-2">Target month (optional)</label>
            <input id="goal-month" type="month" {...register('targetMonth')} className={control} />
          </div>
          {save.isError ? <p role="alert" className="text-sm text-expense">{save.error.message}</p> : null}
          <Button type="submit" size="lg" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save goal'}</Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function GoalsContent() {
  const { data: goals, isPending, isError, error } = useGoals();
  const [editing, setEditing] = useState<GoalDto | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const total = goals?.reduce((s, g) => s + g.savedPaise, 0) ?? 0;

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">Goals</h1>
          {goals ? <p className="num text-[0.9375rem] text-ink-3">{formatINR(total)} set aside across {goals.length} goals</p> : null}
        </div>
        <Button variant="outline" onClick={() => { setEditing(null); setSheetOpen(true); }}>
          <Plus />
          New goal
        </Button>
      </header>
      {isPending ? <div className="h-48 animate-pulse rounded-panel border border-line bg-surface" /> : null}
      {isError ? <p className="text-sm text-expense">{error.message}</p> : null}
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
        {goals?.map((g) => <GoalCard key={g.id} goal={g} onEdit={() => { setEditing(g); setSheetOpen(true); }} />)}
      </div>
      <GoalSheet goal={editing} open={sheetOpen} onOpenChange={setSheetOpen} />
    </div>
  );
}

export function GoalsPage() {
  return (
    <FinanceGate title="Goals">
      <GoalsContent />
    </FinanceGate>
  );
}
