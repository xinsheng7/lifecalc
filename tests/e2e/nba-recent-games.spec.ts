import { expect, test } from '@playwright/test';

test('shows the latest five team games with points, unknowns and accessible match details', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify([{ id: '1', name: 'Test Player' }])));
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url());
    if (!url.searchParams.has('recent')) return route.fulfill({ json: { player: { id: '1', name: 'Test Player', team: 'Team', season: '2026–27', games: '12', points: '20', fetchedAt: '2026-10-31T12:00:00Z' } } });
    return route.fulfill({ json: { recent: { fetchedAt: '2026-10-31T12:00:00Z', games: [
      { id: '1', date: '2026-10-20T23:00:00Z', opponent: 'Raptors', matchup: 'vs TOR', score: '100–95', status: 'played', points: 0 },
      { id: '2', date: '2026-10-22T23:00:00Z', opponent: 'Raptors', matchup: 'vs TOR', score: '102–95', status: 'played', points: 14 },
      { id: '3', date: '2026-10-24T23:00:00Z', opponent: 'Raptors', matchup: '@ TOR', score: '99–101', status: 'played', points: 15 },
      { id: '4', date: '2026-10-26T23:00:00Z', opponent: 'Raptors', matchup: 'vs TOR', score: '110–100', status: 'unknown' },
      { id: '5', date: '2026-10-28T23:00:00Z', opponent: 'Raptors', matchup: 'vs TOR', score: '110–100', status: 'played', points: 25 },
    ] } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  const section = page.locator('.nba-players');
  await section.getByRole('button', { name: 'List', exact: true }).click();
  const group = section.getByRole('group', { name: /last five current-team/ });
  await expect(section.getByRole('columnheader', { name: /Last 5 PTS/ })).toBeVisible();
  await expect(section.getByRole('columnheader', { name: /Last 5 PTS/ })).toContainText('← Newest');
  await expect(section.getByRole('columnheader', { name: /MPG|SPG|BPG/ })).toHaveCount(0);
  await expect(section.locator('.nba-recent-games > *')).toHaveCount(5);
  await expect(section.locator('.nba-recent-games > *').first()).toContainText('25');
  await expect(section.locator('.nba-recent-games > *').last()).toContainText('0');
  await expect(section.locator('.nba-recent-low, .nba-recent-medium, .nba-recent-high')).toHaveCount(0);
  await expect(section.locator('.nba-recent-win')).toHaveCount(4);
  await expect(section.locator('.nba-recent-loss')).toHaveCount(1);
  await expect(section.locator('.nba-recent-no-points.nba-recent-win')).toHaveCount(1);
  await section.getByRole('button', { name: 'About Last 5 PTS' }).focus();
  await expect(page.getByRole('tooltip')).toContainText('Newest is on the left, oldest on the right');
  await expect(page.getByRole('tooltip')).toContainText('WIN or LOSS is the team');
  await expect(page.getByRole('tooltip')).toContainText('Green means a team win and red means a team loss');
  await page.keyboard.press('Escape');
  const high = section.getByRole('button', { name: /Test Player.*25 points/ });
  await high.focus();
  const tip = page.getByRole('tooltip');
  await expect(tip).toHaveAttribute('data-side', /left|right/);
  await expect(tip).toContainText('vs Raptors');
  await expect(tip).toContainText('WIN');
  await expect(tip).toContainText('25 PTS');
  await expect(tip).toContainText('110–100');
  await expect(tip).toContainText('Final');
  await expect(tip).not.toContainText('Updated');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(section.getByRole('button', { name: /Test Player.*Player game record unavailable/ })).toHaveText('—');
  const tiles = await section.locator('.nba-recent-games > *').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().width));
  expect(new Set(tiles.map(width => Math.round(width))).size).toBe(1);
  await expect(group).toBeVisible();
});

