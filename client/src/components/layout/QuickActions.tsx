import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { QUICK_ACTIONS } from './nav';

interface QuickActionsProps {
  /** "fab" floats above the tab bar on phones; "sidebar" is a full-width button. */
  placement: 'fab' | 'sidebar';
}

export function QuickActions({ placement }: QuickActionsProps) {
  const [open, setOpen] = useState(false);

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
      <SheetContent
        title="Add a record"
        description="Recording opens in Phase 2, together with accounts and transactions."
      >
        <ul className="grid gap-1.5">
          {QUICK_ACTIONS.map(({ id, label, hint, icon: Icon }) => (
            <li key={id}>
              <button
                type="button"
                disabled
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left',
                  'disabled:cursor-not-allowed',
                )}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2">
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-ink">{label}</span>
                  <span className="block text-sm text-ink-3">{hint}</span>
                </span>
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink-3">Phase 2</span>
              </button>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
