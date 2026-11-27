/**
 * Offline transaction drafts.
 *
 * A transaction saved while offline is kept in IndexedDB with the Idempotency-Key it
 * was created with. Syncing re-sends it with that same key, so if the original request
 * did reach the server, the server returns the existing record instead of a duplicate.
 * Drafts never count in balances until they have synced.
 */
import { type TransactionInput } from '@vfin/shared/schemas';
import { create } from 'zustand';
import { ApiError, apiFetch } from './api';

export interface Draft {
  /** Idempotency-Key, also the IndexedDB key. */
  id: string;
  /** Firebase uid: drafts only sync for the user who created them. */
  uid: string;
  input: TransactionInput;
  createdAt: string;
  /** Set when the server rejected the draft (it needs the user's attention). */
  error: string | null;
}

const DB = 'vfin-offline';
const STORE = 'drafts';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close());
}

const idb = {
  all: () => tx<Draft[]>('readonly', (s) => s.getAll() as IDBRequest<Draft[]>),
  put: (d: Draft) => tx('readwrite', (s) => s.put(d)),
  delete: (id: string) => tx('readwrite', (s) => s.delete(id)),
};

interface DraftState {
  drafts: Draft[];
  syncing: boolean;
  available: boolean;
  load: (uid: string) => Promise<void>;
  add: (draft: Omit<Draft, 'createdAt' | 'error'>) => Promise<void>;
  discard: (id: string) => Promise<void>;
  /** Sends pending drafts in order. Returns how many synced. */
  sync: (uid: string, onSynced?: () => void) => Promise<number>;
}

export const useDrafts = create<DraftState>((set, get) => ({
  drafts: [],
  syncing: false,
  available: typeof indexedDB !== 'undefined',

  async load(uid) {
    if (!get().available) return;
    try {
      const all = await idb.all();
      set({ drafts: all.filter((d) => d.uid === uid).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) });
    } catch {
      set({ available: false });
    }
  },

  async add(draft) {
    const full: Draft = { ...draft, createdAt: new Date().toISOString(), error: null };
    await idb.put(full);
    set((s) => ({ drafts: [...s.drafts.filter((d) => d.id !== full.id), full] }));
  },

  async discard(id) {
    await idb.delete(id);
    set((s) => ({ drafts: s.drafts.filter((d) => d.id !== id) }));
  },

  async sync(uid, onSynced) {
    if (get().syncing || !get().available) return 0;
    set({ syncing: true });
    let synced = 0;
    try {
      for (const draft of get().drafts.filter((d) => d.uid === uid && !d.error)) {
        try {
          await apiFetch('/transactions', {
            method: 'POST',
            body: JSON.stringify(draft.input),
            headers: { 'Idempotency-Key': draft.id },
          });
          await idb.delete(draft.id);
          set((s) => ({ drafts: s.drafts.filter((d) => d.id !== draft.id) }));
          synced += 1;
        } catch (error) {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 401 && error.status !== 429) {
            // The server refused it (e.g. an account was archived). Keep it for the user to review.
            const flagged = { ...draft, error: error.message };
            await idb.put(flagged);
            set((s) => ({ drafts: s.drafts.map((d) => (d.id === draft.id ? flagged : d)) }));
            continue;
          }
          break; // offline again, or signed out: try later
        }
      }
    } finally {
      set({ syncing: false });
    }
    if (synced) onSynced?.();
    return synced;
  },
}));

/** True when the failure means "couldn't reach the server", so the work should become a draft. */
export function isOfflineError(error: unknown): boolean {
  return (error instanceof ApiError && error.status === 0) || (typeof navigator !== 'undefined' && !navigator.onLine);
}
