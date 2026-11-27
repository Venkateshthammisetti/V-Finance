import { create } from 'zustand';
import { type TransactionDto } from '@/features/finance/api';

export type SheetType = 'income' | 'expense' | 'transfer' | 'card_payment' | 'investment';

interface TransactionSheetState {
  open: boolean;
  type: SheetType;
  /** Set when editing an existing transaction. */
  editing: TransactionDto | null;
  openCreate: (type: SheetType) => void;
  openEdit: (transaction: TransactionDto) => void;
  close: () => void;
}

/** One add/edit sheet for the whole app, opened from the FAB, sidebar or a transaction row. */
export const useTransactionSheet = create<TransactionSheetState>((set) => ({
  open: false,
  type: 'expense',
  editing: null,
  openCreate: (type) => set({ open: true, type, editing: null }),
  openEdit: (transaction) => set({ open: true, type: transaction.type, editing: transaction }),
  close: () => set({ open: false }),
}));