test('keeps previously saved recent games if refresh fails', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify([{ id: '1', name: 'Test Player' }]));
    localStorage.setItem('lifecalc.nba.recentGames.v1', JSON.stringify({ '1': { fetchedAt: '2026-10-31T12:00:00Z', games: [{ id: '1', date: '2026-10-28T23:00:00Z', opponent: 'Raptors', matchup: 'vs TOR', status: 'played', points: 25 }] } }));
  });
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url());
    return url.searchParams.has('recent') ? route.fulfill({ status: 502, json: { error: 'Unavailable' } }) : route.fulfill({ json: { player: { id: '1', name: 'Test Player', season: '2026–27', fetchedAt: '2026-10-31T12:00:00Z' } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  const section = page.locator('.nba-players');
  await section.getByRole('button', { name: 'List', exact: true }).click();
  await expect(section.getByRole('button', { name: /Test Player.*25 points/ })).toBeVisible();
  await expect(section.getByRole('button', { name: 'Saved games · retry' })).toBeVisible();
});

test('colors DNP and unreported player records by the team result', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify([{ id: '1', name: 'Test Player' }])));
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url());
    if (!url.searchParams.has('recent')) return route.fulfill({ json: { player: { id: '1', name: 'Test Player', season: '2026–27', fetchedAt: '2026-10-31T12:00:00Z' } } });
    return route.fulfill({ json: { recent: { fetchedAt: '2026-10-31T12:00:00Z', games: [
      { id: '1', date: '2026-10-20T23:00:00Z', opponent: 'Raptors', matchup: 'vs TOR', score: '110–100', status: 'dnp' },
      { id: '2', date: '2026-10-22T23:00:00Z', opponent: 'Raptors', matchup: 'vs TOR', score: '95–101', status: 'dnp' },
      { id: '3', date: '2026-10-24T23:00:00Z', opponent: 'Raptors', matchup: 'vs TOR', status: 'unknown' },
    ] } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  const section = page.locator('.nba-players');
  await section.getByRole('button', { name: 'List', exact: true }).click();
  await expect(section.locator('.nba-recent-no-points.nba-recent-win')).toHaveCount(1);
  await expect(section.locator('.nba-recent-no-points.nba-recent-loss')).toHaveCount(1);
  await expect(section.locator('.nba-recent-no-points.nba-recent-neutral')).toHaveCount(1);
  await expect(section.locator('.nba-recent-games').getByText('DNP')).toHaveCount(2);
  await expect(section.locator('.nba-recent-games > *').last()).toHaveClass(/nba-recent-empty/);
});

test('keeps long matchups, missing records and scores on consistent single lines', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify([{ id: '1', name: 'Test Player' }])));
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url());
    if (!url.searchParams.has('recent')) return route.fulfill({ json: { player: { id: '1', name: 'Test Player', season: '2026–27', fetchedAt: '2026-10-31T12:00:00Z' } } });
    return route.fulfill({ json: { recent: { fetchedAt: '2026-10-31T12:00:00Z', games: [
      { id: '1', date: '2026-10-20T23:00:00Z', opponent: 'Oklahoma City Thunder', matchup: 'vs OKC', score: '127–116', status: 'unknown' },
      { id: '2', date: '2026-10-22T23:00:00Z', opponent: 'Memphis Grizzlies', matchup: 'vs MEM', score: '108–111', status: 'played', points: 24 },
    ] } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  const section = page.locator('.nba-players');
  await section.getByRole('button', { name: 'List', exact: true }).click();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of [/Test Player.*Player game record unavailable/, /Test Player.*24 points/]) {
      await section.getByRole('button', { name }).focus();
      const tip = page.getByRole('tooltip');
      await expect(tip).toBeVisible();
      const layout = await tip.evaluate(element => {
        const lines = Array.from(element.querySelectorAll('.nba-recent-tip-row strong, .nba-recent-tip-row > span:not(.nba-recent-tip-result)')).map(node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getClientRects().length;
        });
        const box = element.getBoundingClientRect();
        return { lines, overflow: element.scrollWidth > element.clientWidth, left: box.left, right: box.right };
      });
      expect(layout.lines.every(count => count === 1)).toBe(true);
      expect(layout.overflow).toBe(false);
      expect(layout.left).toBeGreaterThanOrEqual(0);
      expect(layout.right).toBeLessThanOrEqual(width);
      await page.keyboard.press('Escape');
    }
  }
});
