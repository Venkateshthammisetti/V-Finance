import { type CardBillStatus, formatINR, formatMonth, formatPercentBp, parseDateKey, parseRupees } from '@vfin/shared';
import { creditCardInputSchema } from '@vfin/shared/schemas';
import { CircleAlert, CreditCard, FileText, Wallet } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { Progress } from '@/components/ui/progress';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { type CardDto, useCards, useNameLookup, useSaveCard } from '@/features/finance/api';
import { FinanceGate } from '@/features/finance/components';
import { cn } from '@/lib/utils';
import { useTransactionSheet } from '@/stores/transactionSheetStore';

const STATUS: Record<CardBillStatus, { label: string; tone: 'ok' | 'warn' | 'bad' | 'muted' }> = {
  no_statement: { label: 'No statement entered', tone: 'muted' },
  unpaid: { label: 'Unpaid', tone: 'warn' },
  minimum_paid: { label: 'Minimum paid', tone: 'warn' },
  paid: { label: 'Paid', tone: 'ok' },
  overdue: { label: 'Overdue', tone: 'bad' },
};

function longDate(key: string | null) {
  if (!key) return 'Not set';
  const d = parseDateKey(key);
  return `${d.day} ${formatMonth(d)} ${d.year}`;
}

const control = 'h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink focus:border-accent focus:outline-none';

interface StatementValues {
  name: string;
  bankName: string;
  creditLimit: string;
  billingDay: string;
  statementDate: string;
  statementBalance: string;
  minimumDue: string;
  dueDate: string;
}

const toText = (paise: number | null) => (paise === null ? '' : String(paise / 100));
const toPaise = (text: string) => (text.trim() ? parseRupees(text) : null);

