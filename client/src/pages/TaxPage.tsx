import { formatINR, formatMonth, formatPercentBp, parseRupees, parseYearMonthKey } from '@vfin/shared';
import { taxSettingsSchema } from '@vfin/shared/schemas';
import { Scale } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { useSaveTaxSettings, useTax } from '@/features/finance/api';
import { FinanceGate } from '@/features/finance/components';
import { cn } from '@/lib/utils';

const control = 'num h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink focus:border-accent focus:outline-none';

function Row({ label, value, strong, sign = '', tone }: { label: string; value: number; strong?: boolean; sign?: string; tone?: 'income' | 'expense' }) {
  return (
    <div className={cn('flex justify-between gap-3 py-2.5', strong && 'font-semibold')}>
      <dt className={strong ? 'text-ink' : 'text-ink-2'}>{label}</dt>
      <dd className={cn('num', tone === 'income' && 'text-income', tone === 'expense' && 'text-expense')}>{sign}{formatINR(value)}</dd>
    </div>
  );
}

function SettingsForm({ rateBp, reservePaise }: { rateBp: number | null; reservePaise: number | null }) {
  const save = useSaveTaxSettings();
  const toast = useToast((s) => s.show);
  const [rate, setRate] = useState(rateBp === null ? '' : String(rateBp / 100));
  const [reserve, setReserve] = useState(reservePaise === null ? '' : String(reservePaise / 100));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setRate(rateBp === null ? '' : String(rateBp / 100));
    setReserve(reservePaise === null ? '' : String(reservePaise / 100));
  }, [rateBp, reservePaise]);

  const submit = async () => {
    setError(null);
    const pct = Number(rate);
    if (!rate.trim() || !Number.isFinite(pct)) {
      setError('Enter a rate such as 10 or 12.5');
      return;
    }
    let reserveTarget: number;
    try {
      reserveTarget = reserve.trim() ? parseRupees(reserve) : 0;
    } catch {
      setError('Enter the reserve in rupees');
      return;
    }
    const parsed = taxSettingsSchema.safeParse({ estimatedRateBp: Math.round(pct * 100), operatingReserveTargetPaise: reserveTarget });
    if (!parsed.success) {
      setError('The rate must be between 0% and 100%');
      return;
    }
    await save.mutateAsync(parsed.data);
    toast('Tax settings saved');
  };

  return (
    <Panel aria-labelledby="tax-settings-heading">
      <PanelHeader id="tax-settings-heading" title="Your settings" hint="Set the effective rate your tax professional suggests for academy income." />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="tax-rate" className="text-sm font-medium text-ink-2">Estimated rate on academy profit (%)</label>
          <input id="tax-rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className={control} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="tax-reserve" className="text-sm font-medium text-ink-2">Academy operating reserve to keep</label>
          <input id="tax-reserve" inputMode="decimal" value={reserve} onChange={(e) => setReserve(e.target.value)} className={control} />
        </div>
      </div>
      {error ? <p role="alert" className="mt-3 text-sm text-expense">{error}</p> : null}
      <Button className="mt-4" variant="outline" onClick={() => void submit()} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save settings'}</Button>
    </Panel>
  );
}

function TaxContent() {
  const { data, isPending, isError, error } = useTax();
  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">Tax and business reserve</h1>
      {isPending ? <div className="h-64 animate-pulse rounded-panel border border-line bg-surface" /> : null}
      {isError ? <p className="text-sm text-expense">{error.message}</p> : null}
      {data ? (
        <>
          <p className="flex gap-2 rounded-2xl border border-warn/25 bg-warn-soft px-4 py-3 text-sm text-ink-2">
            <Scale className="mt-0.5 size-4 shrink-0 text-warn" />
            {data.disclaimer}
          </p>
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            <Panel aria-labelledby="tax-estimate-heading">
              <PanelHeader
                id="tax-estimate-heading"
                title={`${data.financialYear.label} estimate`}
                hint={data.settings ? `At ${formatPercentBp(data.settings.estimatedRateBp)} of academy profit` : 'Set a rate to see an estimate'}
              />
              <dl className="divide-y divide-line text-[0.9375rem]">
                <Row label="Academy fees collected" value={data.academyCollectedPaise} />
                <Row label="Academy costs" value={data.academyCostsPaise} sign="−" />
                <Row label="Academy profit so far" value={data.academyProfitPaise} strong />
                <Row label="Estimated tax" value={data.estimatedTaxPaise} />
                <Row label="Tax paid so far" value={data.taxPaidPaise} />
                <Row label="Reserve set aside (net of payments)" value={Math.max(data.reserveBalancePaise, 0)} />
                <Row label="Still to reserve" value={data.reserveGapPaise} strong tone={data.reserveGapPaise > 0 ? 'expense' : undefined} />
              </dl>
            </Panel>
            <Panel aria-labelledby="distributable-heading">
              <PanelHeader id="distributable-heading" title="Distributable profit" hint="What the academy could pay out after estimated tax and its operating reserve." />
              <p className={cn('num text-[2rem] font-semibold tracking-[-0.03em]', data.distributableProfitPaise < 0 ? 'text-expense' : 'text-ink')}>
                {formatINR(data.distributableProfitPaise)}
              </p>
              <h3 className="mb-2 mt-5 text-sm font-medium text-ink-2">Month by month</h3>
              <table className="num w-full text-sm [&_td]:py-1.5 [&_th]:py-1.5 [&_th]:font-medium [&_th]:text-ink-3">
                <thead>
                  <tr><th className="text-left">Month</th><th className="text-right">Fees</th><th className="text-right">Costs</th><th className="text-right">Profit</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.monthly.map((m) => (
                    <tr key={m.monthKey}>
                      <td>{formatMonth(parseYearMonthKey(m.monthKey), 'short-year')}</td>
                      <td className="text-right">{formatINR(m.collectedPaise)}</td>
                      <td className="text-right">{formatINR(m.costsPaise)}</td>
                      <td className="text-right">{formatINR(m.profitPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>
          <SettingsForm rateBp={data.settings?.estimatedRateBp ?? null} reservePaise={data.settings?.operatingReserveTargetPaise ?? null} />
        </>
      ) : null}
    </div>
  );
}

export function TaxPage() {
  return (
    <FinanceGate title="Tax and business reserve">
      <TaxContent />
    </FinanceGate>
  );
}
