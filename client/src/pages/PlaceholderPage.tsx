import { type LucideIcon } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';

interface PlaceholderPageProps {
  title: string;
  icon: LucideIcon;
  phase: number;
  description: string;
}

/** Destination that exists in navigation but whose feature arrives in a later phase. */
export function PlaceholderPage({ title, icon, phase, description }: PlaceholderPageProps) {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] sm:text-[2rem]">{title}</h1>
      <EmptyState icon={icon} title={`Arrives in Phase ${phase}`}>
        {description}
      </EmptyState>
    </div>
  );
}
