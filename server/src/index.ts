import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { connectDatabase, databaseState, disconnectDatabase } from './db/connect.js';
import { createFirebaseVerifier } from './lib/firebase.js';
import { logger } from './lib/logger.js';
import { mongoDashboardService } from './services/dashboardService.js';
import { mongoUserService } from './services/userService.js';

async function main(): Promise<void> {
  const env = loadEnv();
  await connectDatabase(env.MONGODB_URI);

  const app = createApp({
    verifier: createFirebaseVerifier(env.FIREBASE_SERVICE_ACCOUNT_BASE64),
    users: mongoUserService,
    dashboard: mongoDashboardService,
    corsOrigins: env.CORS_ORIGINS,
    allowedUids: env.ALLOWED_FIREBASE_UIDS,
    databaseState,
  });

  const server = app.listen(env.PORT, () => {
    logger.info('V-Finance API listening', { port: env.PORT, env: env.NODE_ENV });
  });

  const shutdown = (signal: string) => {
    logger.info('Shutting down', { signal });
    server.close(() => {
      void disconnectDatabase().finally(() => process.exit(0));
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Failed to start server');
  process.exit(1);
});