function StatementSheet({ card, open, onOpenChange }: { card: CardDto; open: boolean; onOpenChange: (v: boolean) => void }) {
  const save = useSaveCard();
  const toast = useToast((s) => s.show);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit } = useForm<StatementValues>({
    values: {
      name: card.name,
      bankName: card.bankName ?? '',
      creditLimit: toText(card.creditLimitPaise),
      billingDay: card.billingDay ? String(card.billingDay) : '',
      statementDate: card.statementDate ?? '',
      statementBalance: toText(card.statementBalancePaise),
      minimumDue: toText(card.minimumDuePaise),
      dueDate: card.dueDate ?? '',
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    let input;
    try {
      input = {
        name: v.name,
        bankName: v.bankName.trim() || null,
        creditLimitPaise: toPaise(v.creditLimit),
        billingDay: v.billingDay ? Number(v.billingDay) : null,
        statementDate: v.statementDate || null,
        statementBalancePaise: toPaise(v.statementBalance),
        minimumDuePaise: toPaise(v.minimumDue),
        dueDate: v.dueDate || null,
      };
    } catch {
      setError('Enter amounts in rupees');
      return;
    }
    const parsed = creditCardInputSchema.safeParse(input);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the details');
      return;
    }
    try {
      await save.mutateAsync({ id: card.id, input: parsed.data });
      onOpenChange(false);
      toast('Card details saved');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Saving failed');
    }
  });

  const field = (id: keyof StatementValues, label: string, type: 'text' | 'date' | 'money' | 'day' = 'text') => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`card-${id}`} className="text-sm font-medium text-ink-2">{label}</label>
      <input
        id={`card-${id}`}
        type={type === 'date' ? 'date' : 'text'}
        inputMode={type === 'money' ? 'decimal' : type === 'day' ? 'numeric' : undefined}
        {...register(id)}
        className={cn(control, type === 'money' && 'num')}
      />
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Card details and statement" description="Entering a statement never marks the bill as paid. Only payments you record do.">
        <form className="flex max-h-[calc(100dvh-10rem)] flex-col gap-4 overflow-y-auto" onSubmit={(e) => void onSubmit(e)} noValidate>
          <div className="grid grid-cols-2 gap-3">
            {field('name', 'Card name')}
            {field('bankName', 'Bank')}
            {field('creditLimit', 'Credit limit', 'money')}
            {field('billingDay', 'Billing day', 'day')}
          </div>
          <h3 className="mt-1 text-sm font-semibold text-ink">Latest statement</h3>
          <div className="grid grid-cols-2 gap-3">
            {field('statementDate', 'Statement date', 'date')}
            {field('statementBalance', 'Total due', 'money')}
            {field('minimumDue', 'Minimum due', 'money')}
            {field('dueDate', 'Due date', 'date')}
          </div>
          {error ? <p role="alert" className="text-sm text-expense">{error}</p> : null}
          <Button type="submit" size="lg" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function CardPanel({ card }: { card: CardDto }) {
  const [editing, setEditing] = useState(false);
  const openCreate = useTransactionSheet((s) => s.openCreate);
  const { accounts } = useNameLookup();
  const status = STATUS[card.status];

  return (
    <Panel aria-labelledby={`card-${card.id}`}>
      <PanelHeader
        id={`card-${card.id}`}
        title={card.name}
        hint={card.bankName ?? 'Bank not set'}
        action={
          <span
            className={cn(
              'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
              status.tone === 'ok' && 'bg-accent-soft text-income',
              status.tone === 'warn' && 'bg-warn-soft text-warn',
              status.tone === 'bad' && 'bg-warn-soft text-expense',
              status.tone === 'muted' && 'bg-surface-2 text-ink-2',
            )}
          >
            {status.label}
          </span>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-sm text-ink-3">{card.statementBalancePaise === null ? 'Outstanding' : 'Still owed on this statement'}</p>
          <p className="num mt-1 text-[2rem] font-semibold tracking-[-0.03em] text-ink">{formatINR(card.amountDuePaise)}</p>
          {card.minimumRemainingPaise > 0 ? (
            <p className="num text-sm text-ink-2">Minimum still due {formatINR(card.minimumRemainingPaise)}</p>
          ) : null}
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-ink-3">Due date</dt>
            <dd className="font-medium text-ink">{longDate(card.dueDate)}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Total outstanding</dt>
            <dd className="num font-medium text-ink">{formatINR(card.outstandingPaise)}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Statement</dt>
            <dd className="font-medium text-ink">{card.statementBalancePaise === null ? 'Not entered' : `${formatINR(card.statementBalancePaise)}, ${longDate(card.statementDate)}`}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Credit limit</dt>
            <dd className="num font-medium text-ink">{card.creditLimitPaise ? formatINR(card.creditLimitPaise) : 'Not set'}</dd>
          </div>
        </dl>
      </div>

      {card.utilisationBp !== null ? (
        <div className="mt-4">
          <p className="num mb-1.5 text-sm text-ink-3">{formatPercentBp(card.utilisationBp)} of your limit in use</p>
          <Progress valueBp={card.utilisationBp} tone="accent" label="Credit used" />
        </div>
      ) : null}

      {card.status === 'no_statement' ? (
        <p className="mt-4 flex gap-2 text-sm text-warn">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          Add the statement and due date to get a reminder before the bill is due.
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={() => openCreate('card_payment')} disabled={card.outstandingPaise <= 0}>
          <Wallet />
          Record a payment
        </Button>
        <Button variant="outline" onClick={() => setEditing(true)}>
          <FileText />
          {card.statementBalancePaise === null ? 'Add statement' : 'Update statement'}
        </Button>
      </div>

      <section className="mt-5 border-t border-line pt-4" aria-labelledby={`payments-${card.id}`}>
        <h3 id={`payments-${card.id}`} className="mb-2 text-sm font-medium text-ink-2">Payment history</h3>
        {card.payments.length ? (
          <ul className="divide-y divide-line text-sm">
            {card.payments.map((p) => (
              <li key={p.id} className="flex justify-between gap-3 py-2">
                <span className="text-ink-2">{longDate(p.date)}, from {p.accountId ? (accounts.get(p.accountId)?.name ?? 'account') : 'account'}</span>
                <span className="num font-medium text-ink">{formatINR(p.amountPaise)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-3">No payments recorded yet. The bill stays unpaid until you record one.</p>
        )}
      </section>

      <StatementSheet card={card} open={editing} onOpenChange={setEditing} />
    </Panel>
  );
}

function CardsContent() {
  const { data: cards, isPending, isError, error } = useCards();
  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">Credit cards</h1>
      {isPending ? <div className="h-64 animate-pulse rounded-panel border border-line bg-surface" /> : null}
      {isError ? <p className="text-sm text-expense">{error.message}</p> : null}
      {cards?.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-ink-3"><CreditCard className="size-4" />No credit cards.</p>
      ) : null}
      {cards?.map((card) => <CardPanel key={card.id} card={card} />)}
    </div>
  );
}

export function CardsPage() {
  return (
    <FinanceGate title="Credit cards">
      <CardsContent />
    </FinanceGate>
  );
}
