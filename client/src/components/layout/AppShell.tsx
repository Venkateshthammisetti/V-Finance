import { LogOut, Menu } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Toaster, useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useContributionSheet } from '@/stores/contributionSheetStore';
import { useTransactionSheet } from '@/stores/transactionSheetStore';
import { PRIMARY_NAV, SECONDARY_NAV } from './nav';
import { DraftsPanel, OfflineBanner, useDraftSync } from './Connectivity';
import { QuickActions } from './QuickActions';
import { RemindersButton } from './RemindersButton';
import { ThemeToggle } from './ThemeToggle';

function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <span
        aria-hidden
        className="grid size-8 place-items-center rounded-[0.6rem] bg-navy text-[0.95rem] font-bold text-navy-ink dark:bg-accent dark:text-accent-ink"
      >
        V
      </span>
      <span className="text-[1.05rem] font-semibold tracking-[-0.02em] text-ink">V-Finance</span>
    </span>
  );
}

function Sidebar() {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex h-10 items-center gap-3 rounded-xl px-3 text-[0.9375rem] transition-colors',
      isActive ? 'bg-surface-2 font-medium text-ink' : 'text-ink-2 hover:bg-surface-2/70 hover:text-ink',
    );

  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface px-4 py-5 lg:flex">
      <div className="flex items-center justify-between px-2">
        <Wordmark />
        <RemindersButton className="-mr-2" />
      </div>
      <div className="mt-6">
        <QuickActions placement="sidebar" />
      </div>
      <nav aria-label="Main" className="mt-6 flex flex-col gap-0.5">
        {PRIMARY_NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={linkClass}>
            <Icon className="size-[1.125rem]" />
            {label}
          </NavLink>
        ))}
      </nav>
      <nav aria-label="More" className="mt-6 flex flex-col gap-0.5 border-t border-line pt-4">
        {SECONDARY_NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={linkClass}>
            <Icon className="size-[1.125rem]" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-1 border-t border-line pt-4">
        <ThemeToggle showLabel />
        {status === 'signed-in' ? (
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex h-10 items-center gap-2 rounded-xl px-2.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink"
          >
            <LogOut className="size-[1.125rem]" />
            <span className="truncate">Sign out {user?.email ? `(${user.email})` : ''}</span>
          </button>
        ) : null}
      </div>
    </aside>
  );
}

/** Phones show five tabs; everything else lives in this menu. */
function MoreMenu() {
  const [open, setOpen] = useState(false);
  const status = useAuthStore((s) => s.status);
  const signOut = useAuthStore((s) => s.signOut);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button type="button" className="grid size-10 place-items-center rounded-xl text-ink-2 hover:bg-surface-2" aria-label="More pages">
          <Menu className="size-5" />
        </button>
      </SheetTrigger>
      <SheetContent title="More">
        <nav aria-label="More" className="flex flex-col gap-1">
          {SECONDARY_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cn('flex h-12 items-center gap-3 rounded-xl px-3 text-[0.9375rem]', isActive ? 'bg-surface-2 font-medium text-ink' : 'text-ink-2 hover:bg-surface-2')
              }
            >
              <Icon className="size-5" />
              {label}
            </NavLink>
          ))}
          <div className="mt-2 flex items-center justify-between border-t border-line pt-3">
            <ThemeToggle showLabel />
            {status === 'signed-in' ? (
              <button type="button" onClick={() => void signOut()} className="flex h-10 items-center gap-2 rounded-xl px-2.5 text-sm text-ink-2 hover:bg-surface-2">
                <LogOut className="size-[1.125rem]" />
                Sign out
              </button>
            ) : null}
          </div>
        </nav>
      </SheetContent>
    </Sheet>
  );
}

function MobileTopBar() {
  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-line/70 bg-bg/85 backdrop-blur-md lg:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <Wordmark />
        <span className="flex items-center gap-1">
          <RemindersButton />
          <MoreMenu />
        </span>
      </div>
    </header>
  );
}

function BottomTabs() {
  return (
    <nav
      aria-label="Main"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-md lg:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-xl grid-cols-5">
        {PRIMARY_NAV.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex h-full flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium',
                  isActive ? 'text-ink' : 'text-ink-3',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      'grid h-7 w-12 place-items-center rounded-full transition-colors',
                      isActive && 'bg-accent-soft text-accent dark:text-accent',
                    )}
                  >
                    <Icon className="size-5" strokeWidth={isActive ? 2.25 : 1.75} />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// The sheet pulls in the form library and validation schemas; load it the first time it is opened.
const TransactionSheet = lazy(() =>
  import('@/features/finance/TransactionSheet').then((m) => ({ default: m.TransactionSheet })),
);
const ContributionSheet = lazy(() =>
  import('@/features/finance/ContributionSheet').then((m) => ({ default: m.ContributionSheet })),
);

export function AppShell() {
  useDraftSync();
  const sheetOpen = useTransactionSheet((s) => s.open);
  const [sheetRequested, setSheetRequested] = useState(false);
  if (sheetOpen && !sheetRequested) setSheetRequested(true);
  const contributionOpen = useContributionSheet((s) => s.open);
  const [contributionRequested, setContributionRequested] = useState(false);
  if (contributionOpen && !contributionRequested) setContributionRequested(true);
  const showToast = useToast((s) => s.show);

  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-32 pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">
          <div className="mb-4 flex flex-col gap-3 empty:hidden">
            <OfflineBanner />
            <DraftsPanel />
          </div>
          <Outlet />
        </main>
      </div>
      <QuickActions placement="fab" />
      <BottomTabs />
      {sheetRequested ? (
        <Suspense fallback={null}>
          <TransactionSheet onSaved={showToast} />
        </Suspense>
      ) : null}
      {contributionRequested ? (
        <Suspense fallback={null}>
          <ContributionSheet onSaved={showToast} />
        </Suspense>
      ) : null}
      <Toaster />
    </div>
  );
}
