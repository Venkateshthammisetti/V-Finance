import {
  type MonthComparison,
  type MonthTotals,
  type YearMonth,
  addMonths,
  formatINR,
  formatMonth,
  formatPercentBp,
} from '@vfin/shared';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { cn } from '@/lib/utils';
import { describeChange, trendOf } from './display';

interface MonthPanelProps {
  month: YearMonth;
  current: MonthTotals;
  previous: MonthTotals | null;
  comparison: MonthComparison;
}

interface RowProps {
  label: string;
  amount: string;
  tone: 'income' | 'expense' | 'savings';
  changeBp: number | null;
  previousAmount: string | null;
  previousLabel: string;
  /** For expenses, a rise is unfavourable. */
  higherIsBetter: boolean;
}

function LedgerRow({ label, amount, tone, changeBp, previousAmount, previousLabel, higherIsBetter }: RowProps) {
  const trend = trendOf(changeBp);
  const favourable = trend === 'flat' || trend === null ? null : (trend === 'up') === higherIsBetter;
  const TrendIcon = trend === 'up' ? ArrowUpRight : trend === 'down' ? ArrowDownRight : Minus;
  const change = describeChange(changeBp, previousLabel);

  return (
    <div className="flex items-start justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <dt className="flex items-center gap-2 text-[0.9375rem] text-ink-2">
          <span
            aria-hidden
            className={cn(
              'h-3.5 w-1 rounded-full',
              tone === 'income' && 'bg-[var(--chart-income)]',
              tone === 'expense' && 'bg-[var(--chart-expense)]',
              tone === 'savings' && 'bg-[var(--chart-savings)]',
            )}
          />
          {label}
        </dt>
        {change ? (
          <p className="mt-1 flex items-center gap-1 text-[0.8125rem] text-ink-3">
            <TrendIcon
              aria-hidden
              className={cn(
                'size-3.5',
                favourable === true && 'text-income',
                favourable === false && 'text-expense',
              )}
            />
            {change}
            {previousAmount ? <span className="num hidden sm:inline">({previousAmount})</span> : null}
          </p>
        ) : (
          <p className="mt-1 text-[0.8125rem] text-ink-3">No previous month to compare</p>
        )}
      </div>
      <dd
        className={cn(
          'num text-right text-[1.375rem] font-semibold tracking-[-0.02em]',
          tone === 'income' && 'text-income',
          tone === 'expense' && 'text-expense',
          tone === 'savings' && 'text-ink',
        )}
      >
        {amount}
      </dd>
    </div>
  );
}

export function MonthPanel({ month, current, previous, comparison }: MonthPanelProps) {
  const previousLabel = formatMonth(addMonths(month, -1));
  return (
    <Panel aria-labelledby="month-heading">
      <PanelHeader
        id="month-heading"
        title={formatMonth(month, 'long')}
        hint="So far this month. Transfers between your own accounts aren't counted"
      />
      <dl className="divide-y divide-line">
        <LedgerRow
          label="Income"
          tone="income"
          amount={formatINR(current.incomePaise)}
          changeBp={comparison.incomeChangeBp}
          previousAmount={previous ? formatINR(previous.incomePaise) : null}
          previousLabel={previousLabel}
          higherIsBetter
        />
        <LedgerRow
          label="Expenses"
          tone="expense"
          amount={formatINR(current.expensesPaise)}
          changeBp={comparison.expensesChangeBp}
          previousAmount={previous ? formatINR(previous.expensesPaise) : null}
          previousLabel={previousLabel}
          higherIsBetter={false}
        />
        <LedgerRow
          label={
            current.savingsRateBp !== null ? `Saved, ${formatPercentBp(current.savingsRateBp)} of income` : 'Saved'
          }
          tone="savings"
          amount={formatINR(current.savingsPaise)}
          changeBp={comparison.savingsChangeBp}
          previousAmount={previous ? formatINR(previous.savingsPaise) : null}
          previousLabel={previousLabel}
          higherIsBetter
        />
      </dl>
    </Panel>
  );
}
