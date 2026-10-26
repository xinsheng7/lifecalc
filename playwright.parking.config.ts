import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';
import shared from './playwright.config';

export default defineConfig({
  ...shared,
  testMatch: 'parking-redesign.spec.ts',
  testIgnore: [],
  workers: 1,
  use: { ...shared.use, baseURL: 'http://127.0.0.1:3013', timezoneId: 'Asia/Kuala_Lumpur' },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --port 3013',
    url: 'http://127.0.0.1:3013',
    reuseExistingServer: true,
    timeout: 120_000,
    env: { LIFECALC_DB_PATH: resolve('work/parking-preview.db') },
  },
});

