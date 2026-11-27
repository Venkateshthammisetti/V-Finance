import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  formatINR,

  parseDateKey,
  formatMonth,
  parseRupees,
} from '@vfin/shared';
import { type TransactionInput, transactionInputSchema } from '@vfin/shared/schemas';
import { Info, Trash2 } from 'lucide-react';
import { type ReactElement, type ReactNode, cloneElement, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { ApiError } from '@/lib/api';
import { isOfflineError, useDrafts } from '@/lib/drafts';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/lib/utils';
import { type SheetType, useTransactionSheet } from '@/stores/transactionSheetStore';
import {
  type SetupState,
  type TransactionDto,
  useDeleteTransaction,
  useInvestments,
  useSaveTransaction,
  useSetup,
} from './api';

interface FormValues {
  type: SheetType;
  amount: string;
  date: string;
  accountId: string;
  toAccountId: string;
  creditCardId: string;
  /** income source id, or "" for other income */
  incomeSourceId: string;
  investmentId: string;
  incomeCategory: string;
  expenseCategory: string;
  paymentMethod: string;
  notes: string;
  recurring: boolean;
  dayOfMonth: string;
}

const OTHER_INCOME_CATEGORIES = INCOME_CATEGORIES.filter((c) => c.key !== 'salary' && c.key !== 'academy_fees');

function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

function paiseToRupeeText(paise: number): string {
  return (paise / 100).toFixed(paise % 100 === 0 ? 0 : 2);
}

function defaultsFor(type: SheetType, setup: SetupState, editing: TransactionDto | null, holdings: HoldingOption[]): FormValues {
  const accounts = setup.accounts.filter((a) => !a.isArchived);
  const firstSource = setup.incomeSources[0];
  const base: FormValues = {
    type,
    amount: '',
    date: setup.today,
    accountId: accounts[0]?.id ?? '',
    toAccountId: accounts[1]?.id ?? '',
    creditCardId: setup.creditCards[0]?.id ?? '',
    incomeSourceId: firstSource?.id ?? '',
    investmentId: holdings[0]?.id ?? '',
    incomeCategory: 'other_income',
    expenseCategory: 'food',
    paymentMethod: 'upi',
    notes: '',
    recurring: false,
    dayOfMonth: '1',
  };
  if (type === 'income' && firstSource) base.accountId = firstSource.receivingAccountId;
  if (type === 'transfer' && accounts.length > 1) {
    // Money usually moves from the academy/savings account to the salary account.
    base.accountId = accounts.find((a) => a.accountType === 'savings')?.id ?? accounts[0]!.id;
    base.toAccountId = accounts.find((a) => a.id !== base.accountId)!.id;
  }
  if (!editing) return base;

  return {
    ...base,
    type: editing.type,
    amount: paiseToRupeeText(editing.amountPaise),
    date: editing.date,
    accountId: editing.accountId ?? base.accountId,
    toAccountId: editing.toAccountId ?? base.toAccountId,
    investmentId: editing.investmentId ?? base.investmentId,
    creditCardId: editing.creditCardId ?? base.creditCardId,
    incomeSourceId: editing.type === 'income' ? (editing.incomeSourceId ?? '') : base.incomeSourceId,
    incomeCategory: editing.type === 'income' && !editing.incomeSourceId ? editing.category : 'other_income',
    expenseCategory: editing.type === 'expense' ? editing.category : base.expenseCategory,
    paymentMethod: editing.paymentMethod ?? base.paymentMethod,
    notes: editing.notes,
    recurring: Boolean(editing.recurrence),
    dayOfMonth: String(editing.recurrence?.dayOfMonth ?? 1),
  };
}

function toInput(values: FormValues, setup: SetupState): TransactionInput | { amountError: string } {
  let amountPaise: number;
  try {
    amountPaise = parseRupees(values.amount);
  } catch {
    return { amountError: 'Enter an amount in rupees, like 1250 or 1250.50' };
  }
  const notes = values.notes.trim();
  if (values.type === 'income') {
    const source = setup.incomeSources.find((s) => s.id === values.incomeSourceId) ?? null;
    return {
      type: 'income',
      amountPaise,
      date: values.date,
      accountId: values.accountId,
      incomeSourceId: source?.id ?? null,
      category: source ? (source.kind === 'salary' ? 'salary' : 'academy_fees') : values.incomeCategory,
      notes,
    } as TransactionInput;
  }
  if (values.type === 'transfer') {
    return { type: 'transfer', amountPaise, date: values.date, accountId: values.accountId, toAccountId: values.toAccountId, notes };
  }
  if (values.type === 'card_payment') {
    return { type: 'card_payment', amountPaise, date: values.date, accountId: values.accountId, creditCardId: values.creditCardId, notes };
  }
  if (values.type === 'investment') {
    return { type: 'investment', amountPaise, date: values.date, accountId: values.accountId, investmentId: values.investmentId, notes };
  }
  const byCard = values.paymentMethod === 'credit_card';
  return {
    type: 'expense',
    amountPaise,
    date: values.date,
    category: values.expenseCategory,
    paymentMethod: values.paymentMethod,
    accountId: byCard ? null : values.accountId,
    creditCardId: byCard ? values.creditCardId : null,
    recurrence: values.recurring ? { frequency: 'monthly', dayOfMonth: Number(values.dayOfMonth) } : null,
    notes,
  } as TransactionInput;
}

/** Maps schema/API error paths back to form fields. */
function fieldFor(path: string, type: SheetType): keyof FormValues {
  if (path.startsWith('amountPaise')) return 'amount';
  if (path === 'category') return type === 'income' ? 'incomeCategory' : 'expenseCategory';
  if (path.startsWith('recurrence')) return 'dayOfMonth';
  return (['date', 'accountId', 'toAccountId', 'creditCardId', 'incomeSourceId', 'investmentId', 'paymentMethod', 'notes'] as const).find(
    (f) => f === path,
  ) ?? 'amount';
}

const controlClass =
  'h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink focus:border-accent focus:outline-none aria-[invalid=true]:border-expense';

/**
 * Label + control + hint/error. The label names the control (htmlFor) and the hint or
 * error is announced as its description, so neither pollutes the accessible name.
 */
function Field({
  label,
  error,
  hint,
  prefix,
  children,
}: {
  label: string;
  error?: string;
  hint?: ReactNode;
  prefix?: string;
  children: ReactElement<{ id?: string; 'aria-describedby'?: string }>;
}) {
  const id = useId();
  const descriptionId = error || hint ? `${id}-description` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink-2">
        {label}
      </label>
      <div className="relative">
        {prefix ? (
          <span aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xl text-ink-3">
            {prefix}
          </span>
        ) : null}
        {cloneElement(children, { id, 'aria-describedby': descriptionId })}
      </div>
      {error ? (
        <span id={descriptionId} className="text-sm text-expense">{error}</span>
      ) : hint ? (
        <span id={descriptionId} className="text-[0.8125rem] text-ink-3">{hint}</span>
      ) : null}
    </div>
  );
}

