import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';
import shared from './playwright.config';

// Exercise real SQLite without touching the user's local database or running app.
export default defineConfig({
  ...shared,
  testMatch: 'snapshots.spec.ts',
  testIgnore: [],
  workers: 1,
  use: { ...shared.use, baseURL: 'http://127.0.0.1:3012' },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --port 3012',
    url: 'http://127.0.0.1:3012',
    reuseExistingServer: false,
    timeout: 120_000,
    env: { LIFECALC_DB_PATH: resolve('work/snapshots-e2e.db') },
  },
});
