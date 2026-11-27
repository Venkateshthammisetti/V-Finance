import {
  type AcademyMonth,
  type AllocationBudgetLine,
  type AllocationResult,
  type CalendarDate,
  type AssetClassTotal,
  type CardBill,
  type FinancialYear,
  type GoalProgress,
  type IncomeSourceSummary,
  type InvestmentPosition,
  type TaxReserve,
  type MonthFlows,
  type MonthReport,
  type ReportTotals,
} from '@vfin/shared';
import {
  type AccountInput,
  type BudgetUpdate,
  type ContributionInput,
  type CreditCardInput,
  type GoalInputBody,
  type InvestmentInput,
  type TaxSettingsInput,
  type ValuationInput,
  type TransactionInput,
} from '@vfin/shared/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';

export interface AccountDto {
  id: string;
  name: string;
  bankName: string;
  accountType: 'salary' | 'savings' | 'current';
  purpose: string;
  openingBalancePaise: number;
  openingDate: string;
  balancePaise: number;
  inflowPaise: number;
  outflowPaise: number;
  preOpeningCount: number;
  isArchived: boolean;
}

export interface CreditCardDto {
  id: string;
  name: string;
  bankName: string | null;
  creditLimitPaise: number | null;
  openingOutstandingPaise: number;
  openingDate: string;
  outstandingPaise: number;
  dueDate: string | null;
}

export interface IncomeSourceDto {
  id: string;
  name: string;
  kind: 'salary' | 'business';
  expectedMonthlyPaise: number;
  expectedBasis: 'in_hand' | 'net_profit';
  window: { fromDay: number; toDay: number };
  receivingAccountId: string;
}

export interface TransactionDto {
  id: string;
  type: 'income' | 'expense' | 'transfer' | 'card_payment' | 'investment';
  amountPaise: number;
  date: string;
  accountId: string | null;
  toAccountId: string | null;
  creditCardId: string | null;
  incomeSourceId: string | null;
  investmentId: string | null;
  category: string;
  paymentMethod: string | null;
  recurrence: { frequency: 'monthly'; dayOfMonth: number } | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SetupState {
  seeded: boolean;
  accounts: AccountDto[];
  creditCards: CreditCardDto[];
  incomeSources: IncomeSourceDto[];
  today: string;
  preview: null | {
    accounts: { name: string; openingBalancePaise: number }[];
    incomeSources: { name: string; expectedMonthlyPaise: number }[];
    investments: { name: string; currentValuePaise: number }[];
    creditCards: { name: string; outstandingPaise: number }[];
    goals: { name: string; targetPaise: number }[];
    budgetTotalPaise: number;
  };
}

export interface IncomeMonth {
  monthKey: string;
  asOf: CalendarDate;
  flows: MonthFlows;
  income: IncomeSourceSummary[];
  academy: (AcademyMonth & { expectedProfitPaise: number }) | null;
}

/** True when the app is talking to the real API (signed in, not demo mode). */
export function useIsLive(): boolean {
  return useAuthStore((s) => s.status === 'signed-in');
}

export const keys = {
  setup: ['setup'] as const,
  accounts: ['accounts'] as const,
  transactions: (filter: object) => ['transactions', filter] as const,
  income: (month: string) => ['income', month] as const,
  dashboard: ['dashboard'] as const,
};

export function useSetup() {
  const live = useIsLive();
  return useQuery({ queryKey: keys.setup, enabled: live, queryFn: () => apiFetch<SetupState>('/setup') });
}

export function useAccounts() {
  const live = useIsLive();
  return useQuery({
    queryKey: keys.accounts,
    enabled: live,
    queryFn: () => apiFetch<{ accounts: AccountDto[]; creditCards: CreditCardDto[] }>('/accounts'),
  });
}

export interface TransactionFilter {
  month?: string;
  type?: TransactionDto['type'];
  accountId?: string;
}

export function useTransactions(filter: TransactionFilter) {
  const live = useIsLive();
  const params = new URLSearchParams(
    Object.entries(filter).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  return useQuery({
    queryKey: keys.transactions(filter),
    enabled: live,
    queryFn: async () => (await apiFetch<{ transactions: TransactionDto[] }>(`/transactions?${params}`)).transactions,
  });
}

export function useIncome(month: string) {
  const live = useIsLive();
  return useQuery({
    queryKey: keys.income(month),
    enabled: live,
    queryFn: () => apiFetch<IncomeMonth>(`/income?month=${month}`),
  });
}

/** Everything a money change can affect. */
function useInvalidateFinance() {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [keys.setup, keys.accounts, ['transactions'], ['income'], keys.dashboard, ['cards'], ['investments'], ['tax'], ['allocation']].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
}

export function useImportOpeningFigures() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: () => apiFetch<SetupState>('/setup/import', { method: 'POST', body: '{}' }),
    onSuccess: invalidate,
  });
}

