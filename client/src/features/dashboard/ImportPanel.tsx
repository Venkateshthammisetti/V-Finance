import { formatINR, sumPaise } from '@vfin/shared';
import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { useImportOpeningFigures, useSetup } from '@/features/finance/api';

/** First-run step: shows exactly what will be imported and asks before writing anything. */
export function ImportPanel() {
  const { data: setup, isPending } = useSetup();
  const importFigures = useImportOpeningFigures();
  const preview = setup?.preview;

  if (isPending || !preview) return <div className="h-64 animate-pulse rounded-panel border border-line bg-surface" />;

  const rows: { heading: string; items: { name: string; amount: number; suffix?: string }[] }[] = [
    { heading: 'Bank accounts (opening balances)', items: preview.accounts.map((a) => ({ name: a.name, amount: a.openingBalancePaise })) },
    { heading: 'Investments (current value)', items: preview.investments.map((i) => ({ name: i.name, amount: i.currentValuePaise })) },
    { heading: 'Credit card (outstanding)', items: preview.creditCards.map((c) => ({ name: c.name, amount: c.outstandingPaise })) },
    { heading: 'Expected monthly income', items: preview.incomeSources.map((s) => ({ name: s.name, amount: s.expectedMonthlyPaise })) },
    { heading: 'Goals (targets, starting at ₹0 saved)', items: preview.goals.map((g) => ({ name: g.name, amount: g.targetPaise })) },
  ];

  return (
    <Panel aria-labelledby="import-heading" className="flex flex-col gap-5">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
          <Upload className="size-5" />
        </span>
        <div>
          <h2 id="import-heading" className="text-lg font-semibold text-ink">Import your opening figures</h2>
          <p className="mt-1 max-w-prose text-sm leading-relaxed text-ink-3">
            Balances start from these amounts as of today ({setup.today}). Anything you record from today changes them.
            Transactions you add for earlier dates count in reports only. This happens once and can't be repeated.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {rows.map((group) => (
          <section key={group.heading}>
            <h3 className="mb-1.5 text-sm font-medium text-ink-2">{group.heading}</h3>
            <dl className="divide-y divide-line rounded-xl border border-line text-sm">
              {group.items.map((item) => (
                <div key={item.name} className="flex justify-between gap-3 px-3 py-2">
                  <dt className="truncate text-ink-2">{item.name}</dt>
                  <dd className="num font-medium text-ink">{formatINR(item.amount)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <section>
          <h3 className="mb-1.5 text-sm font-medium text-ink-2">Monthly budget</h3>
          <p className="num rounded-xl border border-line px-3 py-2 text-sm font-medium text-ink">
            {formatINR(preview.budgetTotalPaise)} across 8 lines
          </p>
        </section>
      </div>

      <p className="text-sm text-ink-3">
        Bank total <span className="num font-medium text-ink">{formatINR(sumPaise(preview.accounts.map((a) => a.openingBalancePaise)))}</span>
      </p>

      {importFigures.isError ? (
        <p role="alert" className="text-sm text-expense">{importFigures.error.message}</p>
      ) : null}
      <Button size="lg" className="self-start" onClick={() => importFigures.mutate()} disabled={importFigures.isPending}>
        {importFigures.isPending ? 'Importing…' : 'Import opening figures'}
      </Button>
    </Panel>
  );
}
