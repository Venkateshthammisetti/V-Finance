import {
  type CashflowPoint,
  type NetWorthPoint,
  formatINR,
  formatINRCompact,
  formatMonth,
} from '@vfin/shared';
import { Table2, ChartColumn } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { useCssVars } from './useCssVars';

const AXIS_TICK = { fontSize: 12 };

function ChartFrame({
  title,
  hint,
  legend,
  chart,
  table,
  labelId,
}: {
  title: string;
  hint: string;
  legend?: ReactNode;
  chart: ReactNode;
  table: ReactNode;
  labelId: string;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Panel aria-labelledby={labelId}>
      <PanelHeader
        id={labelId}
        title={title}
        hint={hint}
        action={
          <button
            type="button"
            onClick={() => setAsTable((v) => !v)}
            className="-mr-2 -mt-1 grid size-10 shrink-0 place-items-center rounded-xl text-ink-3 hover:bg-surface-2 hover:text-ink"
            aria-pressed={asTable}
            title={asTable ? 'Show chart' : 'Show as table'}
          >
            {asTable ? <ChartColumn className="size-[1.125rem]" /> : <Table2 className="size-[1.125rem]" />}
            <span className="sr-only">{asTable ? 'Show chart' : 'Show as table'}</span>
          </button>
        }
      />
      {legend}
      {asTable ? table : chart}
    </Panel>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <li className="flex items-center gap-2 text-sm text-ink-2">
      <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: color }} />
      {label}
    </li>
  );
}

