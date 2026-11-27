import { type CalendarDate, formatMonth } from '@vfin/shared';
import { FlaskConical, RefreshCw } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { AllocationPrompt } from '@/features/dashboard/AllocationPrompt';
import { ImportPanel } from '@/features/dashboard/ImportPanel';
import { IncomePanel } from '@/features/dashboard/IncomePanel';
import { AccountsPanel, GoalsPanel, SavingsPlanPanel, UpcomingPanel } from '@/features/dashboard/ListPanels';
import { MonthPanel } from '@/features/dashboard/MonthPanel';
import { NetWorthPanel } from '@/features/dashboard/NetWorthPanel';
import { useDashboardSummary } from '@/features/dashboard/useDashboardSummary';
import { useAuthStore } from '@/stores/authStore';

const CashflowChart = lazy(() => import('@/features/dashboard/charts').then((m) => ({ default: m.CashflowChart })));
const NetWorthTrendChart = lazy(() =>
  import('@/features/dashboard/charts').then((m) => ({ default: m.NetWorthTrendChart })),
);

function asOfLabel(today: CalendarDate): string {
  return `As of ${today.day} ${formatMonth(today)} ${today.year}`;
}

function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date()),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function ChartSkeleton() {
  return <div className="h-72 animate-pulse rounded-panel border border-line bg-surface" />;
}

function SampleDataNotice() {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-warn/25 bg-warn-soft px-4 py-3 text-sm text-ink-2">
      <FlaskConical className="mt-0.5 size-[1.125rem] shrink-0 text-warn" />
      <p>
        <span className="font-medium text-ink">Sample data.</span> Balances, investments, the card and goals are your
        opening figures. Monthly income, expenses and the trend history are illustrative. Sign in to work with your own
        records.
      </p>
    </div>
  );
}

export function DashboardPage() {
  const { data, isPending, isError, error, refetch, isFetching } = useDashboardSummary();
  const status = useAuthStore((s) => s.status);

  if (isPending) {
    return (
      <div className="grid gap-4" aria-busy="true" aria-label="Loading your dashboard">
        <div className="h-64 animate-pulse rounded-[1.5rem] bg-navy/90" />
        <div className="h-48 animate-pulse rounded-panel border border-line bg-surface" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-panel border border-line bg-surface p-6">
        <h1 className="text-lg font-semibold">Your dashboard didn't load</h1>
        <p className="mt-1 text-sm text-ink-3">{error.message}</p>
        <Button className="mt-4" variant="outline" onClick={() => void refetch()} disabled={isFetching}>
          <RefreshCw className={isFetching ? 'animate-spin' : undefined} />
          Try again
        </Button>
      </div>
    );
  }

  const header = (
    <header className="flex flex-col gap-1">
      <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">{greeting()}</h1>
      <p className="text-[0.9375rem] text-ink-3">
        {status === 'demo'
          ? 'Demo mode. Connect Firebase to sign in.'
          : data
            ? "Here's where your money stands."
            : 'One step before your dashboard is ready.'}
      </p>
    </header>
  );

  if (!data) {
    return (
      <div className="flex flex-col gap-4 sm:gap-5">
        {header}
        <ImportPanel />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {header}

      {data.isSample ? <SampleDataNotice /> : null}

      <NetWorthPanel netWorth={data.netWorth} asOfLabel={asOfLabel(data.today)} />

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
          <MonthPanel
            month={data.currentMonth}
            current={data.current}
            previous={data.previous}
            comparison={data.comparison}
          />
          <IncomePanel income={data.income} academy={data.academy} linkToDetails={!data.isSample} />
          <Suspense fallback={<ChartSkeleton />}>
            <CashflowChart data={data.cashflow} />
          </Suspense>
          <Suspense fallback={<ChartSkeleton />}>
            <NetWorthTrendChart data={data.netWorthTrend} />
          </Suspense>
        </div>
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
          <AllocationPrompt month={data.currentMonth} />
          <UpcomingPanel items={data.upcoming} />
          <GoalsPanel goals={data.goals} />
          <SavingsPlanPanel lines={data.savingsPlan} totalPaise={data.savingsPlanTotalPaise} />
          <AccountsPanel accounts={data.accounts} totalPaise={data.netWorth.bankBalancePaise} />
        </div>
      </div>
    </div>
  );
}
