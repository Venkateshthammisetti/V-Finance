import { rupees } from '@vfin/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OTHER, startHarness } from './test/harness.js';

// 21 Dec 2026, 11:30 IST — the academy collection window (10th–20th) has closed.
const NOW = new Date('2026-12-21T06:00:00Z');
let h: Awaited<ReturnType<typeof startHarness>>;

beforeAll(async () => {
  h = await startHarness(NOW, 'vfinance_planning_test');
  await h.api.post('/setup/import', {});
  const ids = await h.ids();
  const tx = (body: object) => h.api.post('/transactions', body);
  await tx({ type: 'income', amountPaise: rupees(55_000), date: '2026-12-02', accountId: ids.hdfc, incomeSourceId: ids.salary, category: 'salary' });
  await tx({ type: 'income', amountPaise: rupees(40_000), date: '2026-12-12', accountId: ids.sbi, incomeSourceId: ids.academy, category: 'academy_fees' });
  await tx({ type: 'income', amountPaise: rupees(35_000), date: '2026-12-18', accountId: ids.sbi, incomeSourceId: ids.academy, category: 'academy_fees' });
  await tx({ type: 'expense', amountPaise: rupees(12_000), date: '2026-12-20', category: 'teacher_payments', paymentMethod: 'upi', accountId: ids.sbi });
  await tx({ type: 'expense', amountPaise: rupees(3_500), date: '2026-12-20', category: 'academy_expenses', paymentMethod: 'upi', accountId: ids.sbi });
  await tx({ type: 'expense', amountPaise: rupees(15_000), date: '2026-12-05', category: 'rent', paymentMethod: 'net_banking', accountId: ids.hdfc });
  await tx({ type: 'expense', amountPaise: rupees(13_000), date: '2026-12-10', category: 'food', paymentMethod: 'upi', accountId: ids.hdfc });
}, 180_000);

afterAll(async () => h?.stop());

const rec = (body: { lines: { key: string; recommendedPaise: number }[] }) =>
  Object.fromEntries(body.lines.map((l) => [l.key, l.recommendedPaise / 100]));

describe('budget', () => {
  it('returns the imported budget with default priorities', async () => {
    const { body } = await h.api.get('/budget');
    expect(body.lines).toHaveLength(8);
    expect(body.lines.find((l: { key: string }) => l.key === 'mf_sip').priority).toBe(1);
    expect(body.lines.reduce((s: number, l: { plannedPaise: number }) => s + l.plannedPaise, 0)).toBe(rupees(1_55_000));
  });

  it('rejects invalid budgets', async () => {
    const { body } = await h.api.get('/budget');
    const dup = await h.api.put('/budget', { lines: [...body.lines, body.lines[0]] });
    expect(dup.status).toBe(400);
    const noSpend = await h.api.put('/budget', { lines: body.lines.filter((l: { kind: string }) => l.kind !== 'spend') });
    expect(noSpend.status).toBe(400);
    const negative = await h.api.put('/budget', { lines: body.lines.map((l: object, i: number) => (i === 0 ? { ...l, plannedPaise: -1 } : l)) });
    expect(negative.status).toBe(400);
  });
});

