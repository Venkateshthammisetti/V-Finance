import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app.js';
import { type TokenVerifier } from '../lib/firebase.js';
import { mongoDashboardService } from '../services/dashboardService.js';
import { mongoUserService } from '../services/userService.js';

export const OWNER = 'Bearer owner.token.aaa';
export const OTHER = 'Bearer other.token.bbb';

const verifier: TokenVerifier = {
  async verify(token) {
    if (token === 'owner.token.aaa') return { uid: 'uid-owner', email: 'owner@example.com', emailVerified: true };
    if (token === 'other.token.bbb') return { uid: 'uid-other', email: 'other@example.com', emailVerified: true };
    throw new Error('invalid');
  },
};

/** Starts an in-memory replica set (transactions need one) and an app pinned to `now`. */
export async function startHarness(now: Date, dbName: string) {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri(), { dbName });
  await mongoose.connection.syncIndexes();
  const app = createApp({
    verifier,
    users: mongoUserService,
    dashboard: mongoDashboardService,
    corsOrigins: [],
    allowedUids: [],
    databaseState: () => 'connected',
    rateLimitPerWindow: 100_000,
    now: () => now,
  });

  let seq = 0;
  const key = () => `harness-key-${String(++seq).padStart(8, '0')}`;
  const api = {
    get: (path: string, auth = OWNER) => request(app).get(`/api/v1${path}`).set('Authorization', auth),
    post: (path: string, body: unknown, auth = OWNER, idem: string | null = key()) => {
      const req = request(app).post(`/api/v1${path}`).set('Authorization', auth);
      return (idem ? req.set('Idempotency-Key', idem) : req).send(body as object);
    },
    put: (path: string, body: unknown, auth = OWNER) =>
      request(app).put(`/api/v1${path}`).set('Authorization', auth).send(body as object),
    patch: (path: string, body: unknown, auth = OWNER) =>
      request(app).patch(`/api/v1${path}`).set('Authorization', auth).send(body as object),
    del: (path: string, auth = OWNER) => request(app).delete(`/api/v1${path}`).set('Authorization', auth),
    key,
  };

  async function ids(auth = OWNER) {
    const res = await api.get('/setup', auth);
    const byBank = (bank: string) => res.body.accounts.find((a: { bankName: string }) => a.bankName === bank).id as string;
    return {
      hdfc: byBank('HDFC Bank'),
      sbi: byBank('State Bank of India'),
      card: res.body.creditCards[0].id as string,
      salary: res.body.incomeSources.find((s: { kind: string }) => s.kind === 'salary').id as string,
      academy: res.body.incomeSources.find((s: { kind: string }) => s.kind === 'business').id as string,
    };
  }

  async function stop() {
    await mongoose.disconnect();
    await replSet.stop();
  }

  return { app, api, ids, stop };
}
