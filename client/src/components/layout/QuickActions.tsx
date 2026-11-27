import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { useIsLive, useSetup } from '@/features/finance/api';
import { useContributionSheet } from '@/stores/contributionSheetStore';
import { useTransactionSheet } from '@/stores/transactionSheetStore';
import { QUICK_ACTIONS, type QuickAction } from './nav';

interface QuickActionsProps {
  /** "fab" floats above the tab bar on phones; "sidebar" is a full-width button. */
  placement: 'fab' | 'sidebar';
}

/** Actions that open the transaction sheet. Goal contributions use their own sheet. */
const SHEET_TYPE: Partial<Record<QuickAction['id'], 'income' | 'expense' | 'transfer' | 'investment'>> = {
  income: 'income',
  expense: 'expense',
  transfer: 'transfer',
  investment: 'investment',
};
const LATER_PHASE: Partial<Record<QuickAction['id'], number>> = {};

export function QuickActions({ placement }: QuickActionsProps) {
  const [open, setOpen] = useState(false);
  const live = useIsLive();
  const { data: setup } = useSetup();
  const openCreate = useTransactionSheet((s) => s.openCreate);
  const openContribution = useContributionSheet((s) => s.openFor);
  const ready = live && Boolean(setup?.seeded);

  const description = !live
    ? 'Sign in to record transactions. Demo mode is read-only.'
    : !setup?.seeded
      ? 'Import your opening figures on Home first.'
      : undefined;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {placement === 'fab' ? (
          <button
            type="button"
            className="fixed right-4 z-40 grid size-14 place-items-center rounded-2xl bg-accent text-accent-ink shadow-[0_8px_24px_-6px_rgb(15_157_116/0.55)] transition-transform active:scale-95 lg:hidden"
            style={{ bottom: 'calc(env(safe-area-inset-bottom) + 5.25rem)' }}
          >
            <Plus className="size-6" strokeWidth={2.25} />
            <span className="sr-only">Add a record</span>
          </button>
        ) : (
          <button
            type="button"
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent font-medium text-accent-ink hover:bg-accent/90"
          >
            <Plus className="size-5" />
            Add a record
          </button>
        )}
      </SheetTrigger>
      <SheetContent title="Add a record" description={description}>
        <ul className="grid gap-1.5">
          {QUICK_ACTIONS.map(({ id, label, hint, icon: Icon }) => {
            const sheetType = SHEET_TYPE[id];
            const laterPhase = LATER_PHASE[id];
            const enabled = ready && (Boolean(sheetType) || id === 'contribution');
            return (
              <li key={id}>
                <button
                  type="button"
                  disabled={!enabled}
                  onClick={() => {
                    setOpen(false);
                    if (sheetType) openCreate(sheetType);
                    else if (id === 'contribution') openContribution();
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2">
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">{label}</span>
                    <span className="block text-sm text-ink-3">{hint}</span>
                  </span>
                  {laterPhase ? (
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink-3">Phase {laterPhase}</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
