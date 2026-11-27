import { create } from 'zustand';
import { isFirebaseConfigured } from '@/lib/env';

export type AuthStatus = 'loading' | 'signed-out' | 'signed-in' | 'demo';

export interface SessionUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

interface AuthState {
  status: AuthStatus;
  user: SessionUser | null;
  init: () => () => void;
  signOut: () => Promise<void>;
}

/** Firebase is imported on demand so demo mode never downloads it. */
const loadFirebase = () => Promise.all([import('@/lib/firebase'), import('firebase/auth')]);

export const useAuthStore = create<AuthState>((set) => ({
  status: isFirebaseConfigured ? 'loading' : 'demo',
  user: null,
  init() {
    if (!isFirebaseConfigured) {
      set({ status: 'demo', user: null });
      return () => undefined;
    }
    let unsubscribe: (() => void) | null = null;
    let cancelled = false;
    void loadFirebase().then(([{ getFirebaseAuth }, { onAuthStateChanged }]) => {
      const auth = getFirebaseAuth();
      if (!auth || cancelled) return;
      unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
        set(
          firebaseUser
            ? {
                status: 'signed-in',
                user: { uid: firebaseUser.uid, email: firebaseUser.email, displayName: firebaseUser.displayName },
              }
            : { status: 'signed-out', user: null },
        );
      });
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  },
  async signOut() {
    const [{ getFirebaseAuth }, { signOut }] = await loadFirebase();
    const auth = getFirebaseAuth();
    if (auth) await signOut(auth);
  },
}));
