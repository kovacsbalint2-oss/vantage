import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Browser-only sandbox: the server's routes and store run in the page (src/demo). npm run build:demo -w web
const shim = (n: string) => fileURLToPath(new URL(`./src/demo/shims/${n}.ts`, import.meta.url));
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      'node:fs': shim('fs'),
      'node:path': shim('path'),
      'node:crypto': shim('crypto'),
      'node:zlib': shim('zlib'),
    },
  },
  build: {
    assetsInlineLimit: 200000,
    outDir: 'dist-demo',
    rollupOptions: { input: 'demo.html', output: { inlineDynamicImports: true } },
    sourcemap: false,
  },
});
