import { type RequestHandler } from 'express';
import { type TokenVerifier } from '../lib/firebase.js';
import { type AppUser, type UserService } from '../services/userService.js';
import { HttpError } from './errors.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by requireAuth. Every financial query must filter by user.id. */
      user?: AppUser;
    }
  }
}

export interface AuthOptions {
  verifier: TokenVerifier;
  users: UserService;
  /** When non-empty, only these Firebase UIDs may call the API. */
  allowedUids: readonly string[];
}

const BEARER = /^Bearer ([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/;

export function requireAuth({ verifier, users, allowedUids }: AuthOptions): RequestHandler {
  const allowed = new Set(allowedUids);
  return async (req, _res, next) => {
    const match = BEARER.exec(req.get('authorization') ?? '');
    if (!match?.[1]) {
      throw new HttpError(401, 'unauthenticated', 'Sign in to continue');
    }

    let identity;
    try {
      identity = await verifier.verify(match[1]);
    } catch {
      throw new HttpError(401, 'unauthenticated', 'Your session has expired. Sign in again');
    }

    if (allowed.size > 0 && !allowed.has(identity.uid)) {
      throw new HttpError(403, 'forbidden', 'This account is not allowed to use V-Finance');
    }

    req.user = await users.resolve(identity);
    next();
  };
}

/** Narrowing helper for route handlers mounted behind requireAuth. */
export function currentUser(req: Express.Request): AppUser {
  if (!req.user) throw new HttpError(401, 'unauthenticated', 'Sign in to continue');
  return req.user;
}
