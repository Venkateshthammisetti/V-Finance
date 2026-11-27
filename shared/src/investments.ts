/**
 * Investment positions from manual valuations. No live prices are assumed:
 *
 *   current value = latest manual valuation + purchases dated after that valuation
 *   invested      = known opening investment + every purchase (unknown when the opening amount is unknown)
 *   profit/loss   = current value − invested (only when invested is known)
 */
import { type BasisPoints, type Paise, assertPaise, ratioBp } from './money.js';
import { type DateKey } from './time.js';

export interface Valuation {
  valuePaise: Paise;
  date: DateKey;
  /** When it was entered (ISO). Breaks same-day ties with purchases. */
  recordedAt?: string;
}

export interface Purchase {
  amountPaise: Paise;
  date: DateKey;
  recordedAt?: string;
}

/** Is the purchase after the valuation? Same day: only if it was recorded after the valuation was. */
function isAfter(p: Purchase, v: Valuation): boolean {
  if (p.date !== v.date) return p.date > v.date;
  return Boolean(p.recordedAt && v.recordedAt && p.recordedAt > v.recordedAt);
}

export interface InvestmentPosition {
  currentValuePaise: Paise;
  /** Purchases since the last valuation, already added to the current value. */
  addedSinceValuationPaise: Paise;
  investedPaise: Paise | null;
  profitPaise: Paise | null;
  returnBp: BasisPoints | null;
  lastValuedOn: DateKey;
}

export function computeInvestmentPosition(
  openingInvestedPaise: Paise | null,
  valuations: readonly Valuation[],
  purchases: readonly Purchase[],
): InvestmentPosition {
  if (!valuations.length) throw new Error('An investment needs at least one valuation');
  const key = (v: Valuation) => `${v.date}|${v.recordedAt ?? ''}`;
  const latest = [...valuations].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)).at(-1)!;
  assertPaise(latest.valuePaise, 'valuation');
  if (latest.valuePaise < 0) throw new RangeError('A valuation cannot be negative');

  let addedSinceValuationPaise = 0;
  let purchasedTotal = 0;
  for (const p of purchases) {
    assertPaise(p.amountPaise, 'purchase');
    purchasedTotal += p.amountPaise;
    if (isAfter(p, latest)) addedSinceValuationPaise += p.amountPaise;
  }

  const currentValuePaise = latest.valuePaise + addedSinceValuationPaise;
  const investedPaise = openingInvestedPaise === null ? null : openingInvestedPaise + purchasedTotal;
  const profitPaise = investedPaise === null ? null : currentValuePaise - investedPaise;
  return {
    currentValuePaise,
    addedSinceValuationPaise,
    investedPaise,
    profitPaise,
    returnBp: profitPaise === null || !investedPaise ? null : ratioBp(profitPaise, investedPaise),
    lastValuedOn: latest.date,
  };
}
