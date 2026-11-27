import { ChartColumn } from 'lucide-react';
import { type ReactNode, lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { NotFound, RequireSession } from '@/components/layout/RouteGuards';
import { DashboardPage } from '@/pages/DashboardPage';
import { PlaceholderPage } from '@/pages/PlaceholderPage';

// Login pulls in Firebase, react-hook-form and zod; only signed-out users need them.
const LoginPage = lazy(() => import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
// Finance pages carry forms and validation schemas; load them on first visit.
const TransactionsPage = lazy(() => import('@/pages/TransactionsPage').then((m) => ({ default: m.TransactionsPage })));
const AccountsPage = lazy(() => import('@/pages/AccountsPage').then((m) => ({ default: m.AccountsPage })));
const AccountDetailPage = lazy(() => import('@/pages/AccountsPage').then((m) => ({ default: m.AccountDetailPage })));
const GoalsPage = lazy(() => import('@/pages/GoalsPage').then((m) => ({ default: m.GoalsPage })));
const BudgetPage = lazy(() => import('@/pages/BudgetPage').then((m) => ({ default: m.BudgetPage })));
const CardsPage = lazy(() => import('@/pages/CardsPage').then((m) => ({ default: m.CardsPage })));
const InvestmentsPage = lazy(() => import('@/pages/InvestmentsPage').then((m) => ({ default: m.InvestmentsPage })));
const TaxPage = lazy(() => import('@/pages/TaxPage').then((m) => ({ default: m.TaxPage })));
const IncomePage = lazy(() => import('@/pages/IncomePage').then((m) => ({ default: m.IncomePage })));

const page = (element: ReactNode) => (
  <Suspense fallback={<div className="h-48 animate-pulse rounded-panel border border-line bg-surface" />}>{element}</Suspense>
);

export const router = createBrowserRouter([
  {
    path: '/login',
    element: (
      <Suspense fallback={null}>
        <LoginPage />
      </Suspense>
    ),
  },
  {
    element: <RequireSession />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'transactions', element: page(<TransactionsPage />) },
          { path: 'income', element: page(<IncomePage />) },
          { path: 'accounts/:id', element: page(<AccountDetailPage />) },
          { path: 'goals', element: page(<GoalsPage />) },
          { path: 'accounts', element: page(<AccountsPage />) },
          {
            path: 'analytics',
            element: (
              <PlaceholderPage
                title="Analytics"
                icon={ChartColumn}
                phase={5}
                description="Monthly income, expense, academy profitability, savings and net worth reports with Excel and PDF export."
              />
            ),
          },
          { path: 'budget', element: page(<BudgetPage />) },
          { path: 'cards', element: page(<CardsPage />) },
          { path: 'investments', element: page(<InvestmentsPage />) },
          { path: 'tax', element: page(<TaxPage />) },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]);
