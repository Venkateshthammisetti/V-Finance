import { env } from './env';

export interface FieldError {
  path: string;
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: FieldError[];

  constructor(status: number, code: string, message: string, fields: FieldError[] = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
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
    const error = (body as { error?: { code?: string; message?: string; fields?: FieldError[] } } | null)?.error;
    throw new ApiError(response.status, error?.code ?? 'unknown', error?.message ?? 'Request failed', error?.fields ?? []);
  }
  return body as T;
}

/** Authenticated file download (exports). Saves via a temporary object URL. */
export async function apiDownload(path: string, fallbackName: string): Promise<void> {
  const { getFirebaseAuth } = await import('./firebase');
  const user = getFirebaseAuth()?.currentUser;
  if (!user) throw new ApiError(401, 'unauthenticated', 'Sign in to continue');
  const token = await user.getIdToken();
  let response: Response;
  try {
    response = await fetch(`${env.apiBaseUrl}/api/v1${path}`, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the V-Finance server. Check your connection');
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(response.status, body?.error?.code ?? 'unknown', body?.error?.message ?? 'Download failed');
  }
  const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
