import { expect, test } from './football-test';
import { FOOTBALL_COMPETITIONS } from '../../src/data/footballCompetitions';
import type { FootballMatch, FootballSnapshot } from '../../src/types/football';

const now = Date.parse('2026-10-12T07:40Z');
const win: FootballMatch = { id: 'esp.1:win', competition: 'esp.1', date: '2026-10-11T16:30Z', timeConfirmed: true, verification: 'reported', state: 'post', status: 'Full-time',
  home: { id: '244', name: 'Real Betis', score: '5' }, away: { id: '97', name: 'Osasuna', score: '2' }, venue: 'Estadio Benito Villamarín', stage: 'League Phase', link: 'https://www.espn.com/soccer/match/_/gameId/123456' };
const draw: FootballMatch = { ...win, id: 'esp.1:draw', date: '2026-10-11T03:00Z', home: { id: '84', name: 'Racing Santander', score: '2' }, away: { id: '94', name: 'Valencia', score: '2' } };
const next: FootballMatch = { ...win, id: 'esp.1:next', state: 'pre', status: 'Upcoming', date: '2026-10-12T19:00Z', home: { id: '86', name: 'Real Madrid' }, away: { id: '83', name: 'Barcelona' } };
const penalty: FootballMatch = { ...win, id: 'esp.1:penalty', date: '2026-10-10T03:00Z', home: { ...win.home, score: '1', penalties: '3' }, away: { ...win.away, score: '1', penalties: '4' } };
const payload: FootballSnapshot = { source: 'ESPN', checkedAt: new Date(now).toISOString(), windowStart: '2026-10-04T16:00Z', windowEnd: '2026-11-11T16:00Z', competitions: FOOTBALL_COMPETITIONS.map(item => ({
  id: item.id, fetchedAt: new Date(now).toISOString(), validation: 'passed', cached: true, stale: false, matches: item.id === 'esp.1' ? [win, draw, next, penalty] : [],
})) };

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: now });
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  const entries: Record<string, string | null> = {};
  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: Object.keys(entries).length } });
    if (path.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, change] of Object.entries(changes)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.route('**/api/football', route => route.fulfill({ json: payload }));
});

test('match overview leads with the result, hides provenance and provides clear follow and external actions', async ({ page }, testInfo) => {
  await page.goto('/football');
  await page.locator('[data-match-id="esp.1:win"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Real Betis won 5–2' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'ⓘ What is La Liga?' })).toBeVisible();
  await expect(dialog.locator('.football-overview-data')).not.toHaveAttribute('open');
  await expect(dialog.locator('.football-overview-data p').first()).not.toBeVisible();
  await expect(dialog.locator('.football-overview-location')).toContainText('Today 12:30 am');
  await expect(dialog.locator('.football-overview-location')).toContainText('· After midnight');
  await expect(dialog.getByRole('img', { name: 'Late night' })).toHaveCount(0);
  await expect(dialog.locator('.football-overview-score .football-night')).toHaveCount(0);
  await expect(dialog.locator('.football-context').last()).toHaveText('Updated 3:40 pm · ESPN');
  const saved = page.waitForResponse(response => response.url().endsWith('/api/storage/batch') && response.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Follow Real Betis', exact: true }).click();
  await saved;
  await page.reload();
  await page.locator('[data-match-id="esp.1:win"]').click();
  await expect(dialog.getByRole('button', { name: 'Unfollow Real Betis', exact: true })).toHaveText('★Following Real Betis');
  await expect(dialog.getByRole('button', { name: 'Unfollow Real Betis', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.setViewportSize({ width: 390, height: 900 });
  await dialog.screenshot({ path: testInfo.outputPath('match-following-390.png'), scale: 'css' });
  await dialog.getByRole('button', { name: 'Unfollow Real Betis', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Follow Real Betis', exact: true })).toHaveAttribute('aria-pressed', 'false');
  const external = dialog.getByRole('link', { name: 'See full stats on ESPN ↗' });
  await expect(external).toHaveAttribute('target', '_blank');
  await expect(external).toHaveAttribute('href', win.link!);
  await expect(external).not.toHaveClass(/football-button/);
  expect(await dialog.locator('.football-overview-result h3').evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeLessThan(await dialog.locator('.football-score').first().evaluate(element => parseFloat(getComputedStyle(element).fontSize)));
  await expect(dialog).toContainText('You’ll leave this site.');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await dialog.screenshot({ path: testInfo.outputPath(`match-overview-${width}.png`), scale: 'css' });
  }
  await dialog.locator('.football-overview-data summary').click();
  await expect(dialog.locator('.football-overview-data p').first()).toBeVisible();
  await expect(dialog.locator('.football-overview-data')).toContainText('Validation: passed');
  await expect(dialog.locator('.football-overview-data')).toContainText('League Phase');
  await dialog.locator('.football-overview-data summary').click();
  await dialog.getByRole('button', { name: 'ⓘ What is La Liga?' }).click();
  await expect(dialog.getByRole('heading', { name: 'La Liga', exact: true })).toBeVisible();
  await expect(dialog).toContainText('Spain’s top club league');
});

test('draw, penalty and scheduled details have truthful summaries and existing following states', async ({ page }) => {
  await page.goto('/football');
  await page.locator('[data-match-id="esp.1:draw"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Draw 2–2' })).toBeVisible();
  await expect(dialog.locator('[data-result="Draw"]')).toBeVisible();
  await expect(dialog.locator('.football-team-winner, .football-team-loser')).toHaveCount(0);
  await dialog.press('Escape');
  await page.getByRole('button', { name: 'View all Recent results', exact: true }).click();
  await dialog.locator('[data-match-id="esp.1:penalty"]').click();
  await expect(dialog.getByRole('heading', { name: 'Osasuna won on penalties' })).toBeVisible();
  await expect(dialog).toContainText('Penalties: 3–4');
  await expect(dialog.locator('.football-team-winner .football-team-name')).toHaveText('Osasuna');
  await dialog.press('Escape');
  await page.locator('[data-match-id="esp.1:next"]').click();
  await expect(dialog.locator('.football-score, .football-overview-result')).toHaveCount(0);
  await expect(dialog.locator('.football-overview-location')).toContainText('Tomorrow 3:00 am');
  await expect(dialog.getByRole('button', { name: 'Unfollow Real Madrid', exact: true })).toContainText('Following Real Madrid');
});
