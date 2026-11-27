import { type RequestHandler } from 'express';
import { logger } from '../lib/logger.js';

/** Logs method, route path, status and duration only — no query strings, bodies or headers. */
export const requestLog: RequestHandler = (req, res, next) => {
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    logger.info('request', {
      method: req.method,
      path: req.baseUrl + (req.route?.path ?? req.path),
      status: res.statusCode,
      ms: Number((process.hrtime.bigint() - started) / 1_000_000n),
    });
  });
  next();
};
