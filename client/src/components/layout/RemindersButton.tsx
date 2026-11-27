import { formatINR, formatMonth, parseDateKey, parseRupees } from '@vfin/shared';
import { Bell, BellRing, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { type ReminderStatus, useIsLive, useReminderActions, useReminders, useSetup } from '@/features/finance/api';
import { cn } from '@/lib/utils';

const STATUS_LABEL: Record<ReminderStatus, string> = {
  overdue: 'Overdue',
  today: 'Today',
  soon: 'This week',
  later: 'Later',
  undated: 'Needs a date',
};

function shortDate(key: string | null) {
  if (!key) return null;
  const d = parseDateKey(key);
  return `${d.day} ${formatMonth(d)}`;
}

const control = 'h-11 w-full rounded-xl border border-line bg-surface px-3 text-[0.9375rem] text-ink focus:border-accent focus:outline-none';

function AddReminder({ today, onDone }: { today: string; onDone: () => void }) {
  const { create } = useReminderActions();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!title.trim()) {
      setError('Enter what to remind you about');
      return;
    }
    let amountPaise: number | null = null;
    try {
      amountPaise = amount.trim() ? parseRupees(amount) : null;
    } catch {
      setError('Enter the amount in rupees');
      return;
    }
    try {
      await create.mutateAsync({ title: title.trim(), date, amountPaise, repeatMonthly: repeat, notes: '' });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Saving failed');
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line p-3">
      <label className="sr-only" htmlFor="rem-title">What</label>
      <input id="rem-title" placeholder="What to remember" value={title} onChange={(e) => setTitle(e.target.value)} className={control} />
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="sr-only" htmlFor="rem-date">Date</label>
          <input id="rem-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={control} />
        </div>
        <div>
          <label className="sr-only" htmlFor="rem-amount">Amount (optional)</label>
          <input id="rem-amount" inputMode="decimal" placeholder="Amount (optional)" value={amount} onChange={(e) => setAmount(e.target.value)} className={cn(control, 'num')} />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm text-ink-2">
        <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} className="size-4 accent-[var(--accent)]" />
        Repeat every month
      </label>
      {error ? <p role="alert" className="text-sm text-expense">{error}</p> : null}
      <Button onClick={() => void submit()} disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Add reminder'}</Button>
    </div>
  );
}

/** Bell with a count of reminders that need attention now (overdue, today, this week, undated). */
export function RemindersButton({ className }: { className?: string }) {
  const live = useIsLive();
  const { data: reminders } = useReminders();
  const { data: setup } = useSetup();
  const { dismiss, remove } = useReminderActions();
  const [adding, setAdding] = useState(false);
  if (!live || !setup?.seeded) return null;

  const urgent = (reminders ?? []).filter((r) => r.status !== 'later').length;
  const Icon = urgent ? BellRing : Bell;

  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          type="button"
          className={cn('relative grid size-10 place-items-center rounded-xl text-ink-2 hover:bg-surface-2', className)}
          aria-label={urgent ? `Reminders, ${urgent} need attention` : 'Reminders'}
        >
          <Icon className="size-5" />
          {urgent ? (
            <span className="num absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-expense px-1 text-[0.625rem] font-semibold leading-4 text-white">
              {urgent}
            </span>
          ) : null}
        </button>
      </SheetTrigger>
      <SheetContent title="Reminders" description="Bills, SIPs, income windows and your own reminders. Reminders only appear here; nothing is paid automatically.">
        <div className="flex max-h-[calc(100dvh-12rem)] flex-col gap-3 overflow-y-auto">
          {adding ? (
            <AddReminder today={setup.today} onDone={() => setAdding(false)} />
          ) : (
            <Button variant="outline" onClick={() => setAdding(true)}><Plus />Add a reminder</Button>
          )}
          {reminders?.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {reminders.map((r) => (
                <li key={r.key} className="flex items-start gap-3 py-3">
                  <span
                    className={cn(
                      'mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-medium',
                      r.status === 'overdue' && 'bg-warn-soft text-expense',
                      (r.status === 'today' || r.status === 'undated') && 'bg-warn-soft text-warn',
                      r.status === 'soon' && 'bg-accent-soft text-accent',
                      r.status === 'later' && 'bg-surface-2 text-ink-3',
                    )}
                  >
                    {STATUS_LABEL[r.status]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink">{r.title}</p>
                    <p className="text-[0.8125rem] text-ink-3">
                      {[shortDate(r.date), r.detail].filter(Boolean).join('. ')}
                    </p>
                  </div>
                  {r.amountPaise ? (
                    <span className={cn('num shrink-0 text-sm font-medium', r.direction === 'in' ? 'text-income' : 'text-ink')}>
                      {r.direction === 'in' ? '+' : ''}{formatINR(r.amountPaise)}
                    </span>
                  ) : null}
                  {r.source === 'custom' && r.id ? (
                    <Button variant="ghost" size="icon" className="size-9" aria-label={`Delete reminder ${r.title}`} onClick={() => remove.mutate(r.id!)}>
                      <Trash2 />
                    </Button>
                  ) : (
                    <Button variant="ghost" size="icon" className="size-9" aria-label={`Dismiss ${r.title}`} onClick={() => dismiss.mutate(r.key)}>
                      <X />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-3">Nothing coming up.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