export interface HoldingOption {
  id: string;
  name: string;
}

const SAVED_LABEL: Record<SheetType, string> = {
  expense: 'Expense saved',
  income: 'Income saved',
  transfer: 'Transfer saved',
  card_payment: 'Card payment recorded',
  investment: 'Investment recorded',
};

const TYPE_TABS: { key: SheetType; label: string }[] = [
  { key: 'expense', label: 'Expense' },
  { key: 'income', label: 'Income' },
  { key: 'transfer', label: 'Transfer' },
];

function TransactionForm({
  setup,
  holdings,
  editing,
  initialType,
  onDone,
}: {
  setup: SetupState;
  holdings: HoldingOption[];
  editing: TransactionDto | null;
  initialType: SheetType;
  onDone: (message: string) => void;
}) {
  const save = useSaveTransaction();
  const uid = useAuthStore((st) => st.user?.uid ?? null);
  const addDraft = useDrafts((st) => st.add);
  const remove = useDeleteTransaction();
  const idempotencyKey = useRef(newIdempotencyKey());
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { register, handleSubmit, watch, setValue, setError, formState: { errors, isSubmitting } } = useForm<FormValues>({
    defaultValues: defaultsFor(initialType, setup, editing, holdings),
  });

  const type = watch('type');
  const isMovement = type === 'card_payment' || type === 'investment';
  const paymentMethod = watch('paymentMethod');
  const incomeSourceId = watch('incomeSourceId');
  const accountId = watch('accountId');
  const date = watch('date');
  const recurring = watch('recurring');
  const accounts = setup.accounts.filter((a) => !a.isArchived || a.id === editing?.accountId);

  // Income from a known source goes to that source's account by default.
  useEffect(() => {
    if (type !== 'income' || editing) return;
    const source = setup.incomeSources.find((s) => s.id === incomeSourceId);
    if (source) setValue('accountId', source.receivingAccountId);
  }, [type, incomeSourceId, setup.incomeSources, setValue, editing]);

  const preOpeningNote = useMemo(() => {
    const account = setup.accounts.find((a) => a.id === accountId);
    const chargedToCard = type === 'expense' && paymentMethod === 'credit_card';
    if (!account || chargedToCard || !date || date >= account.openingDate) return null;
    try {
      const d = parseDateKey(account.openingDate);
      return `Before your opening balance date (${d.day} ${formatMonth(d)} ${d.year}). It counts in monthly reports but won't change the balance, which already includes it.`;
    } catch {
      return null;
    }
  }, [accountId, date, paymentMethod, setup.accounts, type]);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const built = toInput(values, setup);
    if ('amountError' in built) {
      setError('amount', { message: built.amountError });
      return;
    }
    const parsed = transactionInputSchema.safeParse(built);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        setError(fieldFor(issue.path.join('.'), values.type), { message: issue.message });
      }
      return;
    }
    try {
      await save.mutateAsync({ id: editing?.id, input: parsed.data, idempotencyKey: idempotencyKey.current });
      idempotencyKey.current = newIdempotencyKey();
      onDone(editing ? 'Transaction updated' : SAVED_LABEL[values.type]);
    } catch (error) {
      if (!editing && uid && isOfflineError(error)) {
        // Keep it on this device with the same idempotency key; it syncs once, when back online.
        await addDraft({ id: idempotencyKey.current, uid, input: parsed.data });
        idempotencyKey.current = newIdempotencyKey();
        onDone('Saved as a draft. It will sync when you are back online');
        return;
      }
      if (error instanceof ApiError && error.fields.length) {
        for (const f of error.fields) setError(fieldFor(f.path, values.type), { message: f.message });
      } else {
        // The same idempotency key is reused on retry, so a request that did reach the server is not duplicated.
        setFormError(error instanceof Error ? error.message : 'Saving failed. Try again');
      }
    }
  });

  const onDelete = async () => {
    if (!editing) return;
    try {
      await remove.mutateAsync(editing.id);
      onDone('Transaction deleted');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Deleting failed. Try again');
    }
  };

  return (
    <form className="flex max-h-[calc(100dvh-9rem)] flex-col gap-4 overflow-y-auto pb-1" onSubmit={(e) => void onSubmit(e)} noValidate>
      {isMovement ? null : (
      <div role="radiogroup" aria-label="Type" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
        {TYPE_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="radio"
            aria-checked={type === tab.key}
            onClick={() => setValue('type', tab.key)}
            className={cn(
              'h-10 rounded-lg text-sm font-medium transition-colors',
              type === tab.key ? 'bg-surface text-ink shadow-panel' : 'text-ink-3 hover:text-ink',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      )}

      <Field label="Amount" prefix="₹" error={errors.amount?.message}>
        <input
          {...register('amount')}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          autoFocus={!editing}
          aria-invalid={Boolean(errors.amount)}
          className={cn(controlClass, 'num h-14 pl-9 text-2xl font-semibold')}
        />
      </Field>

      <Field label="Date" error={errors.date?.message} hint={preOpeningNote ? <span className="flex gap-1.5 text-warn"><Info className="mt-0.5 size-3.5 shrink-0" />{preOpeningNote}</span> : undefined}>
        <input type="date" {...register('date')} aria-invalid={Boolean(errors.date)} className={controlClass} />
      </Field>

      {type === 'income' ? (
        <>
          <Field label="Source" error={errors.incomeSourceId?.message}>
            <select {...register('incomeSourceId')} className={controlClass}>
              {setup.incomeSources.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
              <option value="">Other income</option>
            </select>
          </Field>
          {!incomeSourceId ? (
            <Field label="Kind of income" error={errors.incomeCategory?.message}>
              <select {...register('incomeCategory')} className={controlClass}>
                {OTHER_INCOME_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </Field>
          ) : null}
          <Field label="Received into" error={errors.accountId?.message}>
            <select {...register('accountId')} className={controlClass}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </>
      ) : null}

      {type === 'expense' ? (
        <>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-ink-2">Category</legend>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
              {EXPENSE_CATEGORIES.map((c) => (
                <label
                  key={c.key}
                  className="flex h-10 cursor-pointer items-center justify-center rounded-xl border border-line px-2 text-center text-[0.8125rem] leading-tight text-ink-2 has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:font-medium has-[:checked]:text-ink"
                >
                  <input type="radio" value={c.key} {...register('expenseCategory')} className="sr-only" />
                  {c.label}
                </label>
              ))}
            </div>
            {errors.expenseCategory ? <p className="mt-1 text-sm text-expense">{errors.expenseCategory.message}</p> : null}
          </fieldset>
          <Field label="Paid with" error={errors.paymentMethod?.message}>
            <select {...register('paymentMethod')} className={controlClass}>
              {PAYMENT_METHODS.map((m) => <option key={m.key} value={m.key} disabled={m.key === 'credit_card' && !setup.creditCards.length}>{m.label}</option>)}
            </select>
          </Field>
          {paymentMethod === 'credit_card' ? (
            <Field label="Card" error={errors.creditCardId?.message} hint="Adds to the card bill. Your bank balance changes when you pay the bill.">
              <select {...register('creditCardId')} className={controlClass}>
                {setup.creditCards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          ) : (
            <Field label="Paid from" error={errors.accountId?.message}>
              <select {...register('accountId')} className={controlClass}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          )}
          <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-ink-2">Repeats every month</span>
              <input type="checkbox" {...register('recurring')} className="size-5 accent-[var(--accent)]" />
            </label>
            {recurring ? (
              <Field label="Day of the month" error={errors.dayOfMonth?.message} hint="You'll see it in Upcoming. It is not recorded automatically.">
                <select {...register('dayOfMonth')} className={controlClass}>
                  {Array.from({ length: 28 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
                </select>
              </Field>
            ) : null}
          </div>
        </>
      ) : null}

      {type === 'card_payment' ? (
        <>
          <Field label="Card" error={errors.creditCardId?.message}>
            <select {...register('creditCardId')} className={controlClass}>
              {setup.creditCards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Paid from" error={errors.accountId?.message} hint="Paying the bill isn't spending again. The purchases were counted when you made them.">
            <select {...register('accountId')} className={controlClass}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </>
      ) : null}

      {type === 'investment' ? (
        <>
          <Field label="Investment" error={errors.investmentId?.message}>
            <select {...register('investmentId')} className={controlClass}>
              {holdings.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </Field>
          <Field label="Paid from" error={errors.accountId?.message} hint="Money moves from the bank into the investment. It isn't counted as spending.">
            <select {...register('accountId')} className={controlClass}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </>
      ) : null}

      {type === 'transfer' ? (
        <>
          <Field label="From" error={errors.accountId?.message}>
            <select {...register('accountId')} className={controlClass}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label="To" error={errors.toAccountId?.message} hint="Moving money between your own accounts isn't income or spending.">
            <select {...register('toAccountId')} className={controlClass}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </>
      ) : null}

      <Field label="Notes" error={errors.notes?.message}>
        <textarea {...register('notes')} rows={2} maxLength={500} placeholder="Optional" className={cn(controlClass, 'h-auto py-3')} />
      </Field>

      {formError ? <p role="alert" className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm text-expense">{formError}</p> : null}

      {confirmDelete ? (
        <div className="flex flex-col gap-3 rounded-xl border border-expense/40 p-3">
          <p className="text-sm text-ink-2">
            Delete this {editing ? formatINR(editing.amountPaise) : ''} transaction? It will no longer count in balances or reports. A record is kept in your history.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmDelete(false)}>Keep it</Button>
            <Button type="button" className="bg-expense text-white hover:bg-expense/90" onClick={() => void onDelete()} disabled={remove.isPending}>
              {remove.isPending ? 'Deleting…' : 'Delete'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          {editing ? (
            <Button type="button" variant="outline" size="lg" onClick={() => setConfirmDelete(true)} aria-label="Delete transaction">
              <Trash2 />
            </Button>
          ) : null}
          <Button type="submit" size="lg" className="flex-1" disabled={isSubmitting || save.isPending}>
            {isSubmitting || save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Save'}
          </Button>
        </div>
      )}
    </form>
  );
}

export function TransactionSheet({ onSaved }: { onSaved: (message: string) => void }) {
  const { open, type, editing, close } = useTransactionSheet();
  const { data: setup } = useSetup();
  const investments = useInvestments();
  const holdings = (investments.data?.holdings ?? []).map((h) => ({ id: h.id, name: h.name }));
  const current = editing?.type ?? type;
  const title = editing
    ? 'Edit transaction'
    : current === 'card_payment'
      ? 'Record a card payment'
      : current === 'investment'
        ? 'Add to an investment'
        : 'Add a transaction';
  const needsHoldings = current === 'investment' && !investments.data;

  return (
    <Sheet open={open} onOpenChange={(next) => !next && close()}>
      <SheetContent title={title}>
        {setup?.seeded && !needsHoldings ? (
          <TransactionForm
            key={editing?.id ?? `new-${type}-${String(open)}`}
            setup={setup}
            holdings={holdings}
            editing={editing}
            initialType={type}
            onDone={(message) => {
              close();
              onSaved(message);
            }}
          />
        ) : (
          <p className="text-sm text-ink-3">Import your opening figures on Home before recording transactions.</p>
        )}
      </SheetContent>
    </Sheet>
  );
}

