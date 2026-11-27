import { categoryLabel, formatINR } from '@vfin/shared';
import { useQueryClient } from '@tanstack/react-query';
import { CloudOff, CloudUpload, RefreshCw, Trash2, WifiOff } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { useDrafts } from '@/lib/drafts';
import { useAuthStore } from '@/stores/authStore';

function subscribe(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/** Loads this user's drafts and syncs them on start and whenever the connection returns. */
export function useDraftSync() {
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const online = useOnline();
  const { load, sync } = useDrafts();
  const client = useQueryClient();
  const toast = useToast((s) => s.show);

  useEffect(() => {
    if (!uid) return;
    void load(uid).then(() => {
      if (!navigator.onLine) return;
      void sync(uid, () => void client.invalidateQueries()).then((n) => {
        if (n) toast(`${n} draft${n === 1 ? '' : 's'} synced`);
      });
    });
  }, [uid, online, load, sync, client, toast]);
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl border border-warn/25 bg-warn-soft px-4 py-3 text-sm text-ink-2">
      <WifiOff className="mt-0.5 size-4 shrink-0 text-warn" />
      <p>
        <span className="font-medium text-ink">You're offline.</span> Figures on screen may be out of date. New transactions are saved
        as drafts on this device and sync when you're back online.
      </p>
    </div>
  );
}

/** Pending drafts: never counted in balances until they sync. */
export function DraftsPanel() {
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const { drafts, syncing, sync, discard } = useDrafts();
  const online = useOnline();
  const client = useQueryClient();
  const mine = drafts.filter((d) => d.uid === uid);
  if (!uid || !mine.length) return null;

  return (
    <section aria-labelledby="drafts-heading" className="rounded-panel border border-dashed border-warn/50 bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="drafts-heading" className="flex items-center gap-2 font-semibold text-ink">
          <CloudOff className="size-4 text-warn" />
          {mine.length} draft{mine.length === 1 ? '' : 's'} waiting to sync
        </h2>
        <Button size="sm" variant="outline" disabled={!online || syncing} onClick={() => void sync(uid, () => void client.invalidateQueries())}>
          {syncing ? <RefreshCw className="animate-spin" /> : <CloudUpload />}
          Sync now
        </Button>
      </div>
      <p className="mt-1 text-[0.8125rem] text-ink-3">Drafts aren't in your balances or reports until they sync.</p>
      <ul className="mt-3 divide-y divide-line">
        {mine.map((d) => (
          <li key={d.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block text-ink">
                {d.input.type === 'income' || d.input.type === 'expense' ? categoryLabel(d.input.category) : categoryLabel(d.input.type)}, {d.input.date}
              </span>
              {d.error ? <span className="block text-[0.8125rem] text-expense">Not accepted: {d.error}</span> : null}
            </span>
            <span className="num font-medium">{formatINR(d.input.amountPaise)}</span>
            <Button variant="ghost" size="icon" className="size-9" aria-label="Discard draft" onClick={() => void discard(d.id)}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Offers to reload when a new version of the app has been downloaded. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  if (!needRefresh) return null;
  return (
    <div className="fixed inset-x-4 top-4 z-[70] mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-navy px-4 py-3 text-sm text-navy-ink shadow-xl">
      <span className="flex-1">A new version of V-Finance is ready.</span>
      <Button size="sm" onClick={() => void updateServiceWorker(true)}>Reload</Button>
    </div>
  );
}