export function useSaveTransaction() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ id, input, idempotencyKey }: { id?: string; input: TransactionInput; idempotencyKey: string }) =>
      id
        ? apiFetch<{ transaction: TransactionDto }>(`/transactions/${id}`, { method: 'PUT', body: JSON.stringify(input) })
        : apiFetch<{ transaction: TransactionDto }>('/transactions', {
            method: 'POST',
            body: JSON.stringify(input),
            headers: { 'Idempotency-Key': idempotencyKey },
          }),
    onSuccess: invalidate,
  });
}

export function useDeleteTransaction() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/transactions/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useCreateAccount() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (input: AccountInput) => apiFetch<{ id: string }>('/accounts', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: invalidate,
  });
}

/** Lookups for rendering transaction rows. */
export function useNameLookup() {
  const { data } = useSetup();
  const accounts = new Map((data?.accounts ?? []).map((a) => [a.id, a]));
  const cards = new Map((data?.creditCards ?? []).map((c) => [c.id, c]));
  const sources = new Map((data?.incomeSources ?? []).map((s) => [s.id, s]));
  return { accounts, cards, sources };
}

/* ---------------------------------------------------------------- Phase 3 */


export interface ContributionDto {
  id: string;
  goalId: string;
  kind: 'contribution' | 'withdrawal';
  amountPaise: number;
  date: string;
  source: 'manual' | 'allocation';
  notes: string;
}

export interface GoalDto extends GoalProgress {
  targetMonth: string | null;
  contributions: ContributionDto[];
}

export interface AllocationView extends AllocationResult {
  monthKey: string;
  asOf: CalendarDate;
  confirmed: { id: string; lineKey: string; label: string; amountPaise: number; date: string }[];
}

export function useBudget() {
  const live = useIsLive();
  return useQuery({
    queryKey: ['budget'],
    enabled: live,
    queryFn: async () => (await apiFetch<{ lines: AllocationBudgetLine[] }>('/budget')).lines,
  });
}

export function useGoals() {
  const live = useIsLive();
  return useQuery({
    queryKey: ['goals'],
    enabled: live,
    queryFn: async () => (await apiFetch<{ goals: GoalDto[] }>('/goals')).goals,
  });
}

export function useAllocation(month: string) {
  const live = useIsLive();
  return useQuery({
    queryKey: ['allocation', month],
    enabled: live,
    queryFn: () => apiFetch<AllocationView>(`/allocation?month=${month}`),
  });
}

/** Planning changes affect goals, allocation and the dashboard. */
function useInvalidatePlanning() {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [['budget'], ['goals'], ['allocation'], keys.dashboard].map((queryKey) => client.invalidateQueries({ queryKey })),
    );
}

export function useUpdateBudget() {
  const invalidate = useInvalidatePlanning();
  return useMutation({
    mutationFn: (update: BudgetUpdate) => apiFetch<{ lines: AllocationBudgetLine[] }>('/budget', { method: 'PUT', body: JSON.stringify(update) }),
    onSuccess: invalidate,
  });
}

export function useSaveGoal() {
  const invalidate = useInvalidatePlanning();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: GoalInputBody }): Promise<unknown> =>
      id
        ? apiFetch<void>(`/goals/${id}`, { method: 'PUT', body: JSON.stringify(input) })
        : apiFetch<{ id: string }>('/goals', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: invalidate,
  });
}

