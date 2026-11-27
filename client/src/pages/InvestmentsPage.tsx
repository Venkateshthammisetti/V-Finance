import { ASSET_CLASS_LABELS, formatINR, formatMonth, formatPercentBp, gramsToMg, parseDateKey, parseRupees } from '@vfin/shared';
import { investmentInputSchema } from '@vfin/shared/schemas';
import { Pencil, Plus, RefreshCw, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import {
  type HoldingDto,
  useBudget,
  useCreateInvestment,
  useInvestments,
  useRevalue,
  useSetup,
  useUpdateInvestment,
} from '@/features/finance/api';
import { FinanceGate } from '@/features/finance/components';
import { cn } from '@/lib/utils';
import { useTransactionSheet } from '@/stores/transactionSheetStore';

const control = 'h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink focus:border-accent focus:outline-none';

function longDate(key: string) {
  const d = parseDateKey(key);
  return `${d.day} ${formatMonth(d)} ${d.year}`;
}

function TextField({ id, label, value, onChange, money = false, type = 'text', hint }: { id: string; label: string; value: string; onChange: (v: string) => void; money?: boolean; type?: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink-2">{label}</label>
      <input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} inputMode={money ? 'decimal' : undefined} className={cn(control, money && 'num')} />
      {hint ? <span className="text-[0.8125rem] text-ink-3">{hint}</span> : null}
    </div>
  );
}

/** Manual revaluation. Gold is valued from its weight and price per gram. */
function RevalueSheet({ holding, today, onClose }: { holding: HoldingDto; today: string; onClose: () => void }) {
  const revalue = useRevalue();
  const toast = useToast((s) => s.show);
  const isGold = holding.assetClass === 'gold';
  const [value, setValue] = useState(String(holding.currentValuePaise / 100));
  const [grams, setGrams] = useState(holding.gold ? String(holding.gold.weightMg / 1000) : '');
  const [price, setPrice] = useState(holding.gold ? String(holding.gold.pricePerGramPaise / 100) : '');
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    try {
      const input = isGold
        ? { gold: { weightMg: gramsToMg(Number(grams)), purity: holding.gold?.purity ?? '22K', pricePerGramPaise: parseRupees(price) }, date }
        : { valuePaise: parseRupees(value), date };
      await revalue.mutateAsync({ id: holding.id, input });
      toast('Valuation updated');
      onClose();
    } catch (e) {
      setError(e instanceof RangeError ? 'Check the numbers you entered' : e instanceof Error ? e.message : 'Saving failed');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {isGold ? (
        <div className="grid grid-cols-2 gap-3">
          <TextField id="rv-grams" label={`Weight in grams (${holding.gold?.purity ?? '22K'})`} value={grams} onChange={setGrams} money />
          <TextField id="rv-price" label="Your price per gram" value={price} onChange={setPrice} money />
        </div>
      ) : (
        <TextField id="rv-value" label="Current value" value={value} onChange={setValue} money hint="From your fund statement or broker app. No live prices are used." />
      )}
      <TextField id="rv-date" label="Valued on" type="date" value={date} onChange={setDate} />
      {error ? <p role="alert" className="text-sm text-expense">{error}</p> : null}
      <Button size="lg" onClick={() => void submit()} disabled={revalue.isPending}>{revalue.isPending ? 'Saving…' : 'Save valuation'}</Button>
    </div>
  );
}

