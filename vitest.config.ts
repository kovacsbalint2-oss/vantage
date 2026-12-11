import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  // tests run against the TypeScript sources of the shared package, so coverage maps to them
  resolve: {
    alias: [
      {
        find: '@vantage/shared/schema',
        replacement: fileURLToPath(new URL('./shared/src/schema.ts', import.meta.url)),
      },
      { find: '@vantage/shared', replacement: fileURLToPath(new URL('./shared/src/index.ts', import.meta.url)) },
    ],
  },
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['shared/src/**', 'server/src/**', 'web/src/**'],
      reporter: ['text-summary', 'text'],
    },
  },
});
