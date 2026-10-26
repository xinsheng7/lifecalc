import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testMatch: '**/football*.spec.ts',
  use: { ...base.use, baseURL: 'http://127.0.0.1:3012' },
  webServer: { ...base.webServer, command: 'npm run dev -- --port 3012', url: 'http://127.0.0.1:3012', reuseExistingServer: true },
});
