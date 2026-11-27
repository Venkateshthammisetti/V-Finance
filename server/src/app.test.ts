import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { type AppDeps, createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { type TokenVerifier } from './lib/firebase.js';
import { type UserService } from './services/userService.js';
import { seedDashboardService } from './services/dashboardService.js';

const VALID_TOKEN = 'aaa.bbb.ccc';
const OTHER_TOKEN = 'ddd.eee.fff';

const verifier: TokenVerifier = {
  async verify(token) {
    if (token === VALID_TOKEN) return { uid: 'uid-owner', email: 'owner@example.com', emailVerified: true };
    if (token === OTHER_TOKEN) return { uid: 'uid-stranger', email: null, emailVerified: false };
    throw new Error('bad token');
  },
};

const users: UserService = {
  resolve: vi.fn(async (identity) => ({
    id: `user-${identity.uid}`,
    email: identity.email,
    displayName: null,
    currency: 'INR' as const,
    timezone: 'Asia/Kolkata' as const,
    seeded: false,
  })),
};

function makeApp(overrides: Partial<AppDeps> = {}) {
  return createApp({
    verifier,
    users,
    dashboard: seedDashboardService,
    corsOrigins: ['https://vfinance.example'],
    allowedUids: [],
    databaseState: () => 'connected',
    now: () => new Date('2026-11-27T09:30:00Z'),
    ...overrides,
  });
}

describe('public endpoints', () => {
  it('GET /health reports status without auth', async () => {
    const res = await request(makeApp()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'connected' });
  });

  it('sets security headers and hides the framework', async () => {
    const res = await request(makeApp()).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('returns JSON 404s', async () => {
    const res = await request(makeApp()).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });
});

describe('authentication', () => {
  it('rejects requests without a bearer token', async () => {
    const res = await request(makeApp()).get('/api/v1/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthenticated');
  });

  it('rejects malformed and invalid tokens', async () => {
    const app = makeApp();
    expect((await request(app).get('/api/v1/me').set('Authorization', 'Bearer nope')).status).toBe(401);
    expect((await request(app).get('/api/v1/me').set('Authorization', 'Basic abc')).status).toBe(401);
    expect((await request(app).get('/api/v1/me').set('Authorization', 'Bearer x.y.z')).status).toBe(401);
  });

  it('resolves the user for a valid token and disables caching', async () => {
    const res = await request(makeApp()).get('/api/v1/me').set('Authorization', `Bearer ${VALID_TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: 'user-uid-owner', currency: 'INR' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('enforces the UID allowlist when configured', async () => {
    const app = makeApp({ allowedUids: ['uid-owner'] });
    const ok = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${VALID_TOKEN}`);
    const blocked = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${OTHER_TOKEN}`);
    expect(ok.status).toBe(200);
    expect(blocked.status).toBe(403);
  });
});

describe('CORS', () => {
  it('allows the configured origin', async () => {
    const res = await request(makeApp()).get('/health').set('Origin', 'https://vfinance.example');
    expect(res.headers['access-control-allow-origin']).toBe('https://vfinance.example');
  });

  it('refuses other origins', async () => {
    const res = await request(makeApp()).get('/health').set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('rate limiting', () => {
  it('returns 429 after the per-window limit', async () => {
    const app = makeApp({ rateLimitPerWindow: 2 });
    await request(app).get('/api/v1/me');
    await request(app).get('/api/v1/me');
    const res = await request(app).get('/api/v1/me');
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('rate_limited');
  });
});

describe('GET /api/v1/dashboard/summary', () => {
  it('returns the seed summary with net worth after liabilities', async () => {
    const res = await request(makeApp())
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${VALID_TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.body.summary.isSample).toBe(true);
    expect(res.body.summary.netWorth).toMatchObject({
      grossAssetsPaise: 67_339_200,
      liabilitiesPaise: 2_500_000,
      netWorthPaise: 64_839_200,
    });
  });
});

describe('request body handling', () => {
  it('rejects invalid JSON with a 400 instead of a stack trace', async () => {
    const res = await request(makeApp())
      .post('/api/v1/me')
      .set('Authorization', `Bearer ${VALID_TOKEN}`)
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_json');
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.ts/);
  });
});

describe('loadEnv()', () => {
  const base = {
    MONGODB_URI: 'mongodb+srv://u:p@c.example.net/vfinance',
    FIREBASE_SERVICE_ACCOUNT_BASE64: 'e30=',
  };

  it('parses defaults and comma lists', () => {
    const env = loadEnv({ ...base, CORS_ORIGINS: 'http://a, http://b', ALLOWED_FIREBASE_UIDS: '' });
    expect(env.PORT).toBe(4000);
    expect(env.CORS_ORIGINS).toEqual(['http://a', 'http://b']);
    expect(env.ALLOWED_FIREBASE_UIDS).toEqual([]);
  });

  it('names missing variables without echoing secret values', () => {
    expect(() => loadEnv({ MONGODB_URI: 'postgres://secret-password@x' })).toThrow(/MONGODB_URI/);
    try {
      loadEnv({ MONGODB_URI: 'postgres://secret-password@x' });
    } catch (error) {
      expect(String(error)).not.toContain('secret-password');
      expect(String(error)).toContain('FIREBASE_SERVICE_ACCOUNT_BASE64');
    }
  });

  it('requires CORS origins in production', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(/CORS_ORIGINS/);
  });
});
