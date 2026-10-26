import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e', testMatch: 'lists.spec.ts', reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3102', channel: 'chrome', trace: 'retain-on-failure' },
  projects: [{ name: 'desktop-chrome', use: { ...devices['Desktop Chrome'] } }],
  webServer: { command: 'npm run dev -- --host 0.0.0.0 --port 3102', url: 'http://127.0.0.1:3102', reuseExistingServer: true, timeout: 120000, env: { LIFECALC_DB_PATH: 'tmp/lists-test.db' } }
});


