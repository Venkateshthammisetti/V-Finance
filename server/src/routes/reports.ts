import { type YearMonth, addMonths, parseYearMonthKey, toISTDate } from '@vfin/shared';
import { dateKey } from '@vfin/shared/schemas';
import { type Request, Router } from 'express';
import { z } from 'zod';
import { currentUser } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import {
  createReminder,
  deleteReminder,
  dismissReminder,
  getReport,
  listReminders,
  reportToPdf,
  reportToXlsx,
} from '../services/reportService.js';

const monthKey = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');
const rangeQuery = z.object({ from: monthKey.optional(), to: monthKey.optional() });

/** Defaults to the last six months, ending this month. */
function parseRange(req: Request, now: Date): { from: YearMonth; to: YearMonth } {
  const q = rangeQuery.parse(req.query);
  const today = toISTDate(now);
  const to = q.to ? parseYearMonthKey(q.to) : { year: today.year, month: today.month };
  const from = q.from ? parseYearMonthKey(q.from) : addMonths(to, -5);
  return { from, to };
}

const reminderInput = z.object({
  title: z.string().trim().min(1, 'Enter a title').max(120),
  date: dateKey,
  amountPaise: z.number().int().min(0).max(1_000_00_00_000_00).nullable().default(null),
  repeatMonthly: z.boolean().default(false),
  notes: z.string().trim().max(500).default(''),
});

export function reportsRouter(now: () => Date): Router {
  const router = Router();

  router.get('/reports', async (req, res) => {
    const { from, to } = parseRange(req, now());
    res.json(await getReport(currentUser(req).id, from, to, now()));
  });

  router.get('/reports/export', async (req, res) => {
    const { format } = z.object({ format: z.enum(['xlsx', 'pdf']) }).parse({ format: req.query.format });
    const { from, to } = parseRange(req, now());
    const report = await getReport(currentUser(req).id, from, to, now());
    const name = `v-finance-${report.from}-to-${report.to}.${format}`;
    const body = format === 'xlsx' ? await reportToXlsx(report) : await reportToPdf(report);
    res
      .status(200)
      .set({
        'Content-Type':
          format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf',
        'Content-Disposition': `attachment; filename="${name}"`,
        'Content-Length': String(body.length),
      })
      .send(body);
  });

  router.get('/reminders', async (req, res) => {
    res.json({ reminders: await listReminders(currentUser(req).id, now()) });
  });

  router.post('/reminders', async (req, res) => {
    res.status(201).json({ id: await createReminder(currentUser(req).id, reminderInput.parse(req.body)) });
  });

  router.delete('/reminders/:reminderId', async (req, res) => {
    const id = z.string().regex(/^[a-f0-9]{24}$/).safeParse(req.params.reminderId);
    if (!id.success) throw new HttpError(404, 'not_found', 'Reminder not found');
    await deleteReminder(currentUser(req).id, id.data);
    res.status(204).end();
  });

  router.post('/reminders/dismiss', async (req, res) => {
    const { key } = z.object({ key: z.string().min(3).max(120).regex(/^[\w:.@-]+$/) }).parse(req.body);
    await dismissReminder(currentUser(req).id, key);
    res.status(204).end();
  });

  return router;
}
