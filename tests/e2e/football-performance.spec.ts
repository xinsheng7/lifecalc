import { expect, test } from './football-test';
import { FOOTBALL_COMPETITIONS } from '../../src/data/footballCompetitions';
import type { FootballSnapshot } from '../../src/types/football';

test('opening match details stays responsive with a full schedule', async ({ page }, testInfo) => {
  const now = Date.now();
  const snapshot: FootballSnapshot = {
    source: 'ESPN', checkedAt: new Date(now).toISOString(),
    windowStart: new Date(now - 7 * 86400_000).toISOString(), windowEnd: new Date(now + 30 * 86400_000).toISOString(),
    competitions: FOOTBALL_COMPETITIONS.map((competition, league) => ({
      id: competition.id, fetchedAt: new Date(now).toISOString(), validation: 'passed', cached: false, stale: false,
      matches: Array.from({ length: 48 }, (_, index) => ({
        id: `${competition.id}:${league * 100 + index}`, competition: competition.id,
        date: new Date(now + (index + 1) * 3600_000).toISOString(), timeConfirmed: true,
        verification: 'reported', state: 'pre', status: 'Upcoming',
        home: { id: league === 1 ? '86' : '10', name: league === 1 ? 'Real Madrid' : 'Home team' },
        away: { id: '11', name: 'Away team' },
      })),
    })),
  };
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  await page.route('**/api/storage/**', route => route.fulfill({ json: { initialized: true, keyCount: 0, found: false, value: null } }));
  await page.route('**/api/football', route => route.fulfill({ json: snapshot }));
  await page.goto('/football');
  await expect(page.locator('.football-my-matches .football-match').first()).toBeVisible();
  const timings: number[] = [];
  for (let index = 0; index < 5; index++) {
    timings.push(await page.evaluate(async () => {
      const start = performance.now();
      (document.querySelector('.football-my-matches .football-match') as HTMLButtonElement).click();
      await new Promise<void>(resolve => {
        const check = () => {
          if (document.querySelector('dialog[open] .football-match-overview')) requestAnimationFrame(() => resolve());
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      });
      return performance.now() - start;
    }));
    await page.getByRole('dialog').getByRole('button', { name: 'Close details' }).click();
  }
  const median = [...timings].sort((a, b) => a - b)[2];
  console.log(`480-match click-to-paint: ${JSON.stringify(timings.map(value => Math.round(value)))} ms; median ${Math.round(median)} ms`);
  await testInfo.attach('click-to-paint', { body: JSON.stringify({ matches: 480, timings, median }), contentType: 'application/json' });
  expect(median).toBeLessThan(250);
});
