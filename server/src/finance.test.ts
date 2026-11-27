import { rupees } from '@vfin/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { type TokenVerifier } from './lib/firebase.js';
import { AuditLog, Transaction } from './models/finance.js';
import { mongoDashboardService } from './services/dashboardService.js';
import { mongoUserService } from './services/userService.js';

const OWNER = 'Bearer owner.token.aaa';
const OTHER = 'Bearer other.token.bbb';
// 27 Nov 2026, 15:00 IST — the opening date becomes 2026-11-27.
const NOW = new Date('2026-11-27T09:30:00Z');

const verifier: TokenVerifier = {
  async verify(token) {
    if (token === 'owner.token.aaa') return { uid: 'uid-owner', email: 'owner@example.com', emailVerified: true };
    if (token === 'other.token.bbb') return { uid: 'uid-other', email: 'other@example.com', emailVerified: true };
    throw new Error('invalid');
  },
};

let replSet: MongoMemoryReplSet;
let app: ReturnType<typeof createApp>;
let keySeq = 0;
const newKey = () => `test-key-${String(++keySeq).padStart(8, '0')}`;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri(), { dbName: 'vfinance_test' });
  await mongoose.connection.syncIndexes();
  app = createApp({
    verifier,
    users: mongoUserService,
    dashboard: mongoDashboardService,
    corsOrigins: [],
    allowedUids: [],
    databaseState: () => 'connected',
    rateLimitPerWindow: 10_000,
    now: () => NOW,
  });
}, 180_000);

afterAll(async () => {
  await mongoose.disconnect();
  await replSet?.stop();
});

const get = (path: string, auth = OWNER) => request(app).get(`/api/v1${path}`).set('Authorization', auth);
const post = (path: string, body: unknown, auth = OWNER, key: string | null = newKey()) => {
  const req = request(app).post(`/api/v1${path}`).set('Authorization', auth);
  return (key ? req.set('Idempotency-Key', key) : req).send(body as object);
};

async function accountIds(auth = OWNER) {
  const res = await get('/setup', auth);
  const byBank = (bank: string) => res.body.accounts.find((a: { bankName: string }) => a.bankName === bank);
  return {
    hdfc: byBank('HDFC Bank').id as string,
    sbi: byBank('State Bank of India').id as string,
    card: res.body.creditCards[0].id as string,
    salary: res.body.incomeSources.find((s: { kind: string }) => s.kind === 'salary').id as string,
    academy: res.body.incomeSources.find((s: { kind: string }) => s.kind === 'business').id as string,
  };
}

async function balances(auth = OWNER) {
  const res = await get('/accounts', auth);
  const find = (bank: string) =>
    res.body.accounts.find((a: { bankName: string }) => a.bankName === bank).balancePaise as number;
  return { hdfc: find('HDFC Bank'), sbi: find('State Bank of India'), card: res.body.creditCards[0].outstandingPaise as number };
}

describe('before importing opening figures', () => {
  it('shows a preview and blocks finance routes', async () => {
    const setup = await get('/setup');
    expect(setup.status).toBe(200);
    expect(setup.body.seeded).toBe(false);
    expect(setup.body.preview.accounts).toHaveLength(2);
    expect((await get('/accounts')).body.error.code).toBe('not_imported');
    expect((await post('/transactions', {})).status).toBe(409);
  });

  it('returns no dashboard summary yet', async () => {
    const res = await get('/dashboard/summary');
    expect(res.body).toEqual({ summary: null, imported: false });
  });
});

