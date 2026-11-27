import {
  addMonths,
  toISTYearMonth,
  categoryLabel,
  formatINR,
  formatMonth,
  formatYearMonthKey,
  parseDateKey,
  parseYearMonthKey,
  paymentMethodLabel,
} from '@vfin/shared';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  LogIn,
  Repeat,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { cn } from '@/lib/utils';
import { useTransactionSheet } from '@/stores/transactionSheetStore';
import { type TransactionDto, useInvestments, useIsLive, useNameLookup, useSetup } from './api';

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const ym = parseYearMonthKey(month);
  const go = (delta: number) => onChange(formatYearMonthKey(addMonths(ym, delta)));
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="icon" onClick={() => go(-1)} aria-label={`Previous month, ${formatMonth(addMonths(ym, -1), 'long')}`}>
        <ChevronLeft />
      </Button>
      <p className="min-w-36 text-center font-semibold text-ink" aria-live="polite">{formatMonth(ym, 'long')}</p>
      <Button variant="ghost" size="icon" onClick={() => go(1)} aria-label={`Next month, ${formatMonth(addMonths(ym, 1), 'long')}`}>
        <ChevronRight />
      </Button>
    </div>
  );
}

/** The current month in IST, from the server's "today" when available. */
export function currentMonthKey(today: string | undefined): string {
  return today ? today.slice(0, 7) : formatYearMonthKey(toISTYearMonth(new Date()));
}

/**
 * Wraps pages that need the live API: explains demo mode, and asks for the
 * opening-figures import before anything can be recorded.
 */
export function FinanceGate({ title, children }: { title: string; children: ReactNode }) {
  const live = useIsLive();
  const { data: setup, isPending, isError, error } = useSetup();

  const page = (body: ReactNode) => (
    <div className="flex flex-col gap-5">
      <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">{title}</h1>
      {body}
    </div>
  );

  if (!live) {
    return page(
      <EmptyState icon={LogIn} title="Sign in to see your records">
        Demo mode shows sample figures on Home only. Connect Firebase and sign in to record and view transactions.
      </EmptyState>,
    );
  }
  if (isPending) return page(<div className="h-40 animate-pulse rounded-panel border border-line bg-surface" />);
  if (isError) return page(<p className="text-sm text-expense">{error.message}</p>);
  if (!setup.seeded) {
    return page(
      <EmptyState
        icon={Upload}
        title="Import your opening figures first"
        action={<Button asChild variant="outline"><Link to="/">Go to Home</Link></Button>}
      >
        Your balances start from the opening figures. Import them on Home, then record transactions here.
      </EmptyState>,
    );
  }
  return <>{children}</>;
}

function rowIcon(t: TransactionDto) {
  if (t.type === 'income') return ArrowDownLeft;
  if (t.type === 'transfer') return ArrowLeftRight;
  if (t.type === 'card_payment') return CreditCard;
  if (t.type === 'investment') return TrendingUp;
  if (t.creditCardId) return CreditCard;
  return ArrowUpRight;
}

export function useDescribeTransaction() {
  const { accounts, cards, sources } = useNameLookup();
  const holdings = new Map((useInvestments().data?.holdings ?? []).map((h) => [h.id, h.name]));
  return (t: TransactionDto) => {
    const accountName = (id: string | null) => (id ? (accounts.get(id)?.name ?? 'Account') : '');
    if (t.type === 'transfer') {
      return {
        title: 'Transfer',
        detail: `${accountName(t.accountId)} to ${accountName(t.toAccountId)}`,
      };
    }
    if (t.type === 'card_payment') {
      return {
        title: 'Card bill payment',
        detail: `${accountName(t.accountId)} to ${t.creditCardId ? (cards.get(t.creditCardId)?.name ?? 'card') : 'card'}`,
      };
    }
    if (t.type === 'investment') {
      return {
        title: t.investmentId ? (holdings.get(t.investmentId) ?? 'Investment') : 'Investment',
        detail: `From ${accountName(t.accountId)}`,
      };
    }
    if (t.type === 'income') {
      return {
        title: t.incomeSourceId ? (sources.get(t.incomeSourceId)?.name ?? categoryLabel(t.category)) : categoryLabel(t.category),
        detail: `Into ${accountName(t.accountId)}`,
      };
    }
    const paidWith = t.creditCardId
      ? (cards.get(t.creditCardId)?.name ?? 'Credit card')
      : `${accountName(t.accountId)}, ${paymentMethodLabel(t.paymentMethod ?? 'other')}`;
    return { title: categoryLabel(t.category), detail: paidWith };
  };
}

function dayHeading(dateKey: string, today: string | undefined): string {
  if (dateKey === today) return 'Today';
  const d = parseDateKey(dateKey);
  const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(d.year, d.month - 1, d.day)),
  );
  return `${weekday}, ${d.day} ${formatMonth(d)}`;
}

export function TransactionList({ transactions, emptyText }: { transactions: TransactionDto[]; emptyText: string }) {
  const describe = useDescribeTransaction();
  const openEdit = useTransactionSheet((s) => s.openEdit);
  const { data: setup } = useSetup();

  if (!transactions.length) {
    return <p className="rounded-panel border border-dashed border-line px-5 py-8 text-center text-sm text-ink-3">{emptyText}</p>;
  }

  const groups = new Map<string, TransactionDto[]>();
  for (const t of transactions) groups.set(t.date, [...(groups.get(t.date) ?? []), t]);

  return (
    <div className="flex flex-col gap-4">
      {[...groups].map(([date, items]) => (
        <section key={date} aria-label={dayHeading(date, setup?.today)}>
          <h3 className="mb-1.5 px-1 text-sm font-medium text-ink-3">{dayHeading(date, setup?.today)}</h3>
          <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {items.map((t) => {
              const Icon = rowIcon(t);
              const { title, detail } = describe(t);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => openEdit(t)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2/60"
                  >
                    <span
                      className={cn(
                        'grid size-10 shrink-0 place-items-center rounded-xl',
                        t.type === 'income' && 'bg-accent-soft text-income',
                        t.type === 'expense' && 'bg-surface-2 text-ink-2',
                        (t.type === 'transfer' || t.type === 'card_payment' || t.type === 'investment') && 'bg-surface-2 text-ink-3',
                      )}
                    >
                      <Icon className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-medium text-ink">
                        <span className="truncate">{title}</span>
                        {t.recurrence ? <Repeat aria-label="Repeats monthly" className="size-3.5 shrink-0 text-ink-3" /> : null}
                      </span>
                      <span className="block truncate text-[0.8125rem] text-ink-3">
                        {detail}
                        {t.notes ? `. ${t.notes}` : ''}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'num shrink-0 font-semibold',
                        t.type === 'income' && 'text-income',
                        t.type === 'expense' && 'text-ink',
                        (t.type === 'transfer' || t.type === 'card_payment' || t.type === 'investment') && 'text-ink-3',
                      )}
                    >
                      {t.type === 'income' ? '+' : t.type === 'expense' ? '−' : ''}
                      {formatINR(t.amountPaise)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
