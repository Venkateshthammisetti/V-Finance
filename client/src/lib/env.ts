/**
 * Client configuration from VITE_* variables. Parsed by hand (no zod) to keep
 * the validation library out of the first-load bundle.
 */
function read(name: string): string {
  const value: unknown = import.meta.env[name];
  return typeof value === 'string' ? value.trim() : '';
}

function readUrl(name: string, fallback: string): string {
  const raw = read(name) || fallback;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('protocol');
    return url.origin + url.pathname.replace(/\/$/, '');
  } catch {
    throw new Error(`${name} must be an http(s) URL`);
  }
}

export const env = {
  apiBaseUrl: readUrl('VITE_API_BASE_URL', 'http://localhost:4000'),
  firebase: {
    apiKey: read('VITE_FIREBASE_API_KEY'),
    authDomain: read('VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: read('VITE_FIREBASE_PROJECT_ID'),
    appId: read('VITE_FIREBASE_APP_ID'),
  },
} as const;

/** Without Firebase config the app runs in demo mode on the seed profile and sample history. */
export const isFirebaseConfigured = Object.values(env.firebase).every((value) => value.length > 0);