describe('importing opening figures', () => {
  it('imports exactly once, even with concurrent requests', async () => {
    const results = await Promise.all([post('/setup/import', {}), post('/setup/import', {})]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await post('/setup/import', {})).body.error.code).toBe('already_imported');
    const setup = await get('/setup');
    expect(setup.body.accounts).toHaveLength(2);
    expect(setup.body.creditCards).toHaveLength(1);
    expect(setup.body.incomeSources).toHaveLength(2);
  });

  it('sets opening balances dated today (IST)', async () => {
    const { body } = await get('/accounts');
    expect(body.accounts.map((a: { openingDate: string }) => a.openingDate)).toEqual(['2026-11-27', '2026-11-27']);
    expect(await balances()).toEqual({ hdfc: rupees(42_851), sbi: rupees(1_18_041), card: rupees(25_000) });
  });

  it('builds the dashboard from the database: ₹6,48,392 net worth', async () => {
    const { body } = await get('/dashboard/summary');
    expect(body.imported).toBe(true);
    expect(body.summary.isSample).toBe(false);
    expect(body.summary.netWorth).toMatchObject({
      grossAssetsPaise: rupees(6_73_392),
      liabilitiesPaise: rupees(25_000),
      netWorthPaise: rupees(6_48_392),
    });
    expect(body.summary.goals.every((g: { savedPaise: number }) => g.savedPaise === 0)).toBe(true);
  });
});

