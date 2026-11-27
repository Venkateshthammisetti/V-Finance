import {
  ArrowLeftRight,
  ChartColumn,
  Goal,
  House,
  Landmark,
  type LucideIcon,
  PiggyBank,
  TrendingUp,
  Wallet,
  CreditCard,
  ArrowDownLeft,
  ArrowUpRight,
  Scale,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

/** The five primary destinations, in the order the mobile tab bar shows them. */
export const PRIMARY_NAV: readonly NavItem[] = [
  { to: '/', label: 'Home', icon: House },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/goals', label: 'Goals', icon: Goal },
  { to: '/accounts', label: 'Accounts', icon: Landmark },
  { to: '/analytics', label: 'Analytics', icon: ChartColumn },
];

export interface QuickAction {
  id: 'income' | 'expense' | 'transfer' | 'investment' | 'contribution';
  label: string;
  hint: string;
  icon: LucideIcon;
}

export const QUICK_ACTIONS: readonly QuickAction[] = [
  { id: 'income', label: 'Add income', hint: 'Salary, academy fees', icon: ArrowDownLeft },
  { id: 'expense', label: 'Add expense', hint: 'Spending from an account or card', icon: ArrowUpRight },
  { id: 'transfer', label: 'Add transfer', hint: 'Between HDFC and SBI', icon: ArrowLeftRight },
  { id: 'investment', label: 'Add investment', hint: 'SIP, gold, stocks', icon: TrendingUp },
  { id: 'contribution', label: 'Add goal contribution', hint: 'Confirmed money set aside', icon: PiggyBank },
];

export const SECONDARY_NAV: readonly NavItem[] = [
  { to: '/income', label: 'Income', icon: ArrowDownLeft },
  { to: '/budget', label: 'Budget and allocation', icon: Wallet },
  { to: '/cards', label: 'Credit cards', icon: CreditCard },
  { to: '/investments', label: 'Investments', icon: TrendingUp },
  { to: '/tax', label: 'Tax and reserve', icon: Scale },
];