function EditHoldingSheet({ holding, onClose }: { holding: HoldingDto; onClose: () => void }) {
  const update = useUpdateInvestment();
  const { data: lines } = useBudget();
  const toast = useToast((s) => s.show);
  const [name, setName] = useState(holding.name);
  const [invested, setInvested] = useState(holding.openingInvestedPaise === null ? '' : String(holding.openingInvestedPaise / 100));
  const [sip, setSip] = useState(holding.monthlySipPaise === null ? '' : String(holding.monthlySipPaise / 100));
  const [sipDay, setSipDay] = useState(holding.sipDay ? String(holding.sipDay) : '');
  const [line, setLine] = useState(holding.budgetLineKey ?? '');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    try {
      await update.mutateAsync({
        id: holding.id,
        patch: {
          name: name.trim(),
          investedPaise: invested.trim() ? parseRupees(invested) : null,
          monthlySipPaise: sip.trim() ? parseRupees(sip) : null,
          sipDay: sipDay ? Number(sipDay) : null,
          budgetLineKey: line || null,
        },
      });
      toast('Investment updated');
      onClose();
    } catch (e) {
      setError(e instanceof RangeError ? 'Enter amounts in rupees' : e instanceof Error ? e.message : 'Saving failed');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <TextField id="eh-name" label="Name" value={name} onChange={setName} />
      <TextField id="eh-invested" label="Amount invested before importing" value={invested} onChange={setInvested} money hint="Leave empty if you don't know. Profit and loss stay hidden until it's set." />
      <div className="grid grid-cols-2 gap-3">
        <TextField id="eh-sip" label="Monthly SIP" value={sip} onChange={setSip} money />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="eh-sipday" className="text-sm font-medium text-ink-2">SIP day</label>
          <select id="eh-sipday" value={sipDay} onChange={(e) => setSipDay(e.target.value)} className={control}>
            <option value="">Not set</option>
            {Array.from({ length: 28 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="eh-line" className="text-sm font-medium text-ink-2">Counts towards budget line</label>
        <select id="eh-line" value={line} onChange={(e) => setLine(e.target.value)} className={control}>
          <option value="">None</option>
          {(lines ?? []).filter((l) => l.kind === 'invest').map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
        </select>
        <span className="text-[0.8125rem] text-ink-3">Purchases into this holding then fill that line in the monthly allocation.</span>
      </div>
      {error ? <p role="alert" className="text-sm text-expense">{error}</p> : null}
      <Button size="lg" onClick={() => void submit()} disabled={update.isPending}>{update.isPending ? 'Saving…' : 'Save'}</Button>
    </div>
  );
}

function AddHoldingSheet({ today, onClose }: { today: string; onClose: () => void }) {
  const create = useCreateInvestment();
  const toast = useToast((s) => s.show);
  const [name, setName] = useState('');
  const [assetClass, setAssetClass] = useState<HoldingDto['assetClass']>('mutual_fund');
  const [invested, setInvested] = useState('');
  const [value, setValue] = useState('');
  const [grams, setGrams] = useState('');
  const [price, setPrice] = useState('');
  const [purity, setPurity] = useState<'24K' | '22K' | '18K'>('22K');
  const [error, setError] = useState<string | null>(null);
  const isGold = assetClass === 'gold';

  const submit = async () => {
    setError(null);
    try {
      const gold = isGold ? { weightMg: gramsToMg(Number(grams)), purity, pricePerGramPaise: parseRupees(price) } : null;
      const parsed = investmentInputSchema.safeParse({
        name,
        assetClass,
        investedPaise: invested.trim() ? parseRupees(invested) : null,
        currentValuePaise: isGold ? 0 : parseRupees(value || '0'),
        valuedOn: today,
        gold,
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Check the details');
        return;
      }
      await create.mutateAsync(parsed.data);
      toast('Investment added');
      onClose();
    } catch (e) {
      setError(e instanceof RangeError ? 'Check the numbers you entered' : e instanceof Error ? e.message : 'Saving failed');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <TextField id="ah-name" label="Name" value={name} onChange={setName} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="ah-class" className="text-sm font-medium text-ink-2">Type</label>
        <select id="ah-class" value={assetClass} onChange={(e) => setAssetClass(e.target.value as HoldingDto['assetClass'])} className={control}>
          {(['mutual_fund', 'stock', 'gold', 'fixed_deposit', 'other_investment'] as const).map((k) => <option key={k} value={k}>{ASSET_CLASS_LABELS[k]}</option>)}
        </select>
      </div>
      {isGold ? (
        <div className="grid grid-cols-3 gap-3">
          <TextField id="ah-grams" label="Grams" value={grams} onChange={setGrams} money />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ah-purity" className="text-sm font-medium text-ink-2">Purity</label>
            <select id="ah-purity" value={purity} onChange={(e) => setPurity(e.target.value as '24K' | '22K' | '18K')} className={control}>
              <option>24K</option><option>22K</option><option>18K</option>
            </select>
          </div>
          <TextField id="ah-price" label="Price / gram" value={price} onChange={setPrice} money />
        </div>
      ) : (
        <TextField id="ah-value" label="Current value" value={value} onChange={setValue} money />
      )}
      <TextField id="ah-invested" label="Amount invested (optional)" value={invested} onChange={setInvested} money />
      {error ? <p role="alert" className="text-sm text-expense">{error}</p> : null}
      <Button size="lg" onClick={() => void submit()} disabled={create.isPending}>{create.isPending ? 'Adding…' : 'Add investment'}</Button>
    </div>
  );
}

type SheetState = { kind: 'revalue' | 'edit'; holding: HoldingDto } | { kind: 'add' } | null;

function HoldingRow({ h, onAction }: { h: HoldingDto; onAction: (kind: 'revalue' | 'edit') => void }) {
  const openCreate = useTransactionSheet((s) => s.openCreate);
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">{h.name}</p>
        <p className="text-[0.8125rem] text-ink-3">
          {ASSET_CLASS_LABELS[h.assetClass]}
          {h.gold ? `. ${h.gold.weightMg / 1000} g ${h.gold.purity} at ${formatINR(h.gold.pricePerGramPaise)}/g` : ''}
          {`. Valued ${longDate(h.lastValuedOn)}`}
          {h.addedSinceValuationPaise ? `, plus ${formatINR(h.addedSinceValuationPaise)} added since` : ''}
        </p>
      </div>
      <div className="flex items-center gap-4">
        <div className="text-right">
          <p className="num font-semibold text-ink">{formatINR(h.currentValuePaise)}</p>
          {h.profitPaise === null ? (
            <p className="text-xs text-ink-3">Invested amount unknown</p>
          ) : (
            <p className={cn('num text-xs', h.profitPaise >= 0 ? 'text-income' : 'text-expense')}>
              {formatINR(h.profitPaise, { signed: true })}
              {h.returnBp !== null ? ` (${formatPercentBp(h.returnBp, { signed: true })})` : ''}
            </p>
          )}
        </div>
        <div className="flex">
          <Button variant="ghost" size="icon" aria-label={`Add money to ${h.name}`} onClick={() => openCreate('investment')}><Plus /></Button>
          <Button variant="ghost" size="icon" aria-label={`Update value of ${h.name}`} onClick={() => onAction('revalue')}><RefreshCw /></Button>
          <Button variant="ghost" size="icon" aria-label={`Edit ${h.name}`} onClick={() => onAction('edit')}><Pencil /></Button>
        </div>
      </div>
    </li>
  );
}

function InvestmentsContent() {
  const { data, isPending, isError, error } = useInvestments();
  const { data: setup } = useSetup();
  const [sheet, setSheet] = useState<SheetState>(null);
  const close = () => setSheet(null);

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">Investments</h1>
        <Button variant="outline" onClick={() => setSheet({ kind: 'add' })}><Plus />Add investment</Button>
      </header>
      {isPending ? <div className="h-64 animate-pulse rounded-panel border border-line bg-surface" /> : null}
      {isError ? <p className="text-sm text-expense">{error.message}</p> : null}
      {data ? (
        <>
          <Panel>
            <p className="text-sm text-ink-3">Portfolio value</p>
            <p className="num mt-1 text-[2rem] font-semibold tracking-[-0.03em] text-ink">{formatINR(data.totalValuePaise)}</p>
            <p className="num mt-1 text-sm text-ink-2">
              {data.knownInvestedPaise > 0 ? `${formatINR(data.knownProfitPaise, { signed: true })} on ${formatINR(data.knownInvestedPaise)} where the invested amount is known. ` : ''}
              {data.holdingsWithUnknownCost ? `${data.holdingsWithUnknownCost} holding${data.holdingsWithUnknownCost === 1 ? '' : 's'} without an invested amount.` : ''}
            </p>
            <div className="mt-5 flex h-3 gap-[2px] overflow-hidden rounded-[4px]" aria-hidden>
              {data.allocation.map((a) => (
                <div key={a.assetClass} style={{ flexGrow: a.valuePaise, flexBasis: 0, background: `var(--asset-${a.assetClass})` }} />
              ))}
            </div>
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              {data.allocation.map((a) => (
                <div key={a.assetClass} className="flex items-center gap-2">
                  <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: `var(--asset-${a.assetClass})` }} />
                  <dt className="text-ink-2">{a.label}</dt>
                  <dd className="num font-medium text-ink">{formatPercentBp(a.shareBp)}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel aria-labelledby="holdings-heading">
            <PanelHeader id="holdings-heading" title="Holdings" hint="Values are your own manual valuations, plus purchases since." />
            <ul className="divide-y divide-line">
              {data.holdings.map((h) => <HoldingRow key={h.id} h={h} onAction={(kind) => setSheet({ kind, holding: h })} />)}
            </ul>
          </Panel>
        </>
      ) : null}

      <Sheet open={sheet !== null} onOpenChange={(v) => !v && close()}>
        <SheetContent title={sheet?.kind === 'add' ? 'Add an investment' : sheet?.kind === 'revalue' ? `Update value: ${sheet.holding.name}` : sheet?.kind === 'edit' ? `Edit ${sheet.holding.name}` : 'Investment'}>
          {sheet?.kind === 'revalue' && setup ? <RevalueSheet holding={sheet.holding} today={setup.today} onClose={close} /> : null}
          {sheet?.kind === 'edit' ? <EditHoldingSheet holding={sheet.holding} onClose={close} /> : null}
          {sheet?.kind === 'add' && setup ? <AddHoldingSheet today={setup.today} onClose={close} /> : null}
        </SheetContent>
      </Sheet>
      {data?.holdings.length === 0 ? <p className="flex items-center gap-2 text-sm text-ink-3"><TrendingUp className="size-4" />No investments yet.</p> : null}
    </div>
  );
}

export function InvestmentsPage() {
  return (
    <FinanceGate title="Investments">
      <InvestmentsContent />
    </FinanceGate>
  );
}
