import { formatINR, formatMonth, parseDateKey, parseRupees } from '@vfin/shared';
import { accountInputSchema } from '@vfin/shared/schemas';
import { ChevronRight, CreditCard, Info, Landmark, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Panel } from '@/components/ui/panel';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { type AccountDto, useAccounts, useCreateAccount, useSetup, useTransactions } from '@/features/finance/api';
import { FinanceGate, TransactionList } from '@/features/finance/components';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

const TYPE_LABEL = { salary: 'Salary account', savings: 'Savings account', current: 'Current account' } as const;

function longDate(key: string): string {
  const d = parseDateKey(key);
  return `${d.day} ${formatMonth(d)} ${d.year}`;
}

function AccountCard({ account }: { account: AccountDto }) {
  return (
    <Link
      to={`/accounts/${account.id}`}
      className="flex items-center gap-4 rounded-panel border border-line bg-surface p-5 shadow-panel hover:bg-surface-2/50"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2">
        <Landmark className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-ink">{account.name}</span>
        <span className="block text-[0.8125rem] text-ink-3">
          {TYPE_LABEL[account.accountType]}
          {account.purpose ? `. ${account.purpose}` : ''}
        </span>
      </span>
      <span className="num text-right text-lg font-semibold text-ink">{formatINR(account.balancePaise)}</span>
      <ChevronRight className="size-5 shrink-0 text-ink-3" />
    </Link>
  );
}

const control =
  'h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink focus:border-accent focus:outline-none';

interface NewAccountValues {
  name: string;
  bankName: string;
  accountType: 'salary' | 'savings' | 'current';
  openingBalance: string;
  openingDate: string;
  purpose: string;
}

function AddAccountSheet({ open, onOpenChange, today }: { open: boolean; onOpenChange: (open: boolean) => void; today: string }) {
  const create = useCreateAccount();
  const toast = useToast((s) => s.show);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, reset, formState: { errors } } = useForm<NewAccountValues>({
    defaultValues: { name: '', bankName: '', accountType: 'savings', openingBalance: '0', openingDate: today, purpose: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    let openingBalancePaise: number;
    try {
      openingBalancePaise = parseRupees(values.openingBalance);
    } catch {
      setError('openingBalance', { message: 'Enter the balance in rupees' });
      return;
    }
    const parsed = accountInputSchema.safeParse({ ...values, openingBalancePaise });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] === 'openingBalancePaise' ? 'openingBalance' : (issue.path[0] as keyof NewAccountValues);
        setError(field, { message: issue.message });
      }
      return;
    }
    try {
      await create.mutateAsync(parsed.data);
      reset();
      onOpenChange(false);
      toast('Account added');
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : 'Adding the account failed. Try again');
    }
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Add an account" description="Its balance starts from the opening balance on the date you choose.">
        <form className="flex flex-col gap-4" onSubmit={(e) => void onSubmit(e)} noValidate>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-2">Account name</span>
            <input {...register('name')} placeholder="ICICI Savings" className={control} />
            {errors.name ? <span className="text-sm text-expense">{errors.name.message}</span> : null}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-2">Bank</span>
            <input {...register('bankName')} placeholder="ICICI Bank" className={control} />
            {errors.bankName ? <span className="text-sm text-expense">{errors.bankName.message}</span> : null}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-2">Type</span>
            <select {...register('accountType')} className={control}>
              <option value="savings">Savings</option>
              <option value="salary">Salary</option>
              <option value="current">Current</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-ink-2">Opening balance</span>
              <input {...register('openingBalance')} inputMode="decimal" className={cn(control, 'num')} />
              {errors.openingBalance ? <span className="text-sm text-expense">{errors.openingBalance.message}</span> : null}
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-ink-2">As of</span>
              <input type="date" {...register('openingDate')} className={control} />
              {errors.openingDate ? <span className="text-sm text-expense">{errors.openingDate.message}</span> : null}
            </label>
          </div>
          {formError ? <p role="alert" className="text-sm text-expense">{formError}</p> : null}
          <Button type="submit" size="lg" disabled={create.isPending}>{create.isPending ? 'Adding…' : 'Add account'}</Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function AccountsContent() {
  const { data, isPending, isError, error } = useAccounts();
  const { data: setup } = useSetup();
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">Accounts</h1>
        <Button variant="outline" onClick={() => setAdding(true)}>
          <Plus />
          Add account
        </Button>
      </header>
      {isPending ? <div className="h-40 animate-pulse rounded-panel border border-line bg-surface" /> : null}
      {isError ? <p className="text-sm text-expense">{error.message}</p> : null}
      {data ? (
        <>
          <section aria-label="Bank accounts" className="flex flex-col gap-3">
            {data.accounts.filter((a) => !a.isArchived).map((a) => <AccountCard key={a.id} account={a} />)}
          </section>
          {data.creditCards.length ? (
            <section aria-labelledby="cards-heading" className="flex flex-col gap-3">
              <h2 id="cards-heading" className="px-1 text-sm font-medium text-ink-3">Credit cards</h2>
              {data.creditCards.map((c) => (
                <div key={c.id} className="flex items-center gap-4 rounded-panel border border-line bg-surface p-5 shadow-panel">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2">
                    <CreditCard className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink">{c.name}</span>
                    <span className="block text-[0.8125rem] text-ink-3">{c.dueDate ? `Due ${longDate(c.dueDate)}` : 'Due date not set. Card details arrive in Phase 4'}</span>
                  </span>
                  <span className="text-right">
                    <span className="num block text-lg font-semibold text-expense">{formatINR(c.outstandingPaise)}</span>
                    <span className="block text-xs text-ink-3">outstanding</span>
                  </span>
                </div>
              ))}
            </section>
          ) : null}
        </>
      ) : null}
      {setup ? <AddAccountSheet open={adding} onOpenChange={setAdding} today={setup.today} /> : null}
    </div>
  );
}

