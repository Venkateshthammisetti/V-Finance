/**
 * Tax and business reserve — an ESTIMATE for planning, not tax advice.
 * Indian financial year: 1 April to 31 March.
 */
import { type BasisPoints, type Paise, BP_PER_WHOLE } from './money.js';
import { type CalendarDate } from './time.js';

export interface FinancialYear {
  /** e.g. 2026 for FY 2026–27 */
  startYear: number;
  startKey: string;
  endKey: string;
  label: string;
}

export function financialYearOf(date: CalendarDate): FinancialYear {
  const startYear = date.month >= 4 ? date.year : date.year - 1;
  return {
    startYear,
    startKey: `${startYear}-04-01`,
    endKey: `${startYear + 1}-03-31`,
    label: `FY ${startYear}–${String((startYear + 1) % 100).padStart(2, '0')}`,
  };
}

export interface TaxReserveInput {
  /** Academy profit for the financial year so far (fees − academy costs). */
  academyProfitPaise: Paise;
  /** User-configured effective rate on academy profit. */
  estimatedRateBp: BasisPoints;
  /** Confirmed tax-reserve allocations this financial year. */
  reserveSetAsidePaise: Paise;
  /** Tax payments recorded this financial year. */
  taxPaidPaise: Paise;
  /** Cash the academy should keep for running costs. */
  operatingReserveTargetPaise: Paise;
}

export interface TaxReserve {
  estimatedTaxPaise: Paise;
  /** Set aside minus already paid. */
  reserveBalancePaise: Paise;
  /** Estimated tax not yet paid or covered by the reserve. */
  reserveGapPaise: Paise;
  /** Profit after estimated tax and the operating reserve — what could be taken out. */
  distributableProfitPaise: Paise;
}

export function computeTaxReserve(input: TaxReserveInput): TaxReserve {
  if (input.estimatedRateBp < 0 || input.estimatedRateBp > BP_PER_WHOLE) {
    throw new RangeError('Estimated tax rate must be between 0% and 100%');
  }
  const estimatedTaxPaise = Math.round((Math.max(input.academyProfitPaise, 0) * input.estimatedRateBp) / BP_PER_WHOLE);
  const reserveBalancePaise = input.reserveSetAsidePaise - input.taxPaidPaise;
  const reserveGapPaise = Math.max(estimatedTaxPaise - input.taxPaidPaise - Math.max(reserveBalancePaise, 0), 0);
  return {
    estimatedTaxPaise,
    reserveBalancePaise,
    reserveGapPaise,
    distributableProfitPaise: input.academyProfitPaise - estimatedTaxPaise - input.operatingReserveTargetPaise,
  };
}

export const TAX_DISCLAIMER =
  'This is an estimate from the rate you set, for planning only. It is not tax advice. Confirm your actual liability with a qualified tax professional.';
