/**
 * Initial financial profile supplied by the user.
 * Used to seed a new account (server) and to power demo mode (client).
 * Values the user has not provided are null — never guessed.
 */
import { type AssetClass } from './netWorth.js';
import { type GoldPurity, goldValuePaise, gramsToMg } from './gold.js';
import { type Paise, rupees } from './money.js';
import { type DayWindow, type YearMonth } from './time.js';

export const CURRENCY = 'INR';
export const COUNTRY = 'IN';

export type AccountType = 'salary' | 'savings' | 'current';

export interface SeedAccount {
  key: string;
  name: string;
  bankName: string;
  accountType: AccountType;
  openingBalancePaise: Paise;
  purpose: string;
}

export type IncomeKind = 'salary' | 'business';

export interface SeedIncomeSource {
  key: string;
  name: string;
  kind: IncomeKind;
  /** For salary this is in-hand pay; for the academy it is expected NET profit. Expected ≠ received. */
  expectedMonthlyPaise: Paise;
  expectedBasis: 'in_hand' | 'net_profit';
  window: DayWindow;
  receivingAccountKey: string;
}

export interface SeedGold {
  weightMg: number;
  purity: GoldPurity;
  /** User-provided valuation per gram; updated manually. */
  pricePerGramPaise: Paise;
}

export interface SeedInvestment {
  key: string;
  name: string;
  assetClass: AssetClass;
  /** Amount originally invested. Null when not provided. */
  investedPaise: Paise | null;
  currentValuePaise: Paise;
  monthlySipPaise: Paise | null;
  /** Budget line this holding fulfils, so purchases count towards it. */
  budgetLineKey: string | null;
  gold: SeedGold | null;
}

export interface SeedCreditCard {
  key: string;
  name: string;
  bankName: string | null;
  creditLimitPaise: Paise | null;
  outstandingPaise: Paise;
  billingDay: number | null;
  dueDate: string | null;
  minimumDuePaise: Paise | null;
}

export interface SeedGoal {
  key: string;
  name: string;
  targetPaise: Paise;
  monthlyContributionPaise: Paise;
  targetDate: YearMonth | null;
  /** Starts at zero: only confirmed contributions count towards progress. */
  savedPaise: Paise;
}

export type BudgetLineKind = 'spend' | 'invest' | 'save' | 'reserve' | 'buffer';

export interface SeedBudgetLine {
  key: string;
  label: string;
  kind: BudgetLineKind;
  plannedPaise: Paise;
  /** Goal this line funds, when it funds one. */
  goalKey: string | null;
  /** Allocation order: lower fills first. */
  priority: number;
}

const GOLD: SeedGold = {
  weightMg: gramsToMg(33),
  purity: '22K',
  pricePerGramPaise: rupees(11_500),
};

export const SEED_PROFILE = {
  currency: CURRENCY,
  country: COUNTRY,
  accounts: [
    {
      key: 'hdfc',
      name: 'HDFC Salary Account',
      bankName: 'HDFC Bank',
      accountType: 'salary',
      openingBalancePaise: rupees(42_851),
      purpose: 'Salary and personal expenses',
    },
    {
      key: 'sbi',
      name: 'SBI Savings Account',
      bankName: 'State Bank of India',
      accountType: 'savings',
      openingBalancePaise: rupees(1_18_041),
      purpose: 'Academy fee collections and savings',
    },
  ] satisfies SeedAccount[],

  incomeSources: [
    {
      key: 'sap_salary',
      name: 'SAP Salary',
      kind: 'salary',
      expectedMonthlyPaise: rupees(55_000),
      expectedBasis: 'in_hand',
      window: { fromDay: 1, toDay: 5 },
      receivingAccountKey: 'hdfc',
    },
    {
      key: 'art_academy',
      name: 'Art Academy',
      kind: 'business',
      expectedMonthlyPaise: rupees(1_00_000),
      expectedBasis: 'net_profit',
      window: { fromDay: 10, toDay: 20 },
      receivingAccountKey: 'sbi',
    },
  ] satisfies SeedIncomeSource[],

  investments: [
    {
      key: 'mutual_funds',
      name: 'Mutual funds',
      assetClass: 'mutual_fund',
      investedPaise: null,
      currentValuePaise: rupees(1_06_000),
      monthlySipPaise: rupees(7_000),
      budgetLineKey: 'mf_sip',
      gold: null,
    },
    {
      key: 'gold_22k',
      name: 'Gold (22K)',
      assetClass: 'gold',
      investedPaise: null,
      currentValuePaise: goldValuePaise(GOLD.weightMg, GOLD.pricePerGramPaise),
      monthlySipPaise: null,
      budgetLineKey: null,
      gold: GOLD,
    },
    {
      key: 'stocks',
      name: 'Stocks',
      assetClass: 'stock',
      investedPaise: null,
      currentValuePaise: rupees(27_000),
      monthlySipPaise: null,
      budgetLineKey: null,
      gold: null,
    },
  ] satisfies SeedInvestment[],

  creditCards: [
    {
      key: 'primary_card',
      name: 'Credit card',
      bankName: null,
      creditLimitPaise: null,
      outstandingPaise: rupees(25_000),
      billingDay: null,
      dueDate: null,
      minimumDuePaise: null,
    },
  ] satisfies SeedCreditCard[],

  goals: [
    {
      key: 'emergency_fund',
      name: 'Emergency fund',
      targetPaise: rupees(3_00_000),
      monthlyContributionPaise: rupees(15_000),
      targetDate: null,
      savedPaise: 0,
    },
    {
      key: 'car_down_payment',
      name: 'Car down payment',
      targetPaise: rupees(5_00_000),
      monthlyContributionPaise: rupees(35_000),
      targetDate: { year: 2027, month: 11 },
      savedPaise: 0,
    },
    {
      key: 'house_fund',
      name: 'House purchase fund',
      targetPaise: rupees(25_00_000),
      monthlyContributionPaise: rupees(30_000),
      targetDate: { year: 2031, month: 11 },
      savedPaise: 0,
    },
  ] satisfies SeedGoal[],

  budget: [
    { key: 'personal', label: 'Personal expenses', kind: 'spend', plannedPaise: rupees(30_000), goalKey: null, priority: 0 },
    { key: 'mf_sip', label: 'Mutual fund SIP', kind: 'invest', plannedPaise: rupees(7_000), goalKey: null, priority: 1 },
    { key: 'gold_scheme', label: 'Gold scheme', kind: 'invest', plannedPaise: rupees(15_000), goalKey: null, priority: 2 },
    { key: 'emergency', label: 'Emergency fund', kind: 'save', plannedPaise: rupees(15_000), goalKey: 'emergency_fund', priority: 4 },
    { key: 'car', label: 'Car savings', kind: 'save', plannedPaise: rupees(35_000), goalKey: 'car_down_payment', priority: 5 },
    { key: 'house', label: 'House savings', kind: 'save', plannedPaise: rupees(30_000), goalKey: 'house_fund', priority: 6 },
    { key: 'tax_reserve', label: 'Tax / business reserve', kind: 'reserve', plannedPaise: rupees(20_000), goalKey: null, priority: 3 },
    { key: 'buffer', label: 'Buffer', kind: 'buffer', plannedPaise: rupees(3_000), goalKey: null, priority: 0 },
  ] satisfies SeedBudgetLine[],
} as const;

export type SeedProfile = typeof SEED_PROFILE;
