import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // dist/.vite/manifest.json lists each page's files for the service worker (scripts/service-worker.mjs).
  build: { manifest: true },
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    // The worker (wrangler dev) serves /api on 8787 (or API_PORT), WebSockets included.
    proxy: { '/api': { target: `http://localhost:${process.env.API_PORT ?? 8787}`, ws: true } },
  },
});