export function useAddContribution() {
  const invalidate = useInvalidatePlanning();
  return useMutation({
    mutationFn: ({ goalId, input, idempotencyKey }: { goalId: string; input: ContributionInput; idempotencyKey: string }) =>
      apiFetch<{ id: string }>(`/goals/${goalId}/contributions`, {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteContribution() {
  const invalidate = useInvalidatePlanning();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/contributions/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useConfirmAllocation() {
  const invalidate = useInvalidatePlanning();
  return useMutation({
    mutationFn: ({ month, lines, idempotencyKey }: { month: string; lines: { key: string; amountPaise: number }[]; idempotencyKey: string }) =>
      apiFetch<{ replayed: boolean; count: number }>('/allocation/confirm', {
        method: 'POST',
        body: JSON.stringify({ month, lines }),
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    onSuccess: invalidate,
  });
}

export function useUndoAllocation() {
  const invalidate = useInvalidatePlanning();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/allocation/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

/* ---------------------------------------------------------------- Phase 4 */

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

export interface HoldingDto extends InvestmentPosition {
  id: string;
  name: string;
  assetClass: 'mutual_fund' | 'stock' | 'gold' | 'fixed_deposit' | 'other_investment';
  openingInvestedPaise: number | null;
  monthlySipPaise: number | null;
  sipDay: number | null;
  budgetLineKey: string | null;
  gold: { weightMg: number; purity: '24K' | '22K' | '18K'; pricePerGramPaise: number } | null;
  valuations: { valuePaise: number; date: string; source: 'opening' | 'manual' }[];
  purchases: { id: string; amountPaise: number; date: string; accountId: string | null }[];
}

export interface InvestmentSummary {
  holdings: HoldingDto[];
  totalValuePaise: number;
  allocation: AssetClassTotal[];
  knownInvestedPaise: number;
  knownProfitPaise: number;
  holdingsWithUnknownCost: number;
}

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

function usePortfolioInvalidate() {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [['cards'], ['investments'], ['tax'], ['allocation'], keys.dashboard, keys.setup, keys.accounts].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
}

export function useCards() {
  const live = useIsLive();
  return useQuery({ queryKey: ['cards'], enabled: live, queryFn: async () => (await apiFetch<{ cards: CardDto[] }>('/cards')).cards });
}

export function useSaveCard() {
  const invalidate = usePortfolioInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CreditCardInput }) =>
      apiFetch<void>(`/cards/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: invalidate,
  });
}

export function useInvestments() {
  const live = useIsLive();
  return useQuery({ queryKey: ['investments'], enabled: live, queryFn: () => apiFetch<InvestmentSummary>('/investments') });
}

export function useCreateInvestment() {
  const invalidate = usePortfolioInvalidate();
  return useMutation({
    mutationFn: (input: InvestmentInput) => apiFetch<{ id: string }>('/investments', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: invalidate,
  });
}

export function useUpdateInvestment() {
  const invalidate = usePortfolioInvalidate();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      apiFetch<void>(`/investments/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
    onSuccess: invalidate,
  });
}

export function useRevalue() {
  const invalidate = usePortfolioInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ValuationInput }) =>
      apiFetch<void>(`/investments/${id}/valuations`, { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: invalidate,
  });
}

export function useTax() {
  const live = useIsLive();
  return useQuery({ queryKey: ['tax'], enabled: live, queryFn: () => apiFetch<TaxSummary>('/tax') });
}

export function useSaveTaxSettings() {
  const invalidate = usePortfolioInvalidate();
  return useMutation({
    mutationFn: (input: TaxSettingsInput) => apiFetch<void>('/tax/settings', { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: invalidate,
  });
}

/* ---------------------------------------------------------------- Phase 5 */

export interface ReportDto {
  from: string;
  to: string;
  generatedAt: string;
  months: MonthReport[];
  totals: ReportTotals;
  goals: GoalDto[];
  investments: InvestmentSummary;
  incomeSources: { id: string; name: string }[];
}

export function useReport(from: string, to: string) {
  const live = useIsLive();
  return useQuery({
    queryKey: ['reports', from, to],
    enabled: live,
    queryFn: () => apiFetch<ReportDto>(`/reports?from=${from}&to=${to}`),
  });
}

export type ReminderStatus = 'overdue' | 'today' | 'soon' | 'later' | 'undated';

export interface ReminderDto {
  key: string;
  source: 'system' | 'custom';
  id: string | null;
  title: string;
  detail: string;
  date: string | null;
  amountPaise: number | null;
  direction: 'in' | 'out' | null;
  status: ReminderStatus;
}

export function useReminders() {
  const live = useIsLive();
  return useQuery({
    queryKey: ['reminders'],
    enabled: live,
    queryFn: async () => (await apiFetch<{ reminders: ReminderDto[] }>('/reminders')).reminders,
    refetchInterval: 15 * 60_000,
  });
}

export function useReminderActions() {
  const client = useQueryClient();
  const invalidate = () => client.invalidateQueries({ queryKey: ['reminders'] });
  return {
    dismiss: useMutation({ mutationFn: (key: string) => apiFetch<void>('/reminders/dismiss', { method: 'POST', body: JSON.stringify({ key }) }), onSuccess: invalidate }),
    remove: useMutation({ mutationFn: (id: string) => apiFetch<void>(`/reminders/${id}`, { method: 'DELETE' }), onSuccess: invalidate }),
    create: useMutation({
      mutationFn: (input: { title: string; date: string; amountPaise: number | null; repeatMonthly: boolean; notes: string }) =>
        apiFetch<{ id: string }>('/reminders', { method: 'POST', body: JSON.stringify(input) }),
      onSuccess: invalidate,
    }),
  };
}
