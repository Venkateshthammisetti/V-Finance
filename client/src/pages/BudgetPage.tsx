import { type AllocationBudgetLine, formatINR, formatMonth, parseRupees, parseYearMonthKey } from '@vfin/shared';
import { budgetUpdateSchema } from '@vfin/shared/schemas';
import { ArrowDown, ArrowUp, CircleCheck, Info, Undo2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import {
  type AllocationView,
  useAllocation,
  useBudget,
  useConfirmAllocation,
  useSetup,
  useUndoAllocation,
  useUpdateBudget,
} from '@/features/finance/api';
import { FinanceGate, MonthSwitcher, currentMonthKey } from '@/features/finance/components';
import { cn } from '@/lib/utils';

const KIND_LABEL: Record<AllocationBudgetLine['kind'], string> = {
  spend: 'Spending',
  invest: 'Investing',
  save: 'Goal',
  reserve: 'Reserve',
  buffer: 'Buffer',
};

const moneyInput =
  'num h-10 w-28 rounded-lg border border-line bg-surface px-2.5 text-right text-[0.9375rem] text-ink focus:border-accent focus:outline-none aria-[invalid=true]:border-expense';

function rupeeText(paise: number) {
  return String(paise / 100);
}

function LedgerRow({ label, value, sign = '', strong = false }: { label: string; value: number; sign?: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between gap-3 py-2', strong && 'font-semibold text-ink')}>
      <dt className={strong ? '' : 'text-ink-2'}>{label}</dt>
      <dd className="num">{sign}{formatINR(value)}</dd>
    </div>
  );
}

function AllocationPanel({ view, isCurrentMonth }: { view: AllocationView; isCurrentMonth: boolean }) {
  const confirm = useConfirmAllocation();
  const undo = useUndoAllocation();
  const toast = useToast((s) => s.show);
  const key = useRef(crypto.randomUUID());
  // Starts from the recommendation; the parent remounts this panel when the recommendation changes.
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(view.lines.map((l) => [l.key, l.recommendedPaise ? rupeeText(l.recommendedPaise) : ''])),
  );
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => {
    const out: { key: string; amountPaise: number }[] = [];
    const bad = new Set<string>();
    for (const line of view.lines) {
      const text = (amounts[line.key] ?? '').trim();
      if (!text) continue;
      try {
        const paise = parseRupees(text);
        if (paise > 0) out.push({ key: line.key, amountPaise: paise });
      } catch {
        bad.add(line.key);
      }
    }
    return { lines: out, bad, total: out.reduce((s, l) => s + l.amountPaise, 0) };
  }, [amounts, view.lines]);

  const over = parsed.total > view.allocatablePaise;

  const onConfirm = async () => {
    setError(null);
    try {
      await confirm.mutateAsync({ month: view.monthKey, lines: parsed.lines, idempotencyKey: key.current });
      key.current = crypto.randomUUID();
      toast('Allocation confirmed');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Confirming failed. Try again');
    }
  };

  return (
    <Panel aria-labelledby="allocation-heading">
      <PanelHeader
        id="allocation-heading"
        title={view.stage === 'final' ? 'Recommended allocation' : 'Salary-stage plan'}
        hint={
          view.stage === 'final'
            ? 'Based on money actually received this month. Nothing moves until you confirm.'
            : 'Provisional until academy collections close. Nothing moves until you confirm.'
        }
        action={
          <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-medium', view.stage === 'final' ? 'bg-accent-soft text-income' : 'bg-surface-2 text-ink-2')}>
            {view.stage === 'final' ? 'Ready' : 'Provisional'}
          </span>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <dl className="divide-y divide-line text-[0.9375rem]">
          <LedgerRow label="Income received" value={view.receivedPaise} />
          <LedgerRow label="Academy costs paid" value={view.academyCostsPaise} sign="−" />
          <LedgerRow label="Personal spending so far" value={view.personalSpentPaise} sign="−" />
          {isCurrentMonth ? <LedgerRow label="Rest of personal budget" value={view.personalRemainingPaise} sign="−" /> : null}
          <LedgerRow label="Buffer" value={view.bufferPaise} sign="−" />
          {view.alreadyAllocatedPaise ? <LedgerRow label="Already allocated" value={view.alreadyAllocatedPaise} sign="−" /> : null}
          <LedgerRow label="Available to allocate" value={view.allocatablePaise} strong />
          {view.freeCashPaise < view.monthSurplusPaise ? (
            <p className="py-2 text-[0.8125rem] text-warn">Limited by free cash in the bank ({formatINR(Math.max(view.freeCashPaise, 0))}) after set-asides and the card bill.</p>
          ) : null}
        </dl>

        <div>
          <ul className="flex flex-col gap-2">
            {view.lines.map((line) => (
              <li key={line.key} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <label htmlFor={`alloc-${line.key}`} className="block truncate font-medium text-ink">{line.label}</label>
                  <p className="num text-[0.8125rem] text-ink-3">
                    {line.remainingPaise === 0
                      ? `Done for the month (${formatINR(line.donePaise)})`
                      : `${formatINR(line.remainingPaise)} left of ${formatINR(line.plannedPaise)}`}
                    {line.shortfallPaise > 0 && line.remainingPaise > 0 ? <span className="text-warn">. Short {formatINR(line.shortfallPaise)}</span> : null}
                  </p>
                </div>
                <input
                  id={`alloc-${line.key}`}
                  inputMode="decimal"
                  disabled={line.remainingPaise === 0}
                  value={amounts[line.key] ?? ''}
                  onChange={(e) => setAmounts((a) => ({ ...a, [line.key]: e.target.value }))}
                  aria-invalid={parsed.bad.has(line.key)}
                  placeholder="0"
                  className={cn(moneyInput, 'disabled:opacity-50')}
                />
              </li>
            ))}
          </ul>
          <p className={cn('num mt-3 text-sm', over ? 'text-expense' : 'text-ink-3')}>
            Confirming {formatINR(parsed.total)} of {formatINR(view.allocatablePaise)} available
            {view.unallocatedPaise > 0 ? `. ${formatINR(view.unallocatedPaise)} is left unallocated` : ''}
          </p>
          {error ? <p role="alert" className="mt-2 text-sm text-expense">{error}</p> : null}
          <Button
            className="mt-3 w-full"
            size="lg"
            onClick={() => void onConfirm()}
            disabled={confirm.isPending || over || parsed.bad.size > 0 || parsed.lines.length === 0}
          >
            {confirm.isPending ? 'Confirming…' : 'Confirm allocation'}
          </Button>
        </div>
      </div>

      {view.notes.length ? (
        <ul className="mt-5 flex flex-col gap-1.5 border-t border-line pt-4">
          {view.notes.map((n) => (
            <li key={n} className="flex gap-2 text-[0.8125rem] text-ink-3"><Info className="mt-0.5 size-3.5 shrink-0" />{n}</li>
          ))}
        </ul>
      ) : null}

      {view.confirmed.length ? (
        <section className="mt-5 border-t border-line pt-4" aria-labelledby="confirmed-heading">
          <h3 id="confirmed-heading" className="mb-2 text-sm font-medium text-ink-2">Confirmed this month</h3>
          <ul className="flex flex-col gap-1">
            {view.confirmed.map((c) => (
              <li key={c.id} className="flex items-center gap-3 text-sm">
                <CircleCheck className="size-4 text-income" />
                <span className="flex-1 text-ink">{c.label}</span>
                <span className="num font-medium">{formatINR(c.amountPaise)}</span>
                <Button variant="ghost" size="icon" aria-label={`Undo ${c.label}`} disabled={undo.isPending} onClick={() => undo.mutate(c.id, { onSuccess: () => toast('Allocation undone') })}>
                  <Undo2 />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Panel>
  );
}

function BudgetEditor({ lines }: { lines: AllocationBudgetLine[] }) {
  const update = useUpdateBudget();
  const toast = useToast((s) => s.show);
  const [draft, setDraft] = useState(() => lines.map((l) => ({ ...l, amount: rupeeText(l.plannedPaise) })));
  const [error, setError] = useState<string | null>(null);

  const ordered = [...draft].sort((a, b) => {
    const allocated = (k: string) => (k === 'spend' || k === 'buffer' ? 0 : 1);
    return allocated(a.kind) - allocated(b.kind) || a.priority - b.priority;
  });
  const allocatedOrder = ordered.filter((l) => l.kind !== 'spend' && l.kind !== 'buffer');
  const total = draft.reduce((s, l) => {
    try {
      return s + parseRupees(l.amount || '0');
    } catch {
      return s;
    }
  }, 0);

  const move = (key: string, delta: number) => {
    const order = allocatedOrder.map((l) => l.key);
    const i = order.indexOf(key);
    const j = i + delta;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j]!, order[i]!];
    setDraft((d) => d.map((l) => (order.includes(l.key) ? { ...l, priority: order.indexOf(l.key) + 1 } : l)));
  };

  const onSave = async () => {
    setError(null);
    try {
      const body = { lines: draft.map(({ amount, ...l }) => ({ ...l, plannedPaise: parseRupees(amount || '0') })) };
      const parsed = budgetUpdateSchema.safeParse(body);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Check the budget');
        return;
      }
      await update.mutateAsync(parsed.data);
      toast('Budget saved');
    } catch (e) {
      setError(e instanceof Error && !(e instanceof RangeError) ? e.message : 'Enter amounts in rupees');
    }
  };

  return (
    <Panel aria-labelledby="budget-heading">
      <PanelHeader id="budget-heading" title="Monthly budget" hint={<>Planned <span className="num">{formatINR(total)}</span> a month. Lines are filled in this order when money is short.</>} />
      <ul className="flex flex-col gap-2">
        {ordered.map((line) => {
          const allocated = line.kind !== 'spend' && line.kind !== 'buffer';
          const position = allocatedOrder.findIndex((l) => l.key === line.key);
          return (
            <li key={line.key} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2">
              <span className="num w-6 text-center text-sm text-ink-3">{allocated ? position + 1 : ''}</span>
              <div className="min-w-0 flex-1">
                <label htmlFor={`budget-${line.key}`} className="block truncate font-medium text-ink">{line.label}</label>
                <span className="text-xs text-ink-3">{KIND_LABEL[line.kind]}</span>
              </div>
              {allocated ? (
                <span className="flex">
                  <Button variant="ghost" size="icon" className="size-9" aria-label={`Move ${line.label} up`} disabled={position === 0} onClick={() => move(line.key, -1)}><ArrowUp /></Button>
                  <Button variant="ghost" size="icon" className="size-9" aria-label={`Move ${line.label} down`} disabled={position === allocatedOrder.length - 1} onClick={() => move(line.key, 1)}><ArrowDown /></Button>
                </span>
              ) : null}
              <input
                id={`budget-${line.key}`}
                inputMode="decimal"
                value={line.amount}
                onChange={(e) => setDraft((d) => d.map((l) => (l.key === line.key ? { ...l, amount: e.target.value } : l)))}
                className={moneyInput}
              />
            </li>
          );
        })}
      </ul>
      {error ? <p role="alert" className="mt-3 text-sm text-expense">{error}</p> : null}
      <Button className="mt-4" variant="outline" onClick={() => void onSave()} disabled={update.isPending}>
        {update.isPending ? 'Saving…' : 'Save budget'}
      </Button>
    </Panel>
  );
}

function BudgetContent() {
  const { data: setup } = useSetup();
  const thisMonth = currentMonthKey(setup?.today);
  const [month, setMonth] = useState(thisMonth);
  const allocation = useAllocation(month);
  const budget = useBudget();

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">Budget and allocation</h1>
      <MonthSwitcher month={month} onChange={(m) => setMonth(m > thisMonth ? thisMonth : m)} />
      {allocation.isPending ? <div className="h-64 animate-pulse rounded-panel border border-line bg-surface" /> : null}
      {allocation.isError ? <p className="text-sm text-expense">{allocation.error.message}</p> : null}
      {allocation.data ? (
        <AllocationPanel
          key={allocation.data.lines.map((l) => `${l.key}:${l.recommendedPaise}`).join('|')}
          view={allocation.data}
          isCurrentMonth={month === thisMonth}
        />
      ) : null}
      {month !== thisMonth ? (
        <p className="text-sm text-ink-3">Showing {formatMonth(parseYearMonthKey(month), 'long')}. Past months use their final figures.</p>
      ) : null}
      {budget.data ? <BudgetEditor key={budget.data.map((l) => `${l.key}:${l.plannedPaise}:${l.priority}`).join('|')} lines={budget.data} /> : null}
    </div>
  );
}

export function BudgetPage() {
  return (
    <FinanceGate title="Budget and allocation">
      <BudgetContent />
    </FinanceGate>
  );
}
