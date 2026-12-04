import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import istanbul from 'vite-plugin-istanbul';
import { fileURLToPath } from 'node:url';

// COVERAGE=1 builds an instrumented bundle for measuring what the browser tests exercise (npm run coverage:e2e)
const coverage = process.env.COVERAGE === '1';
const here = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  plugins: [
    react(),
    ...(coverage
      ? [
          istanbul({
            cwd: here,
            include: 'src/**',
            extension: ['.ts', '.tsx'],
            requireEnv: false,
            forceBuildInstrument: true,
          }),
        ]
      : []),
  ],
  server: { proxy: { '/api': 'http://localhost:8080' } },
  build: { outDir: coverage ? 'dist-coverage' : 'dist', sourcemap: true },
});
