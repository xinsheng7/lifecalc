import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testMatch: /(?:scrolling|layout|finance-redesign|goals-redesign|parking-redesign|travel|home-dashboard|f1.*)\.spec\.ts/,
  // This persistence check belongs to the dedicated SQLite server/config.
  grepInvert: /CRUD persists provenance/,
  workers: 2,
  // Playwright normally hides scrollbar chrome in headless Chromium. Keep it
  // rendered so screenshots can expose Windows/Opera-style classic gutters.
  use: { ...base.use, baseURL: 'http://127.0.0.1:3011', launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } },
  webServer: { command: 'npm run dev -- --port 3011', url: 'http://127.0.0.1:3011', reuseExistingServer: true, timeout: 120_000 },
});
