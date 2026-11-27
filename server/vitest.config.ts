import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@vfin/source'] },
  ssr: { resolve: { conditions: ['@vfin/source'] } },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Integration tests start an in-memory MongoDB replica set (first run downloads mongod).
    hookTimeout: 180_000,
    testTimeout: 30_000,
    fileParallelism: false,
  },
});
