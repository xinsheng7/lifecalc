import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testMatch: '**/finance*.spec.ts',
  use: { ...base.use, baseURL: 'http://127.0.0.1:3013' },
  webServer: { ...base.webServer, command: 'npm run dev -- --port 3013', url: 'http://127.0.0.1:3013', reuseExistingServer: true },
});
