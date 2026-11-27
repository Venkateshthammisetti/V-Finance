/**
 * Phase 4: credit cards, investments and the tax / business reserve.
 * Calculations come from @vfin/shared; this service gathers inputs and persists changes.
 */
import {
  type CardBill,
  type InvestmentPosition,
  type TaxReserve,
  type FinancialYear,
  computeAcademyMonth,
  computeCardBill,
  computeInvestmentPosition,
  computeMonthFlows,
  computeNetWorth,
  computeTaxReserve,
  financialYearOf,
  formatYearMonthKey,
  goldValuePaise,
  istDateKey,
  parseYearMonthKey,
  addMonths,
  compareYearMonth,
  toISTDate,
  TAX_DISCLAIMER,
} from '@vfin/shared';
import {
  type CreditCardInput,
  type InvestmentInput,
  type TaxSettingsInput,
  type ValuationInput,
} from '@vfin/shared/schemas';
import { Types } from 'mongoose';
import { HttpError } from '../middleware/errors.js';
import {
  Allocation,
  AuditLog,
  CreditCard,
  IncomeSource,
  Investment,
  InvestmentValuation,
  Transaction,
} from '../models/finance.js';
import { User } from '../models/User.js';
import { loadLedger } from './ledgerService.js';

const oid = (id: string) => new Types.ObjectId(id);

/* ------------------------------------------------------------ Credit cards */

export interface CardDto extends CardBill {
  id: string;
  name: string;
  bankName: string | null;
  creditLimitPaise: number | null;
  billingDay: number | null;
  statementDate: string | null;
  statementBalancePaise: number | null;
  minimumDuePaise: number | null;
  dueDate: string | null;
  openingOutstandingPaise: number;
  openingDate: string;
  outstandingPaise: number;
  paidSinceStatementPaise: number;
  payments: { id: string; amountPaise: number; date: string; accountId: string | null }[];
}

export async function listCards(userId: string, now: Date): Promise<CardDto[]> {
  const ledger = await loadLedger(userId);
  const today = istDateKey(now);
  const payments = ledger.transactions.filter((t) => t.type === 'card_payment');
  return ledger.cards.map((card) => {
    const id = String(card._id);
    const cardPayments = payments.filter((p) => p.creditCardId === id).sort((a, b) => (a.date < b.date ? 1 : -1));
    const statementDate = card.statementDate ?? null;
    const paidSinceStatementPaise = statementDate
      ? cardPayments.filter((p) => p.date >= statementDate).reduce((s, p) => s + p.amountPaise, 0)
      : 0;
    const outstandingPaise = ledger.balances.cards.get(id) ?? card.openingOutstandingPaise;
    const bill = computeCardBill(
      {
        outstandingPaise,
        creditLimitPaise: card.creditLimitPaise ?? null,
        statementDate,
        statementBalancePaise: card.statementBalancePaise ?? null,
        minimumDuePaise: card.minimumDuePaise ?? null,
        dueDate: card.dueDate ?? null,
        paidSinceStatementPaise,
      },
      today,
    );
    return {
      ...bill,
      id,
      name: card.name,
      bankName: card.bankName ?? null,
      creditLimitPaise: card.creditLimitPaise ?? null,
      billingDay: card.billingDay ?? null,
      statementDate,
      statementBalancePaise: card.statementBalancePaise ?? null,
      minimumDuePaise: card.minimumDuePaise ?? null,
      dueDate: card.dueDate ?? null,
      openingOutstandingPaise: card.openingOutstandingPaise,
      openingDate: card.openingDate,
      outstandingPaise,
      paidSinceStatementPaise,
      payments: cardPayments.map((p) => ({ id: p.id, amountPaise: p.amountPaise, date: p.date, accountId: p.accountId })),
    };
  });
}

export async function updateCard(userId: string, id: string, input: CreditCardInput): Promise<void> {
  const owner = oid(userId);
  const doc = await CreditCard.findOne({ _id: oid(id), userId: owner, deletedAt: null });
  if (!doc) throw new HttpError(404, 'not_found', 'Card not found');
  const before = doc.toObject();
  doc.set(input);
  await doc.save();
  await AuditLog.create({ userId: owner, entity: 'credit_card', entityId: doc._id, action: 'update', before, after: input });
}

export async function createCard(
  userId: string,
  input: { name: string; bankName: string | null; creditLimitPaise: number | null; openingOutstandingPaise: number; openingDate: string },
): Promise<string> {
  const owner = oid(userId);
  const doc = await CreditCard.create({ userId: owner, ...input });
  await AuditLog.create({ userId: owner, entity: 'credit_card', entityId: doc._id, action: 'create', after: input });
  return String(doc._id);
}

/* ------------------------------------------------------------- Investments */

export interface InvestmentDto extends InvestmentPosition {
  id: string;
  name: string;
  assetClass: 'mutual_fund' | 'stock' | 'gold' | 'fixed_deposit' | 'other_investment';
  openingInvestedPaise: number | null;
  monthlySipPaise: number | null;
  sipDay: number | null;
  budgetLineKey: string | null;
  gold: { weightMg: number; purity: '24K' | '22K' | '18K'; pricePerGramPaise: number } | null;
  valuations: { valuePaise: number; date: string; source: 'opening' | 'manual'; recordedAt: string }[];
  purchases: { id: string; amountPaise: number; date: string; accountId: string | null; recordedAt: string }[];
}

