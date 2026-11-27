import { env } from './env';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Authenticated JSON request to the V-Finance API. Attaches a fresh Firebase ID token. */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { getFirebaseAuth } = await import('./firebase');
  const user = getFirebaseAuth()?.currentUser;
  if (!user) throw new ApiError(401, 'unauthenticated', 'Sign in to continue');
  const token = await user.getIdToken();

  let response: Response;
  try {
    response = await fetch(`${env.apiBaseUrl}/api/v1${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the V-Finance server. Check your connection');
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (body as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(response.status, error?.code ?? 'unknown', error?.message ?? 'Request failed');
  }
  return body as T;
}
