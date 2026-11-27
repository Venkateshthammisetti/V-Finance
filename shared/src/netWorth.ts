import { type BasisPoints, type Paise, assertPaise, ratioBp, sumPaise } from './money.js';

export type AssetClass =
  | 'bank'
  | 'mutual_fund'
  | 'stock'
  | 'gold'
  | 'fixed_deposit'
  | 'other_investment';

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  bank: 'Bank balance',
  mutual_fund: 'Mutual funds',
  stock: 'Stocks',
  gold: 'Gold',
  fixed_deposit: 'Fixed deposits',
  other_investment: 'Other investments',
};

/** Fixed display order so a class keeps its position (and colour) everywhere. */
export const ASSET_CLASS_ORDER: readonly AssetClass[] = [
  'bank',
  'mutual_fund',
  'gold',
  'stock',
  'fixed_deposit',
  'other_investment',
];

export interface AssetHolding {
  /** Stable id of the source record (account or investment). Used to prevent double counting. */
  id: string;
  label: string;
  assetClass: AssetClass;
  valuePaise: Paise;
}

export type LiabilityKind = 'credit_card' | 'loan' | 'other';

export interface Liability {
  id: string;
  label: string;
  kind: LiabilityKind;
  outstandingPaise: Paise;
}

export interface AssetClassTotal {
  assetClass: AssetClass;
  label: string;
  valuePaise: Paise;
  /** Share of gross assets. */
  shareBp: BasisPoints;
}

export interface NetWorthBreakdown {
  grossAssetsPaise: Paise;
  liabilitiesPaise: Paise;
  netWorthPaise: Paise;
  bankBalancePaise: Paise;
  investmentsPaise: Paise;
  byClass: AssetClassTotal[];
}

function assertUniqueIds(items: readonly { id: string }[], what: string): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) {
      throw new Error(`Duplicate ${what} "${item.id}" would be counted twice in net worth`);
    }
    seen.add(item.id);
  }
}

/**
 * Gross assets = bank balances + investment valuations.
 * Net worth = gross assets − recorded liabilities (credit-card outstanding etc.).
 * Each holding is counted exactly once; duplicate ids throw.
 */
export function computeNetWorth(
  assets: readonly AssetHolding[],
  liabilities: readonly Liability[],
): NetWorthBreakdown {
  assertUniqueIds(assets, 'asset');
  assertUniqueIds(liabilities, 'liability');

  for (const asset of assets) assertPaise(asset.valuePaise, `value of ${asset.label}`);
  for (const liability of liabilities) {
    assertPaise(liability.outstandingPaise, `outstanding on ${liability.label}`);
    if (liability.outstandingPaise < 0) {
      throw new RangeError(`Outstanding on ${liability.label} cannot be negative`);
    }
  }

  const grossAssetsPaise = sumPaise(assets.map((a) => a.valuePaise));
  const liabilitiesPaise = sumPaise(liabilities.map((l) => l.outstandingPaise));
  const bankBalancePaise = sumPaise(
    assets.filter((a) => a.assetClass === 'bank').map((a) => a.valuePaise),
  );

  const byClass: AssetClassTotal[] = ASSET_CLASS_ORDER.map((assetClass) => {
    const valuePaise = sumPaise(
      assets.filter((a) => a.assetClass === assetClass).map((a) => a.valuePaise),
    );
    return {
      assetClass,
      label: ASSET_CLASS_LABELS[assetClass],
      valuePaise,
      shareBp: ratioBp(valuePaise, grossAssetsPaise) ?? 0,
    };
  }).filter((entry) => entry.valuePaise !== 0);

  return {
    grossAssetsPaise,
    liabilitiesPaise,
    netWorthPaise: grossAssetsPaise - liabilitiesPaise,
    bankBalancePaise,
    investmentsPaise: grossAssetsPaise - bankBalancePaise,
    byClass,
  };
}
