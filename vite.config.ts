import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import hosting from './vercel.json' with { type: 'json' };

// The preview server sends the production headers, so the browser tests run under the real
// content security policy. Only the upgrade to HTTPS is left out: the preview has no TLS.
const productionHeaders = Object.fromEntries(
  hosting.headers
    .filter(({ source }) => source === '/(.*)')
    .flatMap(({ headers }) => headers)
    .map(({ key, value }) => [key, value.replace('; upgrade-insecure-requests', '')]),
);

export default defineConfig({
  appType: 'spa',
  plugins: [react()],
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 5000,
  },
  preview: {
    headers: productionHeaders,
  },
  optimizeDeps: {
    exclude: ['@duckdb/duckdb-wasm'],
  },
});