function TooltipCard({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-44 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm shadow-lg">
      <p className="mb-1.5 font-medium text-ink">{title}</p>
      <dl className="grid gap-1">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-4">
            <dt className="flex items-center gap-2 text-ink-3">
              {row.color ? <span aria-hidden className="size-2 rounded-[2px]" style={{ background: row.color }} /> : null}
              {row.label}
            </dt>
            <dd className="num font-medium text-ink">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const tableClass = 'num w-full text-sm [&_td]:py-2 [&_th]:py-2 [&_th]:font-medium [&_th]:text-ink-3 [&_tr]:border-b [&_tr]:border-line';

export function CashflowChart({ data }: { data: CashflowPoint[] }) {
  const colors = useCssVars(['chart-income', 'chart-expense', 'chart-grid', 'ink-3', 'surface-2'] as const);
  const rows = data.map((point) => ({ ...point, label: formatMonth(point.month) }));

  return (
    <ChartFrame
      labelId="cashflow-heading"
      title="Cash flow"
      hint={`Income and expenses, last ${data.length} months`}
      legend={
        <ul className="mb-3 flex gap-5">
          <LegendItem color={colors['chart-income']} label="Income" />
          <LegendItem color={colors['chart-expense']} label="Expenses" />
        </ul>
      }
      chart={
        <div className="h-56 sm:h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} barGap={2} barCategoryGap="28%" margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={colors['chart-grid']} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ ...AXIS_TICK, fill: colors['ink-3'] }} />
              <YAxis
                width={52}
                tickLine={false}
                axisLine={false}
                tick={{ ...AXIS_TICK, fill: colors['ink-3'] }}
                tickFormatter={(value: number) => formatINRCompact(value)}
              />
              <Tooltip
                cursor={{ fill: colors['surface-2'], radius: 6 }}
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as (typeof rows)[number] | undefined;
                  if (!active || !point) return null;
                  return (
                    <TooltipCard
                      title={formatMonth(point.month, 'long')}
                      rows={[
                        { label: 'Income', value: formatINR(point.incomePaise), color: colors['chart-income'] },
                        { label: 'Expenses', value: formatINR(point.expensesPaise), color: colors['chart-expense'] },
                        { label: 'Net', value: formatINR(point.netPaise, { signed: true }) },
                      ]}
                    />
                  );
                }}
              />
              <Bar dataKey="incomePaise" name="Income" fill={colors['chart-income']} radius={[4, 4, 0, 0]} maxBarSize={22} />
              <Bar dataKey="expensesPaise" name="Expenses" fill={colors['chart-expense']} radius={[4, 4, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      }
      table={
        <table className={tableClass}>
          <thead>
            <tr>
              <th className="text-left">Month</th>
              <th className="text-right">Income</th>
              <th className="text-right">Expenses</th>
              <th className="text-right">Net</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.monthKey}>
                <td>{formatMonth(row.month, 'short-year')}</td>
                <td className="text-right">{formatINR(row.incomePaise)}</td>
                <td className="text-right">{formatINR(row.expensesPaise)}</td>
                <td className="text-right">{formatINR(row.netPaise, { signed: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}

export function NetWorthTrendChart({ data }: { data: NetWorthPoint[] }) {
  const colors = useCssVars(['ink', 'chart-grid', 'ink-3', 'surface'] as const);
  const rows = data.map((point) => ({ ...point, label: formatMonth(point.month) }));
  const first = rows[0];
  const last = rows.at(-1);
  const change = first && last ? last.netWorthPaise - first.netWorthPaise : 0;

  if (rows.length < 2) {
    return (
      <Panel aria-labelledby="networth-trend-heading">
        <PanelHeader id="networth-trend-heading" title="Net worth trend" hint="Month-end net worth after liabilities" />
        <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-3">
          The trend starts once a month has closed. Month-end snapshots arrive with reports in Phase 5.
        </p>
      </Panel>
    );
  }

  return (
    <ChartFrame
      labelId="networth-trend-heading"
      title="Net worth trend"
      hint={
        first && last && rows.length > 1
          ? `${formatINR(change, { signed: true })} since ${formatMonth(first.month)}`
          : 'Month-end net worth after liabilities'
      }
      chart={
        <div className="h-48 sm:h-56">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="nw-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={colors.ink} stopOpacity={0.14} />
                  <stop offset="100%" stopColor={colors.ink} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={colors['chart-grid']} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ ...AXIS_TICK, fill: colors['ink-3'] }} />
              <YAxis
                width={52}
                tickLine={false}
                axisLine={false}
                domain={[(min: number) => Math.floor(min * 0.95), (max: number) => Math.ceil(max * 1.02)]}
                tick={{ ...AXIS_TICK, fill: colors['ink-3'] }}
                tickFormatter={(value: number) => formatINRCompact(value)}
              />
              <Tooltip
                cursor={{ stroke: colors['ink-3'], strokeWidth: 1 }}
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as (typeof rows)[number] | undefined;
                  if (!active || !point) return null;
                  return (
                    <TooltipCard
                      title={formatMonth(point.month, 'long')}
                      rows={[{ label: 'Net worth', value: formatINR(point.netWorthPaise) }]}
                    />
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="netWorthPaise"
                stroke={colors.ink}
                strokeWidth={2}
                fill="url(#nw-fill)"
                dot={false}
                activeDot={{ r: 5, strokeWidth: 2, stroke: colors.surface, fill: colors.ink }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      }
      table={
        <table className={tableClass}>
          <thead>
            <tr>
              <th className="text-left">Month</th>
              <th className="text-right">Net worth</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.monthKey}>
                <td>{formatMonth(row.month, 'short-year')}</td>
                <td className="text-right">{formatINR(row.netWorthPaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}

export interface MonthValue {
  monthKey: string;
  month: { year: number; month: number };
  valuePaise: number | null;
}

/** One series per month (e.g. savings rate base, academy profit). Negative bars are allowed. */
export function MonthlyBarChart({
  title,
  hint,
  data,
  colorVar,
  valueLabel,
  labelId,
}: {
  title: string;
  hint: string;
  data: MonthValue[];
  colorVar: 'chart-income' | 'chart-expense' | 'chart-savings';
  valueLabel: string;
  labelId: string;
}) {
  const colors = useCssVars([colorVar, 'chart-grid', 'ink-3', 'surface-2'] as const);
  const rows = data.map((d) => ({ ...d, label: formatMonth(d.month as never) }));
  return (
    <ChartFrame
      labelId={labelId}
      title={title}
      hint={hint}
      chart={
        <div className="h-52 sm:h-60">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={colors['chart-grid']} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ ...AXIS_TICK, fill: colors['ink-3'] }} />
              <YAxis width={52} tickLine={false} axisLine={false} tick={{ ...AXIS_TICK, fill: colors['ink-3'] }} tickFormatter={(v: number) => formatINRCompact(v)} />
              <Tooltip
                cursor={{ fill: colors['surface-2'], radius: 6 }}
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as (typeof rows)[number] | undefined;
                  if (!active || !point) return null;
                  return <TooltipCard title={formatMonth(point.month as never, 'long')} rows={[{ label: valueLabel, value: point.valuePaise === null ? '—' : formatINR(point.valuePaise) }]} />;
                }}
              />
              <Bar dataKey="valuePaise" name={valueLabel} fill={colors[colorVar]} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      }
      table={
        <table className={tableClass}>
          <thead>
            <tr><th className="text-left">Month</th><th className="text-right">{valueLabel}</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.monthKey}><td>{formatMonth(r.month as never, 'short-year')}</td><td className="text-right">{r.valuePaise === null ? '—' : formatINR(r.valuePaise)}</td></tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}
