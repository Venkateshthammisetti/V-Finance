import { istDateKey, monthKeyOfDate } from '@vfin/shared';
import {
  accountInputSchema,
  accountUpdateSchema,
  idempotencyKey,
  transactionInputSchema,
  transactionListQuerySchema,
} from '@vfin/shared/schemas';
import { type RequestHandler, Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { currentUser } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { User } from '../models/User.js';
import {
  createAccount,
  getSetupState,
  listAccountsAndCards,
  updateAccount,
} from '../services/accountService.js';
import { getIncomeForMonth } from '../services/dashboardService.js';
import { describeSeed, importOpeningProfile } from '../services/seedService.js';
import { planningRouter } from './planning.js';
import { portfolioRouter } from './portfolio.js';
import { reportsRouter } from './reports.js';
import {
  createTransaction,
  deleteTransaction,
  listTransactions,
  updateTransaction,
} from '../services/transactionService.js';

const idParam = z.object({ id: z.string().refine((v) => Types.ObjectId.isValid(v) && /^[a-f0-9]{24}$/.test(v)) });

/** Finance routes need the opening figures in place; balances are meaningless without them. */
const requireImported: RequestHandler = async (req, _res, next) => {
  const user = await User.findById(currentUser(req).id, { seededAt: 1 }).lean();
  if (!user?.seededAt) {
    throw new HttpError(409, 'not_imported', 'Import your opening figures first');
  }
  next();
};

function parseId(params: unknown): string {
  const parsed = idParam.safeParse(params);
  if (!parsed.success) throw new HttpError(404, 'not_found', 'Not found');
  return parsed.data.id;
}

export function financeRouter(now: () => Date): Router {
  const router = Router();

  router.get('/setup', async (req, res) => {
    const state = await getSetupState(currentUser(req).id);
    res.json({ ...state, preview: state.seeded ? null : describeSeed(), today: istDateKey(now()) });
  });

  router.post('/setup/import', async (req, res) => {
    await importOpeningProfile(currentUser(req).id, now());
    res.status(201).json(await getSetupState(currentUser(req).id));
  });

  router.use(
    ['/accounts', '/transactions', '/income', '/budget', '/goals', '/contributions', '/allocation', '/cards', '/investments', '/tax', '/reports', '/reminders'],
    requireImported,
  );

  router.get('/accounts', async (req, res) => {
    res.json(await listAccountsAndCards(currentUser(req).id));
  });

  router.post('/accounts', async (req, res) => {
    const input = accountInputSchema.parse(req.body);
    const id = await createAccount(currentUser(req).id, input);
    res.status(201).json({ id });
  });

  router.patch('/accounts/:id', async (req, res) => {
    const id = parseId(req.params);
    await updateAccount(currentUser(req).id, id, accountUpdateSchema.parse(req.body));
    res.status(204).end();
  });

  router.get('/transactions', async (req, res) => {
    const query = transactionListQuerySchema.parse(req.query);
    res.json({ transactions: await listTransactions(currentUser(req).id, query) });
  });

  router.post('/transactions', async (req, res) => {
    const key = idempotencyKey.safeParse(req.get('Idempotency-Key'));
    if (!key.success) {
      throw new HttpError(400, 'idempotency_key_required', 'Send a unique Idempotency-Key header with every new transaction');
    }
    const input = transactionInputSchema.parse(req.body);
    const { transaction, replayed } = await createTransaction(currentUser(req).id, input, key.data);
    if (replayed) res.set('Idempotent-Replayed', 'true');
    res.status(replayed ? 200 : 201).json({ transaction });
  });

  router.put('/transactions/:id', async (req, res) => {
    const id = parseId(req.params);
    const input = transactionInputSchema.parse(req.body);
    res.json({ transaction: await updateTransaction(currentUser(req).id, id, input) });
  });

  router.delete('/transactions/:id', async (req, res) => {
    await deleteTransaction(currentUser(req).id, parseId(req.params));
    res.status(204).end();
  });

  router.get('/income', async (req, res) => {
    const { month } = z
      .object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() })
      .parse(req.query);
    const monthKey = month ?? monthKeyOfDate(istDateKey(now()));
    res.json(await getIncomeForMonth(currentUser(req).id, monthKey, now()));
  });

  router.use(planningRouter(now));
  router.use(portfolioRouter(now));
  router.use(reportsRouter(now));

  return router;
}
