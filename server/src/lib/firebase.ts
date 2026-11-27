import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface VerifiedIdentity {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

/** Abstraction over Firebase so auth middleware can be tested without network calls. */
export interface TokenVerifier {
  verify(idToken: string): Promise<VerifiedIdentity>;
}

export function createFirebaseVerifier(serviceAccountBase64: string): TokenVerifier {
  let credentials: Record<string, unknown>;
  try {
    credentials = JSON.parse(Buffer.from(serviceAccountBase64, 'base64').toString('utf8')) as Record<
      string,
      unknown
    >;
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_BASE64 is not valid base64-encoded JSON');
  }

  const app = getApps()[0] ?? initializeApp({ credential: cert(credentials) });
  const auth = getAuth(app);

  return {
    async verify(idToken) {
      // checkRevoked: tokens of disabled users or signed-out sessions are rejected.
      const decoded = await auth.verifyIdToken(idToken, true);
      return {
        uid: decoded.uid,
        email: decoded.email ?? null,
        emailVerified: decoded.email_verified ?? false,
      };
    },
  };
}
