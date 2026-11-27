import {
  type YearMonth,
  addMonths,
  categoryLabel,
  financialYearOf,
  formatINR,
  formatMonth,
  formatPercentBp,
  formatYearMonthKey,
  parseYearMonthKey,
} from '@vfin/shared';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { GoalsPanel } from '@/features/dashboard/ListPanels';
import { useReport, useSetup } from '@/features/finance/api';
import { FinanceGate, currentMonthKey } from '@/features/finance/components';
import { apiDownload } from '@/lib/api';
import { cn } from '@/lib/utils';

const CashflowChart = lazy(() => import('@/features/dashboard/charts').then((m) => ({ default: m.CashflowChart })));
const NetWorthTrendChart = lazy(() => import('@/features/dashboard/charts').then((m) => ({ default: m.NetWorthTrendChart })));
const MonthlyBarChart = lazy(() => import('@/features/dashboard/charts').then((m) => ({ default: m.MonthlyBarChart })));

type RangeKey = '6m' | '12m' | 'fy';
const RANGES: { key: RangeKey; label: string }[] = [
  { key: '6m', label: '6 months' },
  { key: '12m', label: '12 months' },
  { key: 'fy', label: 'This financial year' },
];

function rangeFor(key: RangeKey, thisMonth: YearMonth): { from: string; to: string } {
  const to = formatYearMonthKey(thisMonth);
  if (key === 'fy') return { from: financialYearOf({ ...thisMonth, day: 1 }).startKey.slice(0, 7), to };
  return { from: formatYearMonthKey(addMonths(thisMonth, key === '6m' ? -5 : -11)), to };
}

const skeleton = <div className="h-64 animate-pulse rounded-panel border border-line bg-surface" />;

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'income' | 'expense' }) {
  return (
    <div>
      <dt className="text-[0.8125rem] text-ink-3">{label}</dt>
      <dd className={cn('num mt-0.5 text-lg font-semibold', tone === 'income' && 'text-income', tone === 'expense' && 'text-expense', !tone && 'text-ink')}>{value}</dd>
    </div>
  );
}

