import { type IncomeSourceSummary, categoryLabel, formatINR, formatMonth, parseYearMonthKey } from '@vfin/shared';
import { useState } from 'react';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { Progress } from '@/components/ui/progress';
import { useIncome, useSetup } from '@/features/finance/api';
import { FinanceGate, MonthSwitcher, currentMonthKey } from '@/features/finance/components';
import { IncomeStatusBadge } from '@/features/dashboard/IncomePanel';

function SourceCard({ source, monthLabel }: { source: IncomeSourceSummary; monthLabel: string }) {
  return (
    <Panel aria-labelledby={`src-${source.id}`}>
      <PanelHeader
        id={`src-${source.id}`}
        title={source.name}
        hint={`Expected ${source.window.fromDay}–${source.window.toDay} ${monthLabel}, into ${source.accountName}`}
        action={<IncomeStatusBadge status={source.status} />}
      />
      <dl className="grid grid-cols-3 gap-3 text-sm">
        <div>
          <dt className="text-ink-3">{source.expectedBasis === 'net_profit' ? 'Expected profit' : 'Expected'}</dt>
          <dd className="num mt-0.5 font-semibold text-ink">{formatINR(source.expectedPaise)}</dd>
        </div>
        <div>
          <dt className="text-ink-3">{source.expectedBasis === 'net_profit' ? 'Actual profit' : 'Received'}</dt>
          <dd className="num mt-0.5 font-semibold text-income">{formatINR(source.actualPaise)}</dd>
        </div>
        <div>
          <dt className="text-ink-3">{source.status === 'short' ? 'Short by' : 'Pending'}</dt>
          <dd className="num mt-0.5 font-semibold text-ink">{formatINR(source.pendingPaise)}</dd>
        </div>
      </dl>
      <Progress className="mt-4" valueBp={source.progressBp} tone="accent" label={`${source.name} received`} />
    </Panel>
  );
}

function IncomeContent() {
  const { data: setup } = useSetup();
  const [month, setMonth] = useState(() => currentMonthKey(setup?.today));
  const { data, isPending, isError, error } = useIncome(month);
  const monthLabel = formatMonth(parseYearMonthKey(month));
  const otherIncome = Object.entries(data?.flows.otherIncomeByCategory ?? {}).filter((e): e is [string, number] => Boolean(e[1]));

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">Income</h1>
      <MonthSwitcher month={month} onChange={setMonth} />
      {isPending ? <div className="h-48 animate-pulse rounded-panel border border-line bg-surface" /> : null}
      {isError ? <p className="text-sm text-expense">{error.message}</p> : null}
      {data ? (
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
          {data.income.map((source) => <SourceCard key={source.id} source={source} monthLabel={monthLabel} />)}
          {data.academy ? (
            <Panel aria-labelledby="academy-heading">
              <PanelHeader id="academy-heading" title="Art Academy profit" hint="Fees collected, less academy costs. Expected income is never treated as received." />
              <dl className="divide-y divide-line text-[0.9375rem]">
                {[
                  { label: 'Fees collected', value: data.academy.collectedPaise, sign: '' },
                  { label: 'Teacher payments', value: data.academy.teacherPaymentsPaise, sign: '−' },
                  { label: 'Operating expenses', value: data.academy.operatingExpensesPaise, sign: '−' },
                ].map((row) => (
                  <div key={row.label} className="flex justify-between py-2.5">
                    <dt className="text-ink-2">{row.label}</dt>
                    <dd className="num text-ink">{row.sign}{formatINR(row.value)}</dd>
                  </div>
                ))}
                <div className="flex justify-between py-2.5 font-semibold">
                  <dt>Actual profit</dt>
                  <dd className={`num ${data.academy.profitPaise < 0 ? 'text-expense' : 'text-income'}`}>{formatINR(data.academy.profitPaise)}</dd>
                </div>
              </dl>
            </Panel>
          ) : null}
          {otherIncome.length ? (
            <Panel aria-labelledby="other-income-heading">
              <PanelHeader id="other-income-heading" title="Other income" />
              <dl className="divide-y divide-line text-[0.9375rem]">
                {otherIncome.map(([category, amount]) => (
                  <div key={category} className="flex justify-between py-2.5">
                    <dt className="text-ink-2">{categoryLabel(category)}</dt>
                    <dd className="num text-income">{formatINR(amount)}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function IncomePage() {
  return (
    <FinanceGate title="Income">
      <IncomeContent />
    </FinanceGate>
  );
}
