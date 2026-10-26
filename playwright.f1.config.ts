import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testMatch: /f1.*\.spec\.ts/,
  workers: 2,
  use: { ...base.use, baseURL: 'http://127.0.0.1:3011' },
  webServer: {
    command: 'npm run dev -- --port 3011',
    url: 'http://127.0.0.1:3011',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
