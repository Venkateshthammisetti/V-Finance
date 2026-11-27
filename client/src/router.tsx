import { ArrowLeftRight, ChartColumn, CreditCard, Goal, Landmark, Wallet } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { NotFound, RequireSession } from '@/components/layout/RouteGuards';
import { DashboardPage } from '@/pages/DashboardPage';
import { PlaceholderPage } from '@/pages/PlaceholderPage';

// Login pulls in Firebase, react-hook-form and zod; only signed-out users need them.
const LoginPage = lazy(() => import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })));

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
          {
            path: 'transactions',
            element: (
              <PlaceholderPage
                title="Transactions"
                icon={ArrowLeftRight}
                phase={2}
                description="Record income, expenses and transfers between HDFC and SBI. Transfers move money between your own accounts, so they will never count as income or spending."
              />
            ),
          },
          {
            path: 'goals',
            element: (
              <PlaceholderPage
                title="Goals"
                icon={Goal}
                phase={3}
                description="Track the emergency fund, car down payment and house fund with a history of confirmed contributions."
              />
            ),
          },
          {
            path: 'accounts',
            element: (
              <PlaceholderPage
                title="Accounts"
                icon={Landmark}
                phase={2}
                description="See each account's opening balance, current balance and transaction history."
              />
            ),
          },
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
          {
            path: 'cards',
            element: (
              <PlaceholderPage
                title="Credit cards"
                icon={CreditCard}
                phase={4}
                description="Billing cycle, due date, minimum and total due, and payment history. A bill is only marked paid after you confirm it."
              />
            ),
          },
          {
            path: 'budget',
            element: (
              <PlaceholderPage
                title="Budget"
                icon={Wallet}
                phase={3}
                description="Edit the monthly allocation and get a recommendation on the 21st based on money actually received."
              />
            ),
          },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]);
