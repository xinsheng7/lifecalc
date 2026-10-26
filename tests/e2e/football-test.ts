import { test as base, expect } from '@playwright/test';

// Existing match tests isolate the new endpoint as well as schedules/storage.
export const test = base.extend<{ standingsIsolation: void }>({
  standingsIsolation: [async ({ page }, use) => {
    await page.route('**/api/football/players?**', route => route.fulfill({ json: { source: 'ESPN', players: [], unavailable: [] } }));
    await page.route('**/api/football/standings**', route => route.fulfill({ json: {
      source: 'ESPN', competition: new URL(route.request().url()).searchParams.get('league'), fetchedAt: '2026-10-12T07:40Z', season: '2026–27', rows: [], matches: [], rounds: [], knockoutStarted: false,
    } }));
    await use();
  }, { auto: true }],
});
export { expect };
