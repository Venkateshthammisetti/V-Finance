import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/layout/AppShell';
import { DashboardPage } from './DashboardPage';

// Demo mode: no Firebase env in tests, so the store starts in "demo".
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-27T09:30:00Z') });
});

function renderDashboard() {
  const router = createMemoryRouter(
    [{ element: <AppShell />, children: [{ index: true, element: <DashboardPage /> }] }],
    { initialEntries: ['/'] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('DashboardPage (demo mode)', () => {
  it('shows net worth after liabilities and the gross assets behind it', async () => {
    renderDashboard();
    const panel = (await screen.findByRole('heading', { name: 'Net worth' })).closest('section')!;
    expect(within(panel).getByText('₹6,48,392')).toBeInTheDocument();
    expect(within(panel).getByText('₹6,73,392')).toBeInTheDocument();
    expect(within(panel).getByText('−₹25,000')).toBeInTheDocument();
    expect(within(panel).getByText('₹3,79,500')).toBeInTheDocument();
  });

  it('labels the illustrative history as sample data', async () => {
    renderDashboard();
    expect(await screen.findByText('Sample data.')).toBeInTheDocument();
  });

  it('flags the card bill that has no due date and never shows it as paid', async () => {
    renderDashboard();
    const upcoming = (await screen.findByRole('heading', { name: 'Upcoming' })).closest('section')!;
    expect(within(upcoming).getByText('Credit card bill')).toBeInTheDocument();
    expect(within(upcoming).getByText(/Due date not set/)).toBeInTheDocument();
    expect(within(upcoming).queryByText(/paid/i)).toBeNull();
  });

  it('shows goals at zero confirmed savings with the shortfall called out', async () => {
    renderDashboard();
    const goals = (await screen.findByRole('heading', { name: 'Goals' })).closest('section')!;
    expect(within(goals).getAllByRole('progressbar')).toHaveLength(3);
    expect(within(goals).getAllByText(/Needs ₹41,667\/month/)).toHaveLength(2);
  });

  it('shows both bank accounts and their total', async () => {
    renderDashboard();
    const accounts = (await screen.findByRole('heading', { name: 'Bank accounts' })).closest('section')!;
    expect(within(accounts).getByText('₹42,851')).toBeInTheDocument();
    expect(within(accounts).getByText('₹1,18,041')).toBeInTheDocument();
    expect(within(accounts).getByText('₹1,60,892')).toBeInTheDocument();
  });

  it('renders the five primary destinations in navigation', async () => {
    renderDashboard();
    await screen.findByRole('heading', { name: 'Net worth' });
    const navs = screen.getAllByRole('navigation', { name: 'Main' });
    for (const nav of navs) {
      for (const label of ['Home', 'Transactions', 'Goals', 'Accounts', 'Analytics']) {
        expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument();
      }
    }
  });
});
