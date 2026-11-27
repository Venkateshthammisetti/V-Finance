import { type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Panel({ className, ...props }: ComponentProps<'section'>) {
  return (
    <section
      className={cn('rounded-panel border border-line bg-surface p-5 shadow-panel sm:p-6', className)}
      {...props}
    />
  );
}

interface PanelHeaderProps {
  title: string;
  /** Short supporting line under the title. */
  hint?: ReactNode;
  action?: ReactNode;
  id?: string;
}

export function PanelHeader({ title, hint, action, id }: PanelHeaderProps) {
  return (
    <header className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-ink">
          {title}
        </h2>
        {hint ? <p className="mt-0.5 text-sm text-ink-3">{hint}</p> : null}
      </div>
      {action}
    </header>
  );
}
