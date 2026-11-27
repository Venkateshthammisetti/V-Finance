import { type NetWorthBreakdown, formatINR, formatPercentBp } from '@vfin/shared';

interface NetWorthPanelProps {
  netWorth: NetWorthBreakdown;
  asOfLabel: string;
}

/**
 * The balance-sheet strip: one bar of gross assets split by class, with recorded
 * liabilities carved off its end as a hatched segment. What remains is net worth.
 */
export function NetWorthPanel({ netWorth, asOfLabel }: NetWorthPanelProps) {
  const { grossAssetsPaise, liabilitiesPaise, netWorthPaise, byClass } = netWorth;
  const liabilityPct = grossAssetsPaise > 0 ? Math.min((liabilitiesPaise / grossAssetsPaise) * 100, 100) : 0;

  return (
    <section
      aria-labelledby="net-worth-heading"
      className="relative overflow-hidden rounded-[1.5rem] bg-navy p-5 text-navy-ink sm:p-7 dark:border dark:border-navy-line"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="net-worth-heading" className="text-[0.9375rem] text-navy-ink-2">
          Net worth
        </h2>
        <p className="text-sm text-navy-ink-2">{asOfLabel}</p>
      </div>

      <p className="num mt-2 text-[2.5rem] font-semibold leading-none tracking-[-0.035em] sm:text-[3.25rem]">
        {formatINR(netWorthPaise)}
      </p>
      <p className="mt-2 text-sm text-navy-ink-2">
        <span className="num">{formatINR(grossAssetsPaise)}</span> in assets, less{' '}
        <span className="num">{formatINR(liabilitiesPaise)}</span> owed
      </p>

      {/* Strip */}
      <div className="mt-6" aria-hidden>
        <div className="relative flex h-4 gap-[2px] overflow-hidden rounded-[5px]">
          {byClass.map((entry) => (
            <div
              key={entry.assetClass}
              className="h-full first:rounded-l-[4px] last:rounded-r-[4px]"
              style={{
                flexGrow: entry.valuePaise,
                flexBasis: 0,
                minWidth: 3,
                background: `var(--asset-${entry.assetClass})`,
              }}
            />
          ))}
          {liabilityPct > 0 ? (
            <div
              className="absolute inset-y-0 right-0 rounded-r-[4px] border-l-2 border-navy"
              style={{
                width: `${liabilityPct}%`,
                minWidth: 6,
                background:
                  'repeating-linear-gradient(135deg, var(--liability) 0 3px, color-mix(in srgb, var(--liability) 35%, var(--navy)) 3px 6px)',
              }}
            />
          ) : null}
        </div>
      </div>

      {/* Legend doubles as the data table for the strip */}
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
        {byClass.map((entry) => (
          <div key={entry.assetClass} className="min-w-0">
            <dt className="flex items-center gap-2 text-sm text-navy-ink-2">
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{ background: `var(--asset-${entry.assetClass})` }}
              />
              <span className="truncate">{entry.label}</span>
            </dt>
            <dd className="num mt-0.5 text-[0.9375rem] font-medium">
              {formatINR(entry.valuePaise)}
              <span className="ml-1.5 text-xs font-normal text-navy-ink-2">{formatPercentBp(entry.shareBp)}</span>
            </dd>
          </div>
        ))}
        {liabilitiesPaise > 0 ? (
          <div className="min-w-0">
            <dt className="flex items-center gap-2 text-sm text-navy-ink-2">
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{
                  background:
                    'repeating-linear-gradient(135deg, var(--liability) 0 2px, color-mix(in srgb, var(--liability) 35%, var(--navy)) 2px 4px)',
                }}
              />
              Card dues
            </dt>
            <dd className="num mt-0.5 text-[0.9375rem] font-medium">−{formatINR(liabilitiesPaise)}</dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}
