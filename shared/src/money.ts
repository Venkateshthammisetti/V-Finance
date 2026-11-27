/**
 * Money primitives.
 *
 * Every amount in V-Finance is an integer number of paise (₹1 = 100 paise).
 * Floating-point rupee values only exist at the edges (user input, display).
 */
export type Paise = number;

export const PAISE_PER_RUPEE = 100;

/** Basis points: 10_000 bp = 100%. Used for rates and shares so they stay integers. */
export type BasisPoints = number;
export const BP_PER_WHOLE = 10_000;

export function isPaise(value: unknown): value is Paise {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function assertPaise(value: number, label = 'amount'): asserts value is Paise {
  if (!isPaise(value)) {
    throw new RangeError(`${label} must be a whole number of paise, received ${String(value)}`);
  }
}

/**
 * Convert a rupee number (at most 2 decimal places) to paise.
 * Throws instead of silently rounding sub-paise values.
 */
export function rupees(amount: number): Paise {
  if (!Number.isFinite(amount)) throw new RangeError(`Invalid rupee amount: ${amount}`);
  const scaled = amount * PAISE_PER_RUPEE;
  const paise = Math.round(scaled);
  if (Math.abs(scaled - paise) > 1e-6) {
    throw new RangeError(`Rupee amount has more than 2 decimal places: ${amount}`);
  }
  assertPaise(paise);
  return paise;
}

/**
 * Parse user-typed rupee text such as "1,00,000", "₹ 42,851.50" or "250".
 * Uses string arithmetic so values like "1.005" are rejected, never rounded.
 */
export function parseRupees(input: string): Paise {
  const cleaned = input.replace(/[₹,\s]/g, '');
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) throw new RangeError(`Enter an amount in rupees with at most 2 decimals, received "${input}"`);
  const [, sign, whole = '0', fraction = ''] = match;
  const paise = Number(whole) * PAISE_PER_RUPEE + Number(fraction.padEnd(2, '0'));
  assertPaise(paise);
  return sign ? -paise : paise;
}

/** Display-only conversion. Never feed the result back into calculations. */
export function toRupeeNumber(paise: Paise): number {
  return paise / PAISE_PER_RUPEE;
}

export function sumPaise(values: readonly Paise[]): Paise {
  let total = 0;
  for (const value of values) {
    assertPaise(value);
    total += value;
  }
  assertPaise(total, 'total');
  return total;
}

/** part / whole expressed in basis points, rounded half-up. Returns null when whole is 0. */
export function ratioBp(part: Paise, whole: Paise): BasisPoints | null {
  if (whole === 0) return null;
  return Math.round((part * BP_PER_WHOLE) / whole);
}

/** Percentage change from previous to current, in basis points. Null when previous is 0. */
export function changeBp(current: Paise, previous: Paise): BasisPoints | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) * BP_PER_WHOLE) / Math.abs(previous));
}
