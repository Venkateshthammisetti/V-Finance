import { formatINR, parseRupees } from '@vfin/shared';
import { contributionInputSchema } from '@vfin/shared/schemas';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useContributionSheet } from '@/stores/contributionSheetStore';
import { type GoalDto, useAddContribution, useGoals, useSetup } from './api';

const control =
  'h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink focus:border-accent focus:outline-none';

interface Values {
  goalId: string;
  kind: 'contribution' | 'withdrawal';
  amount: string;
  date: string;
  notes: string;
}

function ContributionForm({ goals, today, initialGoalId, onDone }: { goals: GoalDto[]; today: string; initialGoalId: string | null; onDone: (msg: string) => void }) {
  const add = useAddContribution();
  const key = useRef(crypto.randomUUID());
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, watch, setValue, setError, formState: { errors } } = useForm<Values>({
    defaultValues: { goalId: initialGoalId ?? goals[0]?.id ?? '', kind: 'contribution', amount: '', date: today, notes: '' },
  });
  const kind = watch('kind');
  const goal = goals.find((g) => g.id === watch('goalId'));

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    let amountPaise: number;
    try {
      amountPaise = parseRupees(values.amount);
    } catch {
      setError('amount', { message: 'Enter an amount in rupees' });
      return;
    }
    const parsed = contributionInputSchema.safeParse({ kind: values.kind, amountPaise, date: values.date, notes: values.notes });
    if (!parsed.success) {
      setError('amount', { message: parsed.error.issues[0]?.message ?? 'Check the amount' });
      return;
    }
    try {
      await add.mutateAsync({ goalId: values.goalId, input: parsed.data, idempotencyKey: key.current });
      key.current = crypto.randomUUID();
      onDone(values.kind === 'withdrawal' ? 'Withdrawal recorded' : 'Contribution recorded');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Saving failed. Try again');
    }
  });

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void onSubmit(e)} noValidate>
      <div role="radiogroup" aria-label="Kind" className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
        {(['contribution', 'withdrawal'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => setValue('kind', k)}
            className={cn('h-10 rounded-lg text-sm font-medium', kind === k ? 'bg-surface text-ink shadow-panel' : 'text-ink-3')}
          >
            {k === 'contribution' ? 'Add to goal' : 'Take out'}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contrib-goal" className="text-sm font-medium text-ink-2">Goal</label>
        <select id="contrib-goal" {...register('goalId')} className={control}>
          {goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        {goal ? <p className="num text-[0.8125rem] text-ink-3">{formatINR(goal.savedPaise)} saved of {formatINR(goal.targetPaise)}</p> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contrib-amount" className="text-sm font-medium text-ink-2">Amount</label>
        <input id="contrib-amount" {...register('amount')} inputMode="decimal" placeholder="0" aria-invalid={Boolean(errors.amount)} aria-describedby="contrib-amount-error" className={cn(control, 'num text-xl font-semibold')} />
        {errors.amount ? <span id="contrib-amount-error" className="text-sm text-expense">{errors.amount.message}</span> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contrib-date" className="text-sm font-medium text-ink-2">Date</label>
        <input id="contrib-date" type="date" {...register('date')} className={control} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contrib-notes" className="text-sm font-medium text-ink-2">Notes</label>
        <input id="contrib-notes" {...register('notes')} placeholder="Optional" maxLength={500} className={control} />
      </div>
      <p className="text-[0.8125rem] text-ink-3">
        Recording this sets the money aside for the goal. It doesn't move money between your accounts. If you move it to another account, record a transfer too.
      </p>
      {formError ? <p role="alert" className="text-sm text-expense">{formError}</p> : null}
      <Button type="submit" size="lg" disabled={add.isPending}>{add.isPending ? 'Saving…' : kind === 'withdrawal' ? 'Record withdrawal' : 'Record contribution'}</Button>
    </form>
  );
}

export function ContributionSheet({ onSaved }: { onSaved: (message: string) => void }) {
  const { open, goalId, close } = useContributionSheet();
  const { data: goals } = useGoals();
  const { data: setup } = useSetup();
  return (
    <Sheet open={open} onOpenChange={(next) => !next && close()}>
      <SheetContent title="Goal contribution" description="Only contributions you confirm count towards a goal.">
        {goals?.length && setup ? (
          <ContributionForm
            key={`${goalId ?? 'any'}-${String(open)}`}
            goals={goals}
            today={setup.today}
            initialGoalId={goalId}
            onDone={(msg) => {
              close();
              onSaved(msg);
            }}
          />
        ) : (
          <p className="text-sm text-ink-3">Loading your goals…</p>
        )}
      </SheetContent>
    </Sheet>
  );
}
