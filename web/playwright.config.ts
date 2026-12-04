import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke tests against the built site, served the way production serves it: the Worker with
 * `web/dist` as its static assets (`wrangler dev`). Build first: `pnpm --filter web build`.
 */
const PORT = Number(process.env.E2E_PORT ?? 8788);

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off' },
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
  webServer: {
    // Its own state folder, so it never locks a `pnpm dev` running at the same time.
    command: `pnpm exec wrangler dev --port ${PORT} --persist-to .wrangler/e2e`,
    cwd: '../worker',
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