function AnalyticsContent() {
  const { data: setup } = useSetup();
  const thisMonth = parseYearMonthKey(currentMonthKey(setup?.today));
  const [rangeKey, setRangeKey] = useState<RangeKey>('6m');
  const { from, to } = rangeFor(rangeKey, thisMonth);
  const { data, isPending, isError, error } = useReport(from, to);
  const [downloading, setDownloading] = useState<'xlsx' | 'pdf' | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const download = async (format: 'xlsx' | 'pdf') => {
    setDownloading(format);
    setDownloadError(null);
    try {
      await apiDownload(`/reports/export?format=${format}&from=${from}&to=${to}`, `v-finance-${from}-to-${to}.${format}`);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : 'Download failed');
    } finally {
      setDownloading(null);
    }
  };

  const categories = data
    ? Object.entries(data.totals.expensesByCategory).filter((e): e is [string, number] => Boolean(e[1])).sort((a, b) => b[1] - a[1])
    : [];
  const maxCategory = categories[0]?.[1] ?? 1;

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">Analytics</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void download('xlsx')} disabled={downloading !== null}>
            <FileSpreadsheet />
            {downloading === 'xlsx' ? 'Preparing…' : 'Excel'}
          </Button>
          <Button variant="outline" onClick={() => void download('pdf')} disabled={downloading !== null}>
            <FileText />
            {downloading === 'pdf' ? 'Preparing…' : 'PDF'}
          </Button>
        </div>
      </header>
      {downloadError ? <p role="alert" className="text-sm text-expense">{downloadError}</p> : null}

      <div role="tablist" aria-label="Period" className="flex w-fit gap-1 rounded-xl bg-surface-2 p-1">
        {RANGES.map((r) => (
          <button
            key={r.key}
            role="tab"
            aria-selected={rangeKey === r.key}
            onClick={() => setRangeKey(r.key)}
            className={cn('h-9 rounded-lg px-3 text-sm font-medium', rangeKey === r.key ? 'bg-surface text-ink shadow-panel' : 'text-ink-3 hover:text-ink')}
          >
            {r.label}
          </button>
        ))}
      </div>

      {isPending ? skeleton : null}
      {isError ? <p className="text-sm text-expense">{error.message}</p> : null}
      {data ? (
        <>
          <Panel aria-label="Period summary">
            <p className="mb-3 text-sm text-ink-3">
              {formatMonth(parseYearMonthKey(data.from), 'long')} to {formatMonth(parseYearMonthKey(data.to), 'long')}. The current month is so far.
            </p>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
              <Stat label="Income" value={formatINR(data.totals.incomePaise)} tone="income" />
              <Stat label="Expenses" value={formatINR(data.totals.expensesPaise)} tone="expense" />
              <Stat label="Saved" value={formatINR(data.totals.savingsPaise)} />
              <Stat label="Savings rate" value={data.totals.savingsRateBp === null ? '—' : formatPercentBp(data.totals.savingsRateBp)} />
              <Stat label="Academy profit" value={formatINR(data.totals.academyProfitPaise)} />
            </dl>
          </Panel>

          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            <Suspense fallback={skeleton}>
              <CashflowChart
                data={data.months.map((m) => ({ monthKey: m.monthKey, month: m.month, incomePaise: m.incomePaise, expensesPaise: m.expensesPaise, netPaise: m.savingsPaise }))}
              />
            </Suspense>
            <Suspense fallback={skeleton}>
              <NetWorthTrendChart
                data={data.months.flatMap((m) => (m.netWorth ? [{ monthKey: m.monthKey, month: m.month, netWorthPaise: m.netWorth.netWorthPaise }] : []))}
              />
            </Suspense>
            <Suspense fallback={skeleton}>
              <MonthlyBarChart
                labelId="savings-chart-heading"
                title="Savings"
                hint="Income minus expenses each month"
                valueLabel="Saved"
                colorVar="chart-savings"
                data={data.months.map((m) => ({ monthKey: m.monthKey, month: m.month, valuePaise: m.savingsPaise }))}
              />
            </Suspense>
            <Suspense fallback={skeleton}>
              <MonthlyBarChart
                labelId="academy-chart-heading"
                title="Academy profitability"
                hint="Fees collected minus teacher payments and academy costs"
                valueLabel="Profit"
                colorVar="chart-income"
                data={data.months.map((m) => ({ monthKey: m.monthKey, month: m.month, valuePaise: m.academy.profitPaise }))}
              />
            </Suspense>
          </div>

          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            <Panel aria-labelledby="exp-cat-heading">
              <PanelHeader id="exp-cat-heading" title="Expenses by category" hint="Across the selected period" />
              {categories.length ? (
                <ul className="flex flex-col gap-2.5">
                  {categories.map(([key, amount]) => (
                    <li key={key} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm">
                      <span className="truncate text-ink-2">{categoryLabel(key)}</span>
                      <span className="h-2 rounded-full bg-surface-2">
                        <span className="block h-full rounded-full bg-[var(--chart-expense)]" style={{ width: `${(amount / maxCategory) * 100}%` }} />
                      </span>
                      <span className="num w-[5.5rem] text-right font-medium text-ink">{formatINR(amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-3">No expenses in this period.</p>
              )}
            </Panel>
            <Panel aria-labelledby="inv-report-heading">
              <PanelHeader id="inv-report-heading" title="Investments" hint={`${formatINR(data.investments.totalValuePaise)} now`} />
              <table className="num w-full text-sm [&_td]:py-2 [&_th]:py-2 [&_th]:font-medium [&_th]:text-ink-3">
                <thead>
                  <tr><th className="text-left">Holding</th><th className="text-right">Value</th><th className="text-right">Profit / loss</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.investments.holdings.map((h) => (
                    <tr key={h.id}>
                      <td>{h.name}</td>
                      <td className="text-right">{formatINR(h.currentValuePaise)}</td>
                      <td className={cn('text-right', h.profitPaise !== null && (h.profitPaise >= 0 ? 'text-income' : 'text-expense'))}>
                        {h.profitPaise === null ? '—' : formatINR(h.profitPaise, { signed: true })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>

          <GoalsPanel goals={data.goals} />
        </>
      ) : null}
    </div>
  );
}

export function AnalyticsPage() {
  return (
    <FinanceGate title="Analytics">
      <AnalyticsContent />
    </FinanceGate>
  );
}
