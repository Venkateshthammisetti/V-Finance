import { CircleCheck } from 'lucide-react';
import { useEffect } from 'react';
import { create } from 'zustand';

interface ToastState {
  message: string | null;
  id: number;
  show: (message: string) => void;
  clear: () => void;
}

export const useToast = create<ToastState>((set) => ({
  message: null,
  id: 0,
  show: (message) => set((s) => ({ message, id: s.id + 1 })),
  clear: () => set({ message: null }),
}));

/** Confirms an action ("Expense saved"). Announced to screen readers; dismisses itself. */
export function Toaster() {
  const { message, id, clear } = useToast();
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(clear, 3200);
    return () => window.clearTimeout(timer);
  }, [message, id, clear]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4 lg:bottom-6"
      style={{ bottom: 'calc(env(safe-area-inset-bottom) + 5.5rem)' }}
    >
      {message ? (
        <p
          key={id}
          className="pointer-events-auto flex items-center gap-2 rounded-full bg-navy px-4 py-2.5 text-sm font-medium text-navy-ink shadow-lg animate-[fade-in_150ms_ease-out] dark:border dark:border-navy-line"
        >
          <CircleCheck className="size-4 text-[var(--chart-income)]" />
          {message}
        </p>
      ) : null}
    </div>
  );
}
