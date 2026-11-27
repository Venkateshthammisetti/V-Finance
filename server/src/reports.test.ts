import { rupees } from '@vfin/shared';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MonthlyFinancialSummary } from './models/finance.js';
import { OWNER, startHarness } from './test/harness.js';

// Opening figures imported on 27 Nov; "now" is 28 Dec 2026 IST.
let h: Awaited<ReturnType<typeof startHarness>>;

const binary = (res: request.Response, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

beforeAll(async () => {
  // Import happens at NOW as well, so the opening date is 2026-12-28 in this harness.
  h = await startHarness(new Date('2026-12-28T06:00:00Z'), 'vfinance_reports_test');
  await h.api.post('/setup/import', {});
  const ids = await h.ids();
  const tx = (body: object) => h.api.post('/transactions', body);
  await tx({ type: 'income', amountPaise: rupees(55_000), date: '2026-12-02', accountId: ids.hdfc, incomeSourceId: ids.salary, category: 'salary' });
  await tx({ type: 'income', amountPaise: rupees(75_000), date: '2026-12-15', accountId: ids.sbi, incomeSourceId: ids.academy, category: 'academy_fees' });
  await tx({ type: 'expense', amountPaise: rupees(15_500), date: '2026-12-20', category: 'teacher_payments', paymentMethod: 'upi', accountId: ids.sbi });
  await tx({ type: 'expense', amountPaise: rupees(20_000), date: '2026-12-10', category: 'rent', paymentMethod: 'net_banking', accountId: ids.hdfc });
  await tx({ type: 'expense', amountPaise: rupees(1_200), date: '2026-12-28', category: 'food', paymentMethod: 'upi', accountId: ids.hdfc });
}, 180_000);
afterAll(async () => h?.stop());

describe('GET /reports', () => {
  it('reports each month, with net worth blank before the opening figures', async () => {
    const { body, status } = await h.api.get('/reports?from=2026-11&to=2026-12');
    expect(status).toBe(200);
    expect(body.months.map((m: { monthKey: string }) => m.monthKey)).toEqual(['2026-11', '2026-12']);
    expect(body.months[0].netWorth).toBeNull();
    expect(body.months[1]).toMatchObject({
      isPartial: true,
      incomePaise: rupees(1_30_000),
      expensesPaise: rupees(36_700),
      academy: { profitPaise: rupees(59_500) },
    });
    // Only the ₹1,200 spent on/after the opening day moves the balance.
    expect(body.months[1].netWorth.netWorthPaise).toBe(rupees(6_48_392 - 1_200));
    expect(body.totals.incomePaise).toBe(rupees(1_30_000));
    expect(body.goals).toHaveLength(3);
    expect(body.investments.holdings).toHaveLength(3);
  });

  it('snapshots closed months only', async () => {
    expect(await MonthlyFinancialSummary.countDocuments({ monthKey: '2026-11' })).toBe(1);
    expect(await MonthlyFinancialSummary.countDocuments({ monthKey: '2026-12' })).toBe(0);
  });

  it('rejects bad ranges', async () => {
    expect((await h.api.get('/reports?from=2026-12&to=2026-01')).status).toBe(400);
    expect((await h.api.get('/reports?from=2026-13')).status).toBe(400);
  });
});

describe('exports', () => {
  it('produces an Excel workbook with the same figures', async () => {
    const res = await request(h.app)
      .get('/api/v1/reports/export?format=xlsx&from=2026-11&to=2026-12')
      .set('Authorization', OWNER)
      .buffer(true)
      .parse(binary);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toContain('v-finance-2026-11-to-2026-12.xlsx');
    const wb = new ExcelJS.Workbook();
    // exceljs types predate generic Buffers; the runtime value is a Node Buffer.
    await wb.xlsx.load(res.body as Parameters<typeof wb.xlsx.load>[0]);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Summary', 'Monthly', 'Expenses by category', 'Goals', 'Investments']);
    const monthly = wb.getWorksheet('Monthly')!;
    expect(monthly.getRow(3).getCell(1).value).toBe('December 2026');
    expect(monthly.getRow(3).getCell(2).value).toBe(130000);
    expect(monthly.getRow(3).getCell(8).value).toBe(59500);
  });

  it('produces a PDF', async () => {
    const res = await request(h.app)
      .get('/api/v1/reports/export?format=pdf&from=2026-11&to=2026-12')
      .set('Authorization', OWNER)
      .buffer(true)
      .parse(binary);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('rejects unknown formats and requires sign-in', async () => {
    expect((await h.api.get('/reports/export?format=csv')).status).toBe(400);
    expect((await request(h.app).get('/api/v1/reports/export?format=pdf')).status).toBe(401);
  });
});

describe('reminders', () => {
  it('lists system reminders, including the card with no due date and allocation day', async () => {
    const { body } = await h.api.get('/reminders');
    const titles = body.reminders.map((r: { title: string }) => r.title);
    expect(titles).toContain('Credit card bill');
    expect(titles).toContain('Monthly allocation');
    expect(body.reminders.find((r: { title: string }) => r.title === 'Credit card bill').status).toBe('undated');
    expect(body.reminders.find((r: { title: string }) => r.title === 'Monthly allocation').date).toBe('2027-01-21');
  });

  it('adds, repeats and deletes custom reminders', async () => {
    const created = await h.api.post('/reminders', { title: 'Renew car insurance', date: '2026-12-30', amountPaise: rupees(18_000) });
    expect(created.status).toBe(201);
    const { body } = await h.api.get('/reminders');
    expect(body.reminders.find((r: { title: string }) => r.title === 'Renew car insurance')).toMatchObject({ status: 'soon', date: '2026-12-30' });
    expect((await h.api.del(`/reminders/${created.body.id}`)).status).toBe(204);
    expect((await h.api.get('/reminders')).body.reminders.some((r: { title: string }) => r.title === 'Renew car insurance')).toBe(false);

    await h.api.post('/reminders', { title: 'School fees', date: '2026-11-05', repeatMonthly: true });
    const repeat = (await h.api.get('/reminders')).body.reminders.find((r: { title: string }) => r.title === 'School fees');
    expect(repeat.date).toBe('2027-01-05');
  });

  it('dismisses one occurrence of a system reminder', async () => {
    const before = (await h.api.get('/reminders')).body.reminders;
    const allocation = before.find((r: { title: string }) => r.title === 'Monthly allocation');
    expect((await h.api.post('/reminders/dismiss', { key: allocation.key })).status).toBe(204);
    expect((await h.api.post('/reminders/dismiss', { key: allocation.key })).status).toBe(204); // idempotent
    const after = (await h.api.get('/reminders')).body.reminders;
    expect(after.some((r: { key: string }) => r.key === allocation.key)).toBe(false);
  });
});

describe('dashboard net worth trend', () => {
  it('uses real month-end figures from the opening date on', async () => {
    const { body } = await h.api.get('/dashboard/summary');
    expect(body.summary.netWorthTrend.at(-1).netWorthPaise).toBe(rupees(6_48_392 - 1_200));
  });
});
