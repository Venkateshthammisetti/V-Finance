import { type BasisPoints, type Paise, BP_PER_WHOLE, toRupeeNumber } from './money.js';

const LOCALE = 'en-IN';

const wholeRupeeFormatter = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const paiseFormatter = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export interface FormatINROptions {
  /** Show two decimal places. Defaults to true only when the amount has paise. */
  paise?: boolean;
  /** Prefix positive values with "+". */
  signed?: boolean;
}

/** ₹6,48,392 — Indian digit grouping (lakh/crore). */
export function formatINR(amount: Paise, options: FormatINROptions = {}): string {
  const showPaise = options.paise ?? amount % 100 !== 0;
  const formatter = showPaise ? paiseFormatter : wholeRupeeFormatter;
  const text = formatter.format(toRupeeNumber(amount));
  return options.signed && amount > 0 ? `+${text}` : text;
}

/** Short form for tight spaces and chart axes: ₹6.48L, ₹1.2Cr, ₹42.9K. */
export function formatINRCompact(amount: Paise): string {
  const value = toRupeeNumber(amount);
  const abs = Math.abs(value);
  const sign = value < 0 ? '−' : '';
  const scaled = (divisor: number, suffix: string) =>
    `${sign}₹${trimDecimals(abs / divisor)}${suffix}`;
  if (abs >= 1_00_00_000) return scaled(1_00_00_000, 'Cr');
  if (abs >= 1_00_000) return scaled(1_00_000, 'L');
  if (abs >= 1_000) return scaled(1_000, 'K');
  return `${sign}₹${Math.round(abs)}`;
}

function trimDecimals(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, '');
}

/** 4180 bp → "41.8%". */
export function formatPercentBp(bp: BasisPoints, options: { signed?: boolean } = {}): string {
  const pct = bp / (BP_PER_WHOLE / 100);
  const text = `${trimDecimals(Math.abs(pct)).replace(/(\.\d)\d$/, '$1')}%`;
  if (bp < 0) return `−${text}`;
  return options.signed && bp > 0 ? `+${text}` : text;
}
