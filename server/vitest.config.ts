import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@vfin/source'] },
  ssr: { resolve: { conditions: ['@vfin/source'] } },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
