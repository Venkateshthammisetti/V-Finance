import { type HoldingHistory, type LedgerSnapshotInput } from '@vfin/shared';
import { Types } from 'mongoose';
import { IncomeSource } from '../models/finance.js';
import { loadLedger } from './ledgerService.js';
import { listInvestments } from './portfolioService.js';

const oid = (id: string) => new Types.ObjectId(id);

/** Everything needed to rebuild point-in-time figures for one user. */
export async function loadSnapshotInput(userId: string): Promise<LedgerSnapshotInput & { academySourceId: string | null }> {
  const [ledger, holdings, business] = await Promise.all([
    loadLedger(userId),
    listInvestments(userId),
    IncomeSource.findOne({ userId: oid(userId), kind: 'business', deletedAt: null }, { _id: 1 }).lean(),
  ]);
  const histories: HoldingHistory[] = holdings.map((h) => ({
    id: h.id,
    assetClass: h.assetClass,
    openingInvestedPaise: h.openingInvestedPaise,
    valuations: h.valuations,
    purchases: h.purchases,
  }));
  return {
    accounts: ledger.accounts.map((a) => ({ id: String(a._id), openingBalancePaise: a.openingBalancePaise, openingDate: a.openingDate })),
    cards: ledger.cards.map((c) => ({ id: String(c._id), openingOutstandingPaise: c.openingOutstandingPaise, openingDate: c.openingDate })),
    transactions: ledger.transactions,
    holdings: histories,
    academySourceId: business ? String(business._id) : null,
  };
}
