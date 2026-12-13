import { expect, test } from '@playwright/test';
import type { NbaGame, NbaSnapshot } from '../../src/types/nba';

test('searches a followed team’s published season matchups', async ({ page }) => {
  const now = Date.now();
  const game: NbaGame = { id: '123', date: new Date(now + 40 * 86400_000).toISOString(), timeConfirmed: true, state: 'pre', status: 'Scheduled', statusCode: 'STATUS_SCHEDULED', seasonType: 'regular', home: { id: '13', name: 'Los Angeles Lakers', abbreviation: 'LAL' }, away: { id: '9', name: 'Golden State Warriors', abbreviation: 'GSW' } };
  const snapshot: NbaSnapshot = { version: 1, source: 'ESPN', fetchedAt: new Date(now).toISOString(), refreshAt: new Date(now + 300_000).toISOString(), windowStart: new Date(now - 86400_000).toISOString(), windowEnd: new Date(now + 180 * 86400_000).toISOString(), cached: false, currentPhase: 'regular', coverage: 'season', seasonInfo: { name: '2026–27', start: new Date(now - 86400_000).toISOString(), end: new Date(now + 180 * 86400_000).toISOString() }, games: [game] };
  let seasonRequests = 0;
  await page.route('**/api/nba?*', route => { seasonRequests++; return route.fulfill({ json: snapshot }); });
  await page.route('**/api/nba', route => route.fulfill({ json: { ...snapshot, coverage: '30' } }));
  await page.goto('/nba');
  expect(seasonRequests).toBe(0);
  const trigger = page.getByRole('button', { name: 'Find a matchup' });
  await trigger.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Find a matchup' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close details' })).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await dialog.getByLabel('My team', { exact: true }).selectOption('13');
  await dialog.getByLabel('Opponent', { exact: true }).fill('GSW');
  await expect(dialog.getByText('1 upcoming or live matchup found.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Open Golden State Warriors at Los Angeles Lakers' }).click();
  const overview = page.getByRole('dialog', { name: 'Game overview' });
  await expect(overview).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(overview).toBeHidden();
  await expect(dialog.getByLabel('Opponent', { exact: true })).toHaveValue('GSW');
  await dialog.getByLabel('Opponent', { exact: true }).fill('Celtics');
  await expect(dialog.getByText('No upcoming matchup found', { exact: false })).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expect(dialog.getByLabel('Opponent', { exact: true })).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
