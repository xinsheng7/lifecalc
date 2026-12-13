import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';
import base from './playwright.config';
export default defineConfig({
  ...base, workers: 1, fullyParallel: false,
  testMatch: '**/transaction-ledger.spec.ts',
  use: { ...base.use, baseURL: 'http://127.0.0.1:3019' },
  webServer: { ...base.webServer, command: 'npm run dev -- --port 3019', url: 'http://127.0.0.1:3019', reuseExistingServer: false, env: { LIFECALC_DB_PATH: resolve('tmp', `finance-ledger-e2e-${Date.now()}.db`) } },
});