type InvestmentLean = {
  _id: Types.ObjectId;
  name: string;
  assetClass: InvestmentDto['assetClass'];
  investedPaise?: number | null;
  currentValuePaise: number;
  valuedOn: string;
  monthlySipPaise?: number | null;
  sipDay?: number | null;
  budgetLineKey?: string | null;
  gold?: InvestmentDto['gold'];
  createdAt: Date;
};

export async function listInvestments(userId: string): Promise<InvestmentDto[]> {
  const owner = oid(userId);
  const [holdings, valuations, purchases] = await Promise.all([
    Investment.find({ userId: owner, deletedAt: null }).sort({ createdAt: 1 }).lean<InvestmentLean[]>(),
    InvestmentValuation.find({ userId: owner }).sort({ date: 1, createdAt: 1 }).lean(),
    Transaction.find({ userId: owner, deletedAt: null, type: 'investment' }, { amountPaise: 1, date: 1, investmentId: 1, accountId: 1, createdAt: 1 })
      .sort({ date: -1 })
      .lean(),
  ]);

  return holdings.map((h) => {
    const id = String(h._id);
    const history = valuations
      .filter((v) => String(v.investmentId) === id)
      .map((v) => ({ valuePaise: v.valuePaise, date: v.date, source: v.source, recordedAt: v.createdAt.toISOString() }));
    // Holdings imported before valuation history existed carry their opening valuation on the document.
    const series = history.length
      ? history
      : [{ valuePaise: h.currentValuePaise, date: h.valuedOn, source: 'opening' as const, recordedAt: h.createdAt.toISOString() }];
    const bought = purchases
      .filter((p) => String(p.investmentId) === id)
      .map((p) => ({
        id: String(p._id),
        amountPaise: p.amountPaise,
        date: p.date,
        accountId: p.accountId ? String(p.accountId) : null,
        recordedAt: p.createdAt.toISOString(),
      }));
    return {
      ...computeInvestmentPosition(h.investedPaise ?? null, series, bought),
      id,
      name: h.name,
      assetClass: h.assetClass,
      openingInvestedPaise: h.investedPaise ?? null,
      monthlySipPaise: h.monthlySipPaise ?? null,
      sipDay: h.sipDay ?? null,
      budgetLineKey: h.budgetLineKey ?? null,
      gold: h.gold ?? null,
      valuations: series,
      purchases: bought,
    };
  });
}

export async function investmentSummary(userId: string) {
  const holdings = await listInvestments(userId);
  const breakdown = computeNetWorth(
    holdings.map((h) => ({ id: h.id, label: h.name, assetClass: h.assetClass, valuePaise: h.currentValuePaise })),
    [],
  );
  const known = holdings.filter((h) => h.investedPaise !== null);
  return {
    holdings,
    totalValuePaise: breakdown.grossAssetsPaise,
    allocation: breakdown.byClass,
    knownInvestedPaise: known.reduce((s, h) => s + h.investedPaise!, 0),
    knownProfitPaise: known.reduce((s, h) => s + h.profitPaise!, 0),
    holdingsWithUnknownCost: holdings.length - known.length,
  };
}

export async function createInvestment(userId: string, input: InvestmentInput): Promise<string> {
  const owner = oid(userId);
  const currentValuePaise = input.gold ? goldValuePaise(input.gold.weightMg, input.gold.pricePerGramPaise) : input.currentValuePaise;
  const doc = await Investment.create({ userId: owner, ...input, currentValuePaise });
  await InvestmentValuation.create({ userId: owner, investmentId: doc._id, valuePaise: currentValuePaise, date: input.valuedOn, source: 'opening', gold: input.gold });
  await AuditLog.create({ userId: owner, entity: 'investment', entityId: doc._id, action: 'create', after: input });
  return String(doc._id);
}

export async function updateInvestment(userId: string, id: string, patch: Partial<Record<string, unknown>>): Promise<void> {
  const owner = oid(userId);
  const doc = await Investment.findOne({ _id: oid(id), userId: owner, deletedAt: null });
  if (!doc) throw new HttpError(404, 'not_found', 'Investment not found');
  const before = doc.toObject();
  doc.set(patch);
  await doc.save();
  await AuditLog.create({ userId: owner, entity: 'investment', entityId: doc._id, action: 'update', before, after: patch });
}

