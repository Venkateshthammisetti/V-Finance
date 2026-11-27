import { type LucideIcon } from 'lucide-react';
import { type ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, children, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-panel border border-dashed border-line p-6 sm:p-8">
      <span className="grid size-11 place-items-center rounded-2xl bg-surface-2 text-ink-2">
        <Icon className="size-5" />
      </span>
      <div>
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        <div className="mt-1 max-w-prose text-sm leading-relaxed text-ink-3">{children}</div>
      </div>
      {action}
    </div>
  );
}
