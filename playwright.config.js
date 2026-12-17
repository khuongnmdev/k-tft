// Smoke tests for the main pages. Runs twice: against `npm start` (server.js proxy) and
// against a plain static server (GitHub Pages mode, no /api). Uses the installed Edge, so no
// browser download is needed: `npm run test:smoke`.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: 1,
  reporter: [['list']],
  use: {
    channel: 'msedge',
    viewport: { width: 1366, height: 900 },
    locale: 'vi-VN',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'server', use: { baseURL: 'http://127.0.0.1:3121/' } },
    { name: 'static', use: { baseURL: 'http://127.0.0.1:3122/' } },
  ],
  webServer: [
    {
      command: 'node server.js',
      url: 'http://127.0.0.1:3121/',
      env: { PORT: '3121' },
      reuseExistingServer: false,
    },
    {
      command: 'node tests/static-server.mjs',
      url: 'http://127.0.0.1:3122/',
      env: { PORT: '3122' },
      reuseExistingServer: false,
    },
  ],
});