describe('allocation on the 21st', () => {
  it('recommends from actual money received, after costs, spending and the card bill', async () => {
    const { body, status } = await h.api.get('/allocation?month=2026-12');
    expect(status).toBe(200);
    expect(body.stage).toBe('final');
    expect(body.netReceivedPaise).toBe(rupees(1_14_500));
    expect(body.personalSpentPaise).toBe(rupees(28_000));
    expect(body.monthSurplusPaise).toBe(rupees(81_500));
    expect(body.allocatablePaise).toBe(rupees(81_500));
    expect(rec(body)).toEqual({ mf_sip: 7_000, gold_scheme: 15_000, tax_reserve: 20_000, emergency: 15_000, car: 24_500, house: 0 });
  });

  it('confirms chosen lines once, even when retried', async () => {
    const key = h.api.key();
    const body = { month: '2026-12', lines: [{ key: 'mf_sip', amountPaise: rupees(7_000) }, { key: 'emergency', amountPaise: rupees(15_000) }] };
    const first = await h.api.post('/allocation/confirm', body, undefined, key);
    const retry = await h.api.post('/allocation/confirm', body, undefined, key);
    expect(first.status).toBe(201);
    expect(retry.status).toBe(200);
    const view = await h.api.get('/allocation?month=2026-12');
    expect(view.body.confirmed).toHaveLength(2);
    expect(view.body.alreadyAllocatedPaise).toBe(rupees(22_000));
    expect(view.body.allocatablePaise).toBe(rupees(59_500));
    expect(rec(view.body).mf_sip).toBe(0);
  });

  it('turns confirmed goal lines into goal progress', async () => {
    const { body } = await h.api.get('/goals');
    const emergency = body.goals.find((g: { name: string }) => g.name === 'Emergency fund');
    expect(emergency.savedPaise).toBe(rupees(15_000));
    expect(emergency.completionBp).toBe(500);
    expect(emergency.contributions[0]).toMatchObject({ source: 'allocation', amountPaise: rupees(15_000) });
  });

  it('refuses to confirm more than is available', async () => {
    const res = await h.api.post('/allocation/confirm', { month: '2026-12', lines: [{ key: 'house', amountPaise: rupees(30_000) }, { key: 'car', amountPaise: rupees(35_000) }] });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/more than the money available/);
  });

  it('will not plan future months', async () => {
    expect((await h.api.get('/allocation?month=2027-01')).status).toBe(422);
  });

  it('undoes an allocation line and its goal contribution', async () => {
    const view = await h.api.get('/allocation?month=2026-12');
    const emergencyLine = view.body.confirmed.find((c: { lineKey: string }) => c.lineKey === 'emergency');
    expect((await h.api.del(`/allocation/${emergencyLine.id}`)).status).toBe(204);
    const goals = await h.api.get('/goals');
    expect(goals.body.goals.find((g: { name: string }) => g.name === 'Emergency fund').savedPaise).toBe(0);
    // Re-confirm so later tests have a baseline.
    await h.api.post('/allocation/confirm', { month: '2026-12', lines: [{ key: 'emergency', amountPaise: rupees(15_000) }] });
  });
});

describe('goals and contributions', () => {
  it('records manual contributions and withdrawals, never more than the goal holds', async () => {
    const goals = (await h.api.get('/goals')).body.goals;
    const car = goals.find((g: { name: string }) => g.name === 'Car down payment');
    const add = await h.api.post(`/goals/${car.id}/contributions`, { amountPaise: rupees(5_000), date: '2026-12-21' });
    expect(add.status).toBe(201);
    const tooMuch = await h.api.post(`/goals/${car.id}/contributions`, { kind: 'withdrawal', amountPaise: rupees(5_001), date: '2026-12-21' });
    expect(tooMuch.status).toBe(422);
    const out = await h.api.post(`/goals/${car.id}/contributions`, { kind: 'withdrawal', amountPaise: rupees(1_000), date: '2026-12-21' });
    expect(out.status).toBe(201);
    const after = (await h.api.get('/goals')).body.goals.find((g: { id: string }) => g.id === car.id);
    expect(after.savedPaise).toBe(rupees(4_000));
  });

  it('counts manual goal contributions towards the month’s plan', async () => {
    const view = await h.api.get('/allocation?month=2026-12');
    expect(view.body.lines.find((l: { key: string }) => l.key === 'car').donePaise).toBe(rupees(4_000));
  });

  it('protects allocation-made contributions from direct deletion', async () => {
    const goals = (await h.api.get('/goals')).body.goals;
    const fromAllocation = goals.flatMap((g: { contributions: { id: string; source: string }[] }) => g.contributions).find((c: { source: string }) => c.source === 'allocation');
    expect((await h.api.del(`/contributions/${fromAllocation.id}`)).status).toBe(409);
  });

  it('creates and edits goals; other users cannot touch them', async () => {
    const created = await h.api.post('/goals', { name: 'Europe trip', targetPaise: rupees(3_00_000), monthlyContributionPaise: rupees(10_000), targetMonth: '2028-06' });
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    expect((await h.api.put(`/goals/${id}`, { name: 'Europe trip', targetPaise: rupees(3_50_000), monthlyContributionPaise: rupees(10_000), targetMonth: '2028-06' })).status).toBe(204);
    await h.api.post('/setup/import', {}, OTHER);
    expect((await h.api.put(`/goals/${id}`, { name: 'Mine', targetPaise: 100, monthlyContributionPaise: 0, targetMonth: null }, OTHER)).status).toBe(404);
    expect((await h.api.post(`/goals/${id}/contributions`, { amountPaise: 100, date: '2026-12-21' }, OTHER)).status).toBe(404);
  });
});

describe('dashboard uses confirmed contributions', () => {
  it('shows goal progress from contributions', async () => {
    const { body } = await h.api.get('/dashboard/summary');
    const emergency = body.summary.goals.find((g: { name: string }) => g.name === 'Emergency fund');
    expect(emergency.savedPaise).toBe(rupees(15_000));
  });
});
