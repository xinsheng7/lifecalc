import { expect, test } from '@playwright/test';

test('follow, refresh and remove NBA players on responsive layouts', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('nba-test-initialized')) { localStorage.setItem('lifecalc.nba.favoritePlayers.v2', '[]'); sessionStorage.setItem('nba-test-initialized', 'yes'); } });
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url());
    return route.fulfill({ json: url.searchParams.has('q') ? { players: [{ id: '1966', name: 'LeBron James' }] } : { player: { id: '1966', name: 'LeBron James', team: 'Los Angeles Lakers', season: '2026–27', games: '5', points: '25.4', rebounds: '7.2', assists: '6.1', fetchedAt: '2026-10-30T12:00:00Z' } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  await page.getByRole('button', { name: 'Edit my players' }).click();
  await page.getByRole('searchbox', { name: 'Find a player' }).fill('LeBron');
  await page.getByRole('button', { name: 'Follow', exact: true }).click();
  await page.getByRole('button', { name: 'Close details' }).click();
  const card = page.locator('.nba-player-card');
  await expect(card).toContainText('25.4');
  await expect(page.locator('.nba-players-meta')).toContainText('2026–27');
  await expect(card.getByRole('link', { name: 'ESPN Stats ↗' })).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expect(card.getByText('RPG', { exact: true })).toBeVisible();
  }
  await page.reload();
  await page.getByRole('tab', { name: 'My Players' }).click();
  await expect(card).toContainText('25.4');
  await page.getByRole('button', { name: 'Edit my players' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).first().click();
  await page.getByRole('button', { name: 'Close details' }).click();
  await expect(page.getByRole('button', { name: 'Add a player to follow' })).toBeVisible();
});

test('grid player details stay readable with jersey numbers and long team names', async ({ page }) => {
  const players = [
    { id: '1', name: 'Stephen Curry', team: 'Golden State Warriors', teamShortName: 'Warriors', teamAbbreviation: 'GS', jersey: '30' },
    { id: '2', name: 'Luka Dončić', team: 'Los Angeles Lakers', teamShortName: 'Lakers', teamAbbreviation: 'LAL', jersey: '77' },
    { id: '3', name: 'Shai Gilgeous-Alexander', team: 'Oklahoma City Thunder', teamShortName: 'Thunder', teamAbbreviation: 'OKC', jersey: '2' },
    { id: '4', name: 'Player Four', team: 'Portland Trail Blazers', teamShortName: 'Trail Blazers', teamAbbreviation: 'POR', jersey: '00' },
    { id: '5', name: 'Saved Player', team: 'Golden State Warriors', teamAbbreviation: 'GS', jersey: '0' },
  ];
  await page.addInitScript(ids => localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify(ids)), players.map(({ id, name }) => ({ id, name })));
  await page.route('https://a.espncdn.com/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="7" fill="#758b9a" /></svg>' }));
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('recent')) return route.fulfill({ json: { recent: { games: [], fetchedAt: '2026-10-31T12:00:00Z' } } });
    const player = players.find(item => item.id === url.searchParams.get('id'));
    return route.fulfill({ json: { player: { ...player, ...(player?.id === '5' ? {} : { teamLogo: 'https://a.espncdn.com/teams/logo.svg' }), position: 'G', season: '2026–27', games: '5', points: '25.4', rebounds: '7.2', assists: '6.1', fetchedAt: '2026-10-31T12:00:00Z' } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  const cards = page.locator('.nba-player-card');
  await expect(cards).toHaveCount(players.length);
  await expect(cards.nth(2).locator('.nba-player-identity > div > span')).toHaveText('#2 · Thunder · G');
  await expect(cards.nth(2).locator('.nba-player-identity > div > span')).toHaveAttribute('title', '#2 · Oklahoma City Thunder · G');
  await expect(cards.nth(4).locator('.nba-player-identity > div > span')).toHaveText('#0 · GS · G');
  await expect(cards.locator('.nba-player-identity .nba-player-team-logo')).toHaveCount(4);
  await expect(cards.nth(2).locator('.nba-player-team-logo')).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const detail of await cards.locator('.nba-player-identity > div > span').all()) {
      expect(await detail.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await detail.evaluate(el => { const range = document.createRange(); range.selectNodeContents(el.lastChild!); return range.getClientRects().length; })).toBe(1);
    }
  }
});