/** Records a manual valuation. Earlier valuations are kept as history. */
export async function revalueInvestment(userId: string, id: string, input: ValuationInput): Promise<void> {
  const owner = oid(userId);
  const doc = await Investment.findOne({ _id: oid(id), userId: owner, deletedAt: null });
  if (!doc) throw new HttpError(404, 'not_found', 'Investment not found');

  let valuePaise: number;
  let gold = null;
  if ('gold' in input) {
    if (doc.assetClass !== 'gold') throw new HttpError(422, 'not_gold', 'Only gold holdings are valued by weight and price');
    valuePaise = goldValuePaise(input.gold.weightMg, input.gold.pricePerGramPaise);
    gold = input.gold;
  } else {
    if (doc.assetClass === 'gold') throw new HttpError(422, 'gold_needs_weight', 'Update gold with its weight and price per gram');
    valuePaise = input.valuePaise;
  }

  const hasHistory = await InvestmentValuation.exists({ userId: owner, investmentId: doc._id });
  if (!hasHistory) {
    // Backfill the opening valuation with its original timestamp so same-day ordering stays correct.
    await InvestmentValuation.create(
      [
        {
          userId: owner,
          investmentId: doc._id,
          valuePaise: doc.currentValuePaise,
          date: doc.valuedOn,
          source: 'opening',
          gold: doc.gold ?? null,
          createdAt: doc.createdAt,
          updatedAt: doc.createdAt,
        },
      ],
      { timestamps: false },
    );
  }
  await InvestmentValuation.create({ userId: owner, investmentId: doc._id, valuePaise, date: input.date, source: 'manual', gold });
  if (input.date >= doc.valuedOn) {
    doc.set({ currentValuePaise: valuePaise, valuedOn: input.date, ...(gold ? { gold } : {}) });
    await doc.save();
  }
  await AuditLog.create({ userId: owner, entity: 'investment', entityId: doc._id, action: 'update', after: { valuation: valuePaise, date: input.date } });
}

/* -------------------------------------------------------------------- Tax */

export interface TaxSummary extends TaxReserve {
  financialYear: FinancialYear;
  settings: TaxSettingsInput | null;
  academyProfitPaise: number;
  academyCollectedPaise: number;
  academyCostsPaise: number;
  reserveSetAsidePaise: number;
  taxPaidPaise: number;
  monthly: { monthKey: string; collectedPaise: number; costsPaise: number; profitPaise: number }[];
  disclaimer: string;
}

export async function getTaxSummary(userId: string, now: Date): Promise<TaxSummary> {
  const owner = oid(userId);
  const today = toISTDate(now);
  const fy = financialYearOf(today);
  const [user, ledger, business, reserves] = await Promise.all([
    User.findById(owner, { taxSettings: 1 }).lean(),
    loadLedger(userId),
    IncomeSource.findOne({ userId: owner, kind: 'business', deletedAt: null }).lean(),
    Allocation.aggregate<{ total: number }>([
      { $match: { userId: owner, deletedAt: null, lineKind: 'reserve', date: { $gte: fy.startKey, $lte: fy.endKey } } },
      { $group: { _id: null, total: { $sum: '$amountPaise' } } },
    ]),
  ]);

  const monthly = [];
  let collected = 0;
  let costs = 0;
  let taxPaid = 0;
  const thisMonth = { year: today.year, month: today.month };
  for (let m = parseYearMonthKey(fy.startKey.slice(0, 7)); compareYearMonth(m, thisMonth) <= 0; m = addMonths(m, 1)) {
    const flows = computeMonthFlows(ledger.transactions, formatYearMonthKey(m));
    const academy = computeAcademyMonth(flows, business ? String(business._id) : null);
    const monthCosts = academy.operatingExpensesPaise + academy.teacherPaymentsPaise;
    collected += academy.collectedPaise;
    costs += monthCosts;
    taxPaid += flows.expensesByCategory.taxes ?? 0;
    monthly.push({ monthKey: formatYearMonthKey(m), collectedPaise: academy.collectedPaise, costsPaise: monthCosts, profitPaise: academy.profitPaise });
  }

  const settings = user?.taxSettings
    ? { estimatedRateBp: user.taxSettings.estimatedRateBp, operatingReserveTargetPaise: user.taxSettings.operatingReserveTargetPaise }
    : null;
  const reserveSetAsidePaise = reserves[0]?.total ?? 0;
  const academyProfitPaise = collected - costs;
  const reserve = computeTaxReserve({
    academyProfitPaise,
    estimatedRateBp: settings?.estimatedRateBp ?? 0,
    reserveSetAsidePaise,
    taxPaidPaise: taxPaid,
    operatingReserveTargetPaise: settings?.operatingReserveTargetPaise ?? 0,
  });

  return {
    ...reserve,
    financialYear: fy,
    settings,
    academyProfitPaise,
    academyCollectedPaise: collected,
    academyCostsPaise: costs,
    reserveSetAsidePaise,
    taxPaidPaise: taxPaid,
    monthly,
    disclaimer: TAX_DISCLAIMER,
  };
}

export async function updateTaxSettings(userId: string, input: TaxSettingsInput): Promise<void> {
  const owner = oid(userId);
  const before = await User.findById(owner, { taxSettings: 1 }).lean();
  await User.updateOne({ _id: owner }, { $set: { taxSettings: input } }, { runValidators: true });
  await AuditLog.create({ userId: owner, entity: 'tax_settings', action: 'update', before: before?.taxSettings ?? null, after: input });
}