describe('transactions and balances', () => {
  it('credits salary income to HDFC', async () => {
    const ids = await accountIds();
    const res = await post('/transactions', {
      type: 'income', amountPaise: rupees(55_000), date: '2026-12-02', accountId: ids.hdfc,
      incomeSourceId: ids.salary, category: 'gift', // the source overrides the category
    });
    expect(res.status).toBe(201);
    expect(res.body.transaction.category).toBe('salary');
    expect((await balances()).hdfc).toBe(rupees(42_851) + rupees(55_000));
  });

  it('never duplicates a retried request', async () => {
    const ids = await accountIds();
    const key = newKey();
    const body = { type: 'expense', amountPaise: rupees(499), date: '2026-12-03', category: 'food', paymentMethod: 'upi', accountId: ids.hdfc };
    const first = await post('/transactions', body, OWNER, key);
    const retry = await post('/transactions', body, OWNER, key);
    expect(first.status).toBe(201);
    expect(retry.status).toBe(200);
    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(retry.body.transaction.id).toBe(first.body.transaction.id);
    expect(await Transaction.countDocuments({ clientRequestId: key })).toBe(1);

    const reused = await post('/transactions', { ...body, amountPaise: rupees(999) }, OWNER, key);
    expect(reused.status).toBe(409);
    expect((await post('/transactions', body, OWNER, null)).body.error.code).toBe('idempotency_key_required');
  });

  it('handles concurrent duplicates without double-recording', async () => {
    const ids = await accountIds();
    const key = newKey();
    const body = { type: 'expense', amountPaise: rupees(10), date: '2026-12-03', category: 'food', paymentMethod: 'cash', accountId: ids.hdfc };
    const results = await Promise.all([1, 2, 3].map(() => post('/transactions', body, OWNER, key)));
    expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(new Set(results.map((r) => r.body.transaction.id)).size).toBe(1);
    expect(await Transaction.countDocuments({ clientRequestId: key })).toBe(1);
  });

  it('moves money on transfer without counting it as income or expense', async () => {
    const ids = await accountIds();
    const before = await balances();
    const income = await get('/income?month=2026-12');
    await post('/transactions', { type: 'transfer', amountPaise: rupees(20_000), date: '2026-12-04', accountId: ids.sbi, toAccountId: ids.hdfc });
    const after = await balances();
    expect(after.sbi).toBe(before.sbi - rupees(20_000));
    expect(after.hdfc).toBe(before.hdfc + rupees(20_000));
    const incomeAfter = await get('/income?month=2026-12');
    expect(incomeAfter.body.flows.incomePaise).toBe(income.body.flows.incomePaise);
    expect(incomeAfter.body.flows.expensesPaise).toBe(income.body.flows.expensesPaise);
    expect(incomeAfter.body.flows.transfersPaise).toBe(rupees(20_000));
  });

  it('charges card spending to the card, not to a bank account', async () => {
    const ids = await accountIds();
    const before = await balances();
    const res = await post('/transactions', {
      type: 'expense', amountPaise: rupees(3_000), date: '2026-12-05', category: 'shopping', paymentMethod: 'credit_card', creditCardId: ids.card,
    });
    expect(res.status).toBe(201);
    const after = await balances();
    expect(after.card).toBe(before.card + rupees(3_000));
    expect([after.hdfc, after.sbi]).toEqual([before.hdfc, before.sbi]);
  });

  it('reports but does not re-apply transactions dated before the opening date', async () => {
    const ids = await accountIds();
    const before = await balances();
    await post('/transactions', { type: 'income', amountPaise: rupees(55_000), date: '2026-11-03', accountId: ids.hdfc, incomeSourceId: ids.salary, category: 'salary' });
    expect((await balances()).hdfc).toBe(before.hdfc);
    const november = await get('/income?month=2026-11');
    expect(november.body.flows.incomePaise).toBe(rupees(55_000));
    const accounts = await get('/accounts');
    expect(accounts.body.accounts.find((a: { id: string }) => a.id === ids.hdfc).preOpeningCount).toBe(1);
  });

  it('tracks academy collections, costs and actual profit', async () => {
    const ids = await accountIds();
    await post('/transactions', { type: 'income', amountPaise: rupees(40_000), date: '2026-12-12', accountId: ids.sbi, incomeSourceId: ids.academy, category: 'academy_fees' });
    await post('/transactions', { type: 'income', amountPaise: rupees(35_000), date: '2026-12-18', accountId: ids.sbi, incomeSourceId: ids.academy, category: 'academy_fees' });
    await post('/transactions', { type: 'expense', amountPaise: rupees(12_000), date: '2026-12-21', category: 'teacher_payments', paymentMethod: 'upi', accountId: ids.sbi });
    await post('/transactions', { type: 'expense', amountPaise: rupees(3_500), date: '2026-12-21', category: 'academy_expenses', paymentMethod: 'upi', accountId: ids.sbi });
    const { body } = await get('/income?month=2026-12');
    expect(body.academy).toMatchObject({
      collectedPaise: rupees(75_000),
      teacherPaymentsPaise: rupees(12_000),
      operatingExpensesPaise: rupees(3_500),
      profitPaise: rupees(59_500),
      expectedProfitPaise: rupees(1_00_000),
    });
    // December is evaluated as of 1 Dec (before the window), but money has arrived, so it is collecting.
    expect(body.income.find((s: { kind: string }) => s.kind === 'business')).toMatchObject({
      phase: 'before',
      status: 'collecting',
      pendingPaise: rupees(40_500),
    });
  });

  it('updates and soft-deletes with an audit trail', async () => {
    const ids = await accountIds();
    const created = await post('/transactions', { type: 'expense', amountPaise: rupees(1_000), date: '2026-12-06', category: 'fuel', paymentMethod: 'upi', accountId: ids.hdfc });
    const id = created.body.transaction.id as string;
    const before = await balances();

    const updated = await request(app)
      .put(`/api/v1/transactions/${id}`)
      .set('Authorization', OWNER)
      .send({ type: 'expense', amountPaise: rupees(1_500), date: '2026-12-06', category: 'fuel', paymentMethod: 'upi', accountId: ids.hdfc });
    expect(updated.status).toBe(200);
    expect((await balances()).hdfc).toBe(before.hdfc - rupees(500));

    const removed = await request(app).delete(`/api/v1/transactions/${id}`).set('Authorization', OWNER);
    expect(removed.status).toBe(204);
    expect((await balances()).hdfc).toBe(before.hdfc + rupees(1_000));
    expect((await request(app).delete(`/api/v1/transactions/${id}`).set('Authorization', OWNER)).status).toBe(404);

    const doc = await Transaction.findById(id).lean();
    expect(doc?.deletedAt).toBeInstanceOf(Date);
    const audit = await AuditLog.find({ entityId: doc!._id }).sort({ createdAt: 1 }).lean();
    expect(audit.map((a) => a.action)).toEqual(['create', 'update', 'delete']);
    expect(audit[1]?.before).toMatchObject({ amountPaise: rupees(1_000) });
  });

  it('lists a month’s transactions newest first, filterable by type and account', async () => {
    const ids = await accountIds();
    const all = await get('/transactions?month=2026-12');
    const dates = all.body.transactions.map((t: { date: string }) => t.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    const transfers = await get('/transactions?month=2026-12&type=transfer');
    expect(transfers.body.transactions).toHaveLength(1);
    const hdfc = await get(`/transactions?month=2026-12&accountId=${ids.hdfc}`);
    expect(hdfc.body.transactions.some((t: { type: string }) => t.type === 'transfer')).toBe(true); // incoming side
  });
});

describe('validation', () => {
  it('rejects invalid and injection-shaped input', async () => {
    const ids = await accountIds();
    const bad = [
      { type: 'expense', amountPaise: 10.5, date: '2026-12-01', category: 'food', paymentMethod: 'upi', accountId: ids.hdfc },
      { type: 'expense', amountPaise: 100, date: '2026-02-30', category: 'food', paymentMethod: 'upi', accountId: ids.hdfc },
      { type: 'expense', amountPaise: 100, date: '2026-12-01', category: 'food', paymentMethod: 'upi', accountId: { $ne: null } },
      { type: 'transfer', amountPaise: 100, date: '2026-12-01', accountId: ids.hdfc, toAccountId: ids.hdfc },
    ];
    for (const body of bad) {
      const res = await post('/transactions', body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect((await get('/transactions?month=2026-13')).status).toBe(400);
  });
});

describe('user isolation', () => {
  it('keeps each user’s records private', async () => {
    const ownerIds = await accountIds();
    await post('/setup/import', {}, OTHER);
    const otherIds = await accountIds(OTHER);
    expect(otherIds.hdfc).not.toBe(ownerIds.hdfc);

    // The other user cannot post against the owner's account…
    const res = await post('/transactions', { type: 'expense', amountPaise: 100, date: '2026-12-01', category: 'food', paymentMethod: 'upi', accountId: ownerIds.hdfc }, OTHER);
    expect(res.status).toBe(422);

    // …cannot see, edit or delete the owner's transactions…
    const ownerTx = (await get('/transactions?month=2026-12')).body.transactions[0].id as string;
    expect((await get('/transactions?month=2026-12', OTHER)).body.transactions).toHaveLength(0);
    expect((await request(app).delete(`/api/v1/transactions/${ownerTx}`).set('Authorization', OTHER)).status).toBe(404);
    expect(
      (await request(app).patch(`/api/v1/accounts/${ownerIds.hdfc}`).set('Authorization', OTHER).send({ name: 'Mine now' })).status,
    ).toBe(404);

    // …and starts from their own opening figures.
    expect(await balances(OTHER)).toEqual({ hdfc: rupees(42_851), sbi: rupees(1_18_041), card: rupees(25_000) });
  });
});

describe('accounts', () => {
  it('adds an account and refuses duplicate names', async () => {
    const res = await post('/accounts', { name: 'ICICI Savings', bankName: 'ICICI Bank', accountType: 'savings', openingBalancePaise: rupees(5_000), openingDate: '2026-12-01' });
    expect(res.status).toBe(201);
    const dup = await post('/accounts', { name: 'ICICI Savings', bankName: 'ICICI Bank', accountType: 'savings', openingBalancePaise: 0, openingDate: '2026-12-01' });
    expect(dup.status).toBe(409);
  });

  it('will not archive an account that receives income', async () => {
    const ids = await accountIds();
    const res = await request(app).patch(`/api/v1/accounts/${ids.hdfc}`).set('Authorization', OWNER).send({ isArchived: true });
    expect(res.status).toBe(409);
  });
});
