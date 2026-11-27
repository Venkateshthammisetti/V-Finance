import { categoryLabel, formatINR } from '@vfin/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { type TransactionFilter, useIncome, useSetup, useTransactions } from '@/features/finance/api';
import { FinanceGate, MonthSwitcher, TransactionList, currentMonthKey } from '@/features/finance/components';
import { cn } from '@/lib/utils';
import { useTransactionSheet } from '@/stores/transactionSheetStore';

const FILTERS: { key: TransactionFilter['type'] | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'income', label: 'Income' },
  { key: 'expense', label: 'Expenses' },
  { key: 'transfer', label: 'Transfers' },
];

function SpendingByCategory({ byCategory }: { byCategory: Partial<Record<string, number>> }) {
  const rows = Object.entries(byCategory)
    .filter((entry): entry is [string, number] => Boolean(entry[1]))
    .sort((a, b) => b[1] - a[1]);
  if (!rows.length) return null;
  const max = rows[0]![1];
  return (
    <Panel aria-labelledby="by-category-heading">
      <PanelHeader id="by-category-heading" title="Spending by category" />
      <ul className="flex flex-col gap-2.5">
        {rows.map(([category, amount]) => (
          <li key={category} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate text-ink-2">{categoryLabel(category)}</span>
            <span className="h-2 rounded-full bg-surface-2">
              <span className="block h-full rounded-full bg-[var(--chart-expense)]" style={{ width: `${(amount / max) * 100}%` }} />
            </span>
            <span className="num w-[5.5rem] text-right font-medium text-ink">{formatINR(amount)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function TransactionsContent() {
  const { data: setup } = useSetup();
  const [month, setMonth] = useState(() => currentMonthKey(setup?.today));
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>('all');
  const openCreate = useTransactionSheet((s) => s.openCreate);
  const transactions = useTransactions({ month, type: filter === 'all' ? undefined : filter });
  const income = useIncome(month);
  const flows = income.data?.flows;

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">Transactions</h1>
        <Button className="hidden lg:inline-flex" onClick={() => openCreate('expense')}>
          <Plus />
          Add transaction
        </Button>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthSwitcher month={month} onChange={setMonth} />
        <div role="tablist" aria-label="Filter" className="flex gap-1 overflow-x-auto rounded-xl bg-surface-2 p-1">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'h-9 shrink-0 rounded-lg px-3 text-sm font-medium',
                filter === f.key ? 'bg-surface text-ink shadow-panel' : 'text-ink-3 hover:text-ink',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {flows ? (
        <dl className="grid grid-cols-3 gap-2 rounded-panel border border-line bg-surface p-4 text-center sm:p-5">
          <div>
            <dt className="text-[0.8125rem] text-ink-3">Income</dt>
            <dd className="num mt-0.5 font-semibold text-income sm:text-lg">{formatINR(flows.incomePaise)}</dd>
          </div>
          <div>
            <dt className="text-[0.8125rem] text-ink-3">Expenses</dt>
            <dd className="num mt-0.5 font-semibold text-expense sm:text-lg">{formatINR(flows.expensesPaise)}</dd>
          </div>
          <div>
            <dt className="text-[0.8125rem] text-ink-3">Transfers</dt>
            <dd className="num mt-0.5 font-semibold text-ink-2 sm:text-lg">{formatINR(flows.transfersPaise)}</dd>
          </div>
          <p className="col-span-3 mt-1 text-xs text-ink-3">Transfers between your accounts aren't counted as income or expenses.</p>
        </dl>
      ) : null}

      {transactions.isPending ? (
        <div className="h-48 animate-pulse rounded-panel border border-line bg-surface" />
      ) : transactions.isError ? (
        <p className="text-sm text-expense">{transactions.error.message}</p>
      ) : (
        <TransactionList
          transactions={transactions.data}
          emptyText={filter === 'all' ? 'No transactions this month. Use + to add one.' : `No ${FILTERS.find((f) => f.key === filter)!.label.toLowerCase()} this month.`}
        />
      )}

      {flows && (filter === 'all' || filter === 'expense') ? <SpendingByCategory byCategory={flows.expensesByCategory} /> : null}
    </div>
  );
}

export function TransactionsPage() {
  return (
    <FinanceGate title="Transactions">
      <TransactionsContent />
    </FinanceGate>
  );
}
