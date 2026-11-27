import { istDateKey, monthKeyOfDate } from '@vfin/shared';
import {
  allocationConfirmSchema,
  budgetUpdateSchema,
  contributionInputSchema,
  goalInputSchema,
  idempotencyKey,
} from '@vfin/shared/schemas';
import { type Request, Router } from 'express';
import { z } from 'zod';
import { currentUser } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import {
  addContribution,
  confirmAllocation,
  createGoal,
  deleteContribution,
  getAllocation,
  getBudgetLines,
  listGoals,
  undoAllocation,
  updateBudget,
  updateGoal,
} from '../services/planningService.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);

function param(req: Request, name: string): string {
  const parsed = id.safeParse(req.params[name]);
  if (!parsed.success) throw new HttpError(404, 'not_found', 'Not found');
  return parsed.data;
}

function requireKey(req: Request): string {
  const key = idempotencyKey.safeParse(req.get('Idempotency-Key'));
  if (!key.success) throw new HttpError(400, 'idempotency_key_required', 'Send a unique Idempotency-Key header with this request');
  return key.data;
}

/** Mounted after the opening-figures check. */
export function planningRouter(now: () => Date): Router {
  const router = Router();

  router.get('/budget', async (req, res) => {
    res.json({ lines: await getBudgetLines(currentUser(req).id) });
  });

  router.put('/budget', async (req, res) => {
    res.json({ lines: await updateBudget(currentUser(req).id, budgetUpdateSchema.parse(req.body)) });
  });

  router.get('/goals', async (req, res) => {
    res.json({ goals: await listGoals(currentUser(req).id, now()) });
  });

  router.post('/goals', async (req, res) => {
    res.status(201).json({ id: await createGoal(currentUser(req).id, goalInputSchema.parse(req.body)) });
  });

  router.put('/goals/:goalId', async (req, res) => {
    await updateGoal(currentUser(req).id, param(req, 'goalId'), goalInputSchema.parse(req.body));
    res.status(204).end();
  });

  router.post('/goals/:goalId/contributions', async (req, res) => {
    const key = requireKey(req);
    const result = await addContribution(currentUser(req).id, param(req, 'goalId'), contributionInputSchema.parse(req.body), key);
    if (result.replayed) res.set('Idempotent-Replayed', 'true');
    res.status(result.replayed ? 200 : 201).json({ id: result.id });
  });

  router.delete('/contributions/:contributionId', async (req, res) => {
    await deleteContribution(currentUser(req).id, param(req, 'contributionId'));
    res.status(204).end();
  });

  router.get('/allocation', async (req, res) => {
    const { month } = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() }).parse(req.query);
    res.json(await getAllocation(currentUser(req).id, month ?? monthKeyOfDate(istDateKey(now())), now()));
  });

  router.post('/allocation/confirm', async (req, res) => {
    const key = requireKey(req);
    const result = await confirmAllocation(currentUser(req).id, allocationConfirmSchema.parse(req.body), key, now());
    if (result.replayed) res.set('Idempotent-Replayed', 'true');
    res.status(result.replayed ? 200 : 201).json(result);
  });

  router.delete('/allocation/:allocationId', async (req, res) => {
    await undoAllocation(currentUser(req).id, param(req, 'allocationId'));
    res.status(204).end();
  });

  return router;
}