export function AccountsPage() {
  return (
    <FinanceGate title="Accounts">
      <AccountsContent />
    </FinanceGate>
  );
}

function AccountDetailContent({ id }: { id: string }) {
  const { data } = useAccounts();
  const transactions = useTransactions({ accountId: id });
  const account = data?.accounts.find((a) => a.id === id);

  if (data && !account) {
    return (
      <EmptyState icon={Landmark} title="Account not found" action={<Button asChild variant="outline"><Link to="/accounts">Back to accounts</Link></Button>}>
        It may have been removed.
      </EmptyState>
    );
  }
  if (!account) return <div className="h-40 animate-pulse rounded-panel border border-line bg-surface" />;

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <Link to="/accounts" className="text-sm text-ink-3 hover:text-ink">Accounts</Link>
      <header>
        <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">{account.name}</h1>
        <p className="text-[0.9375rem] text-ink-3">{account.bankName}. {TYPE_LABEL[account.accountType]}</p>
      </header>
      <Panel>
        <p className="text-sm text-ink-3">Current balance</p>
        <p className="num mt-1 text-[2rem] font-semibold tracking-[-0.03em] text-ink">{formatINR(account.balancePaise)}</p>
        <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-4 text-sm">
          <div>
            <dt className="text-ink-3">Opening, {longDate(account.openingDate)}</dt>
            <dd className="num mt-0.5 font-medium text-ink">{formatINR(account.openingBalancePaise)}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Money in since</dt>
            <dd className="num mt-0.5 font-medium text-income">+{formatINR(account.inflowPaise)}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Money out since</dt>
            <dd className="num mt-0.5 font-medium text-expense">−{formatINR(account.outflowPaise)}</dd>
          </div>
        </dl>
        {account.preOpeningCount > 0 ? (
          <p className="mt-4 flex gap-2 text-[0.8125rem] text-ink-3">
            <Info className="mt-0.5 size-4 shrink-0" />
            {account.preOpeningCount} transaction{account.preOpeningCount === 1 ? ' is' : 's are'} dated before the opening balance. They count in monthly reports but not in this balance, which already includes them.
          </p>
        ) : null}
      </Panel>
      <h2 className="px-1 text-sm font-medium text-ink-3">History</h2>
      {transactions.data ? (
        <TransactionList transactions={transactions.data} emptyText="No transactions in this account yet." />
      ) : (
        <div className="h-40 animate-pulse rounded-panel border border-line bg-surface" />
      )}
    </div>
  );
}

export function AccountDetailPage() {
  const { id = '' } = useParams();
  return (
    <FinanceGate title="Account">
      <AccountDetailContent id={id} />
    </FinanceGate>
  );
}
