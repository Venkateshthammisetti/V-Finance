import { cn } from '@/lib/utils';

interface ProgressProps {
  /** 0–10_000 basis points */
  valueBp: number;
  label: string;
  className?: string;
  tone?: 'savings' | 'accent';
}

export function Progress({ valueBp, label, className, tone = 'savings' }: ProgressProps) {
  const pct = Math.max(0, Math.min(100, valueBp / 100));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className={cn('h-2 overflow-hidden rounded-full bg-surface-2', className)}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-500',
          tone === 'savings' ? 'bg-[var(--chart-savings)]' : 'bg-accent',
        )}
        // A completely empty goal still shows a 2px cap so the track reads as a progress bar.
        style={{ width: pct === 0 ? '2px' : `${pct}%` }}
      />
    </div>
  );
}
