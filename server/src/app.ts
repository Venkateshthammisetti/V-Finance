import cors from 'cors';
import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { type TokenVerifier } from './lib/firebase.js';
import { currentUser, requireAuth } from './middleware/auth.js';
import { HttpError, errorHandler, notFound } from './middleware/errors.js';
import { requestLog } from './middleware/requestLog.js';
import { financeRouter } from './routes/finance.js';
import { type DashboardService } from './services/dashboardService.js';
import { type UserService } from './services/userService.js';

export interface AppDeps {
  verifier: TokenVerifier;
  users: UserService;
  dashboard: DashboardService;
  corsOrigins: readonly string[];
  allowedUids: readonly string[];
  databaseState: () => string;
  /** Requests per 15 minutes per IP on /api. */
  rateLimitPerWindow?: number;
  now?: () => Date;
  /** Mount the MongoDB-backed finance routes (default true). */
  financeRoutes?: boolean;
}

export function createApp(deps: AppDeps): express.Express {
  const now = deps.now ?? (() => new Date());
  const app = express();

  app.disable('x-powered-by');
  // Render (and most PaaS) sit behind one proxy hop; needed for correct client IPs in rate limiting.
  app.set('trust proxy', 1);

  app.use(helmet());
  const allowedOrigins = new Set(deps.corsOrigins);
  app.use(
    cors({
      origin(origin, callback) {
        // Non-browser clients send no Origin; browsers must match the allowlist exactly.
        if (!origin || allowedOrigins.has(origin)) callback(null, true);
        else callback(new HttpError(403, 'origin_not_allowed', 'Origin not allowed'));
      },
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
      exposedHeaders: ['Idempotent-Replayed'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(requestLog);

  app.get('/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ status: 'ok', database: deps.databaseState() });
  });

  const api = Router();
  api.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: deps.rateLimitPerWindow ?? 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) =>
        next(new HttpError(429, 'rate_limited', 'Too many requests. Try again in a few minutes')),
    }),
  );
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(requireAuth({ verifier: deps.verifier, users: deps.users, allowedUids: deps.allowedUids }));

  api.get('/me', (req, res) => {
    res.json({ user: currentUser(req) });
  });

  api.get('/dashboard/summary', async (req, res) => {
    const user = currentUser(req);
    const summary = await deps.dashboard.getSummary(user.id, now());
    res.json({ summary, imported: summary !== null });
  });

  if (deps.financeRoutes !== false) api.use(financeRouter(now));

  app.use('/api/v1', api);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
