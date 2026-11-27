import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTransactionSheet } from '@/stores/transactionSheetStore';
import { type SetupState } from './api';

const HDFC = 'a'.repeat(24);
const SBI = 'b'.repeat(24);
const CARD = 'c'.repeat(24);
const SALARY = 'd'.repeat(24);
const ACADEMY = 'e'.repeat(24);

const setup: SetupState = {
  seeded: true,
  today: '2026-11-27',
  preview: null,
  accounts: [
    { id: HDFC, name: 'HDFC Salary Account', bankName: 'HDFC Bank', accountType: 'salary', purpose: '', openingBalancePaise: 4_285_100, openingDate: '2026-11-27', balancePaise: 4_285_100, inflowPaise: 0, outflowPaise: 0, preOpeningCount: 0, isArchived: false },
    { id: SBI, name: 'SBI Savings Account', bankName: 'State Bank of India', accountType: 'savings', purpose: '', openingBalancePaise: 11_804_100, openingDate: '2026-11-27', balancePaise: 11_804_100, inflowPaise: 0, outflowPaise: 0, preOpeningCount: 0, isArchived: false },
  ],
  creditCards: [{ id: CARD, name: 'Credit card', bankName: null, creditLimitPaise: null, openingOutstandingPaise: 2_500_000, openingDate: '2026-11-27', outstandingPaise: 2_500_000, dueDate: null }],
  incomeSources: [
    { id: SALARY, name: 'SAP Salary', kind: 'salary', expectedMonthlyPaise: 5_500_000, expectedBasis: 'in_hand', window: { fromDay: 1, toDay: 5 }, receivingAccountId: HDFC },
    { id: ACADEMY, name: 'Art Academy', kind: 'business', expectedMonthlyPaise: 10_000_000, expectedBasis: 'net_profit', window: { fromDay: 10, toDay: 20 }, receivingAccountId: SBI },
  ],
};

const mutateAsync = vi.fn();
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  useSetup: () => ({ data: setup }),
  useSaveTransaction: () => ({ mutateAsync, isPending: false }),
  useDeleteTransaction: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useInvestments: () => ({ data: { holdings: [{ id: 'f'.repeat(24), name: 'Mutual funds' }] } }),
}));

const { TransactionSheet } = await import('./TransactionSheet');

function openSheet(type: 'income' | 'expense' | 'transfer') {
  useTransactionSheet.getState().openCreate(type);
  const onSaved = vi.fn();
  render(<TransactionSheet onSaved={onSaved} />);
  return onSaved;
}

beforeEach(() => {
  mutateAsync.mockReset();
  useTransactionSheet.setState({ open: false, editing: null });
});

describe('TransactionSheet', () => {
  it('saves an expense in paise from the chosen account', async () => {
    mutateAsync.mockResolvedValue({});
    const onSaved = openSheet('expense');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Amount'), '1,250.50');
    await user.click(screen.getByLabelText('Rent'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const call = mutateAsync.mock.calls[0]![0];
    expect(call.input).toMatchObject({ type: 'expense', amountPaise: 125_050, category: 'rent', paymentMethod: 'upi', accountId: HDFC, creditCardId: null, date: '2026-11-27' });
    expect(call.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(onSaved).toHaveBeenCalledWith('Expense saved');
  });

  it('charges card payments to the card with no bank account', async () => {
    mutateAsync.mockResolvedValue({});
    openSheet('expense');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Amount'), '3000');
    await user.selectOptions(screen.getByLabelText('Paid with'), 'credit_card');
    expect(screen.queryByLabelText('Paid from')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mutateAsync.mock.calls[0]![0].input).toMatchObject({ creditCardId: CARD, accountId: null, paymentMethod: 'credit_card' });
  });

  it('defaults salary income into HDFC and academy fees into SBI', async () => {
    mutateAsync.mockResolvedValue({});
    openSheet('income');
    const user = userEvent.setup();
    expect(screen.getByLabelText<HTMLSelectElement>('Received into').value).toBe(HDFC);
    await user.selectOptions(screen.getByLabelText('Source'), ACADEMY);
    expect(screen.getByLabelText<HTMLSelectElement>('Received into').value).toBe(SBI);
    await user.type(screen.getByLabelText('Amount'), '40000');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mutateAsync.mock.calls[0]![0].input).toMatchObject({ type: 'income', incomeSourceId: ACADEMY, category: 'academy_fees', accountId: SBI, amountPaise: 4_000_000 });
  });

  it('defaults transfers from SBI to HDFC and rejects the same account', async () => {
    openSheet('transfer');
    const user = userEvent.setup();
    expect(screen.getByLabelText<HTMLSelectElement>('From').value).toBe(SBI);
    expect(screen.getByLabelText<HTMLSelectElement>('To').value).toBe(HDFC);
    await user.type(screen.getByLabelText('Amount'), '500');
    await user.selectOptions(screen.getByLabelText('To'), SBI);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Choose a different account to transfer to')).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('shows amount errors without saving', async () => {
    openSheet('expense');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Amount'), '12.345');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Enter an amount in rupees/)).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('reuses the same idempotency key when a failed save is retried', async () => {
    mutateAsync.mockRejectedValueOnce(new Error('Cannot reach the V-Finance server. Check your connection')).mockResolvedValueOnce({});
    openSheet('expense');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Amount'), '99');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(2));
    expect(mutateAsync.mock.calls[1]![0].idempotencyKey).toBe(mutateAsync.mock.calls[0]![0].idempotencyKey);
  });

  it('warns when the date is before the opening balance date', async () => {
    openSheet('expense');
    const user = userEvent.setup();
    const date = screen.getByLabelText('Date');
    await user.clear(date);
    await user.type(date, '2026-11-03');
    expect(await screen.findByText(/Before your opening balance date/)).toBeInTheDocument();
  });
});

describe('TransactionSheet: card payments and investments', () => {
  it('records a card bill payment from a bank account to the card', async () => {
    mutateAsync.mockResolvedValue({});
    const onSaved = openSheet('card_payment');
    const user = userEvent.setup();
    expect(screen.queryByRole('radiogroup', { name: 'Type' })).toBeNull();
    await user.type(screen.getByLabelText('Amount'), '25000');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mutateAsync.mock.calls[0]![0].input).toMatchObject({ type: 'card_payment', amountPaise: 2_500_000, accountId: HDFC, creditCardId: CARD });
    expect(onSaved).toHaveBeenCalledWith('Card payment recorded');
  });

  it('records an investment purchase into a holding', async () => {
    mutateAsync.mockResolvedValue({});
    openSheet('investment');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Amount'), '7000');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mutateAsync.mock.calls[0]![0].input).toMatchObject({ type: 'investment', amountPaise: 700_000, investmentId: 'f'.repeat(24) });
  });
});
