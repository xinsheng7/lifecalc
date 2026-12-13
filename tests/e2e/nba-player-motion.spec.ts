import { expect, test } from '@playwright/test';

test('respects reduced motion and keeps loading and reported stats accessible', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify([{ id: '1', name: 'Test Player' }])));
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/nba/players?*', async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('recent')) return route.fulfill({ json: { recent: { games: [], fetchedAt: '2026-10-31T12:00:00Z' } } });
    await gate;
    return route.fulfill({ json: { player: { id: '1', name: 'Test Player', season: '2026–27', games: '5', points: '22.4', team: 'Team', teamLogo: 'https://a.espncdn.com/i/teamlogos/nba/500/phi.png', fetchedAt: '2026-10-31T12:00:00Z' } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  const section = page.locator('.nba-players');
  await section.getByRole('button', { name: 'List', exact: true }).click();
  const loadingCells = section.locator('tbody td[aria-label="Loading stats"]');
  await expect(loadingCells).toHaveCount(6);
  await expect(loadingCells.first()).toHaveText('—');
  expect(await loadingCells.first().evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  release();
  const points = section.locator('tbody tr').first().locator('td').nth(1);
  await expect(points).toHaveText('22.4');
  await expect(points).toHaveAttribute('aria-label', '22.4');
  await expect(section.locator('.nba-player-team-logo')).toHaveAttribute('src', /a\.espncdn\.com/);
  await section.getByRole('button', { name: 'Grid', exact: true }).click();
  await expect(section.locator('.nba-player-card')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.classList.contains('nba-player-view-transition'))).toBe(false);
});
