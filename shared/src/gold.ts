import { type Paise, assertPaise } from './money.js';

export type GoldPurity = '24K' | '22K' | '18K';

/**
 * Value of a gold holding from its weight and a manually entered price per gram.
 * Weight is stored in milligrams (integer) so 33 g = 33_000 mg.
 * The price is the user's own valuation for that purity — no live prices are assumed.
 */
export function goldValuePaise(weightMg: number, pricePerGramPaise: Paise): Paise {
  if (!Number.isSafeInteger(weightMg) || weightMg < 0) {
    throw new RangeError('Gold weight must be a non-negative whole number of milligrams');
  }
  assertPaise(pricePerGramPaise, 'gold price per gram');
  if (pricePerGramPaise < 0) throw new RangeError('Gold price per gram cannot be negative');
  return Math.round((weightMg * pricePerGramPaise) / 1000);
}

export function gramsToMg(grams: number): number {
  const mg = Math.round(grams * 1000);
  if (Math.abs(grams * 1000 - mg) > 1e-6) {
    throw new RangeError('Gold weight supports at most 3 decimal places of grams');
  }
  return mg;
}
