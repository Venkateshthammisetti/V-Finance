import {
  creditCardInputSchema,
  investmentInputSchema,
  investmentUpdateSchema,
  newCreditCardSchema,
  taxSettingsSchema,
  valuationInputSchema,
} from '@vfin/shared/schemas';
import { type Request, Router } from 'express';
import { z } from 'zod';
import { currentUser } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import {
  createCard,
  createInvestment,
  getTaxSummary,
  investmentSummary,
  listCards,
  revalueInvestment,
  updateCard,
  updateInvestment,
  updateTaxSettings,
} from '../services/portfolioService.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);

function param(req: Request, name: string): string {
  const parsed = id.safeParse(req.params[name]);
  if (!parsed.success) throw new HttpError(404, 'not_found', 'Not found');
  return parsed.data;
}

/** Credit cards, investments and tax. Mounted after the opening-figures check. */
export function portfolioRouter(now: () => Date): Router {
  const router = Router();

  router.get('/cards', async (req, res) => {
    res.json({ cards: await listCards(currentUser(req).id, now()) });
  });

  router.post('/cards', async (req, res) => {
    res.status(201).json({ id: await createCard(currentUser(req).id, newCreditCardSchema.parse(req.body)) });
  });

  router.put('/cards/:cardId', async (req, res) => {
    await updateCard(currentUser(req).id, param(req, 'cardId'), creditCardInputSchema.parse(req.body));
    res.status(204).end();
  });

  router.get('/investments', async (req, res) => {
    res.json(await investmentSummary(currentUser(req).id));
  });

  router.post('/investments', async (req, res) => {
    res.status(201).json({ id: await createInvestment(currentUser(req).id, investmentInputSchema.parse(req.body)) });
  });

  router.patch('/investments/:investmentId', async (req, res) => {
    await updateInvestment(currentUser(req).id, param(req, 'investmentId'), investmentUpdateSchema.parse(req.body));
    res.status(204).end();
  });

  router.post('/investments/:investmentId/valuations', async (req, res) => {
    await revalueInvestment(currentUser(req).id, param(req, 'investmentId'), valuationInputSchema.parse(req.body));
    res.status(201).end();
  });

  router.get('/tax', async (req, res) => {
    res.json(await getTaxSummary(currentUser(req).id, now()));
  });

  router.put('/tax/settings', async (req, res) => {
    await updateTaxSettings(currentUser(req).id, taxSettingsSchema.parse(req.body));
    res.status(204).end();
  });

  return router;
}
