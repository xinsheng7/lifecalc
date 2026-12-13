import { expect, test } from '@playwright/test';

test('compact player table keeps its header visible and supports reordering while scrolled', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 });
  await page.addInitScript(() => {
    localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify(Array.from({ length: 14 }, (_, i) => ({ id: String(i + 1), name: i === 0 ? 'Shai Gilgeous-Alexander' : `Player ${i + 1}` }))));
  });
  await page.route('https://a.espncdn.com/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" />' }));
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url()), id = url.searchParams.get('id');
    if (url.searchParams.has('recent')) return route.fulfill({ json: { recent: { games: [], fetchedAt: '2026-10-31T12:00:00Z' } } });
    return route.fulfill({ json: { player: { id, name: `Player ${id}`, team: 'Oklahoma City Thunder', teamAbbreviation: 'OKC', jersey: '00', teamLogo: 'https://a.espncdn.com/okc.svg', position: 'G', season: '2026–27', games: id === '1' ? '82' : '5', ...(id === '1' ? { teamGames: 82 } : {}), points: '31.5', rebounds: '6', assists: '7', fieldGoalPct: '51.1', threePointPct: '40.7', fetchedAt: '2026-10-31T12:00:00Z' } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  const section = page.locator('.nba-players');
  await section.getByRole('button', { name: 'List', exact: true }).click();
  const table = section.getByRole('table', { name: 'NBA player regular season statistics' });
  const scroller = section.getByRole('region', { name: 'Player statistics table' });
  await expect(table.locator('tbody tr')).toHaveCount(14);
  expect(await table.locator('thead th').first().evaluate(el => getComputedStyle(el).paddingLeft)).toBe('16px');
  expect(await table.locator('tbody tr').first().locator('th').evaluate(el => getComputedStyle(el).paddingLeft)).toBe('16px');
  expect(await table.locator('thead th').last().evaluate(el => getComputedStyle(el).paddingRight)).toBe('16px');
  expect(await table.locator('tbody tr').first().locator('td').last().evaluate(el => getComputedStyle(el).paddingRight)).toBe('16px');
  const columnBalance = await table.evaluate(el => {
    const headers = [...el.querySelectorAll('thead th')];
    const stats = headers.slice(2, -1).map(header => header.getBoundingClientRect().width);
    return { player: headers[0].getBoundingClientRect().width, recent: headers.at(-1)!.getBoundingClientRect().width, statSpread: Math.max(...stats) - Math.min(...stats) };
  });
  expect(columnBalance.player).toBe(336);
  expect(columnBalance.recent).toBeLessThanOrEqual(220);
  expect(columnBalance.statSpread).toBeLessThan(4);
  const alignment = await table.evaluate(el => {
    const headers = [...el.querySelectorAll('thead th')].slice(1, -1);
    const cells = [...el.querySelectorAll('tbody tr:first-child td')];
    return headers.map((header, i) => {
      const label = header.querySelector('.nba-player-sort-label')!;
      const range = document.createRange();
      range.selectNodeContents(cells[i]);
      return Math.abs(label.getBoundingClientRect().right - range.getBoundingClientRect().right);
    });
  });
  expect(Math.max(...alignment)).toBeLessThan(1);
  await expect(table.getByRole('columnheader', { name: 'Sort by Points per game' })).toContainText('↕');
  await expect(section.locator('.nba-player-sample-notice')).toContainText('fewer than 10 GP');
  const details = table.locator('tbody tr').first().locator('.nba-player-list-details');
  await expect(details).toContainText('OKC · #00 · G');
  await expect(details).toHaveAttribute('title', 'Oklahoma City Thunder · #00 · G');
  await expect(details.locator('img')).toBeVisible();
  const gamesCell = table.locator('tbody tr').first().locator('td').first();
  await expect(gamesCell).toHaveText('82 / 82');
  expect(await gamesCell.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await details.evaluate(el => { const range = document.createRange(); range.selectNodeContents(el.lastChild!); return range.getClientRects().length; })).toBe(1);
  expect(await details.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const rowHeight = await table.locator('tbody tr').first().evaluate(el => el.getBoundingClientRect().height);
  expect(rowHeight).toBeGreaterThanOrEqual(64);
  expect(rowHeight).toBeLessThanOrEqual(72);
  await expect(section.locator('.nba-player-list-info')).toContainText('Oldest available update 31 Oct 2026, 20:00 MYT');
  await expect(table.getByRole('link', { name: /Shai Gilgeous-Alexander stats on ESPN/ })).toHaveAttribute('title', /31 Oct 2026/);
  await scroller.scrollIntoViewIfNeeded();
  await scroller.evaluate(el => { el.scrollTop = 250; });
  const top = await scroller.evaluate(el => el.getBoundingClientRect().top);
  const headerTop = await table.locator('thead th').first().evaluate(el => el.getBoundingClientRect().top);
  expect(Math.abs(headerTop - top)).toBeLessThan(2);
  await table.getByRole('button', { name: 'Reorder Player 6' }).scrollIntoViewIfNeeded();
  const from = await table.getByRole('button', { name: 'Reorder Player 5' }).boundingBox();
  const to = await table.getByRole('button', { name: 'Reorder Player 6' }).boundingBox();
  if (!from || !to) throw new Error('Missing visible handles');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await expect(section.locator('.nba-player-drag-placeholder')).toHaveCount(1);
  await page.mouse.up();
  await expect(table.locator('tbody tr').nth(5)).toContainText('Player 5');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const gutters = await table.locator('tbody tr').first().evaluate(row => {
      const table = row.closest('table')!, cells = row.querySelectorAll('td');
      const tiles = row.querySelector('.nba-recent-games')!, handle = row.querySelector('.nba-player-drag-handle')!;
      const bounds = (cell: Element) => { const range = document.createRange(); range.selectNodeContents(cell); return range.getBoundingClientRect(); };
      const fg = bounds(cells[cells.length - 3]), three = bounds(cells[cells.length - 2]);
      return [handle.getBoundingClientRect().left - table.getBoundingClientRect().left, tiles.getBoundingClientRect().left - three.right, table.getBoundingClientRect().right - tiles.getBoundingClientRect().right, three.left - fg.right];
    });
    expect(Math.abs(gutters[0] - 16)).toBeLessThan(1);
    expect(Math.abs(gutters[1] - gutters[3]), JSON.stringify({ width, gutters })).toBeLessThan(9);
    expect(Math.abs(gutters[2] - 16)).toBeLessThan(1);
    if (width === 360) expect(await scroller.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    if (width === 1024) {
      expect(await scroller.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await table.locator('tbody tr').first().locator('strong').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  }
  expect(await scroller.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});
