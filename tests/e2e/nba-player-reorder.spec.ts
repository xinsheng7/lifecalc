import { expect, test } from '@playwright/test';

test('players reorder in both views, persist, cancel and lock when sorted', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('lifecalc.nba.favoritePlayers.v2')) localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify([{ id: '1', name: 'LeBron James' }, { id: '2', name: 'Stephen Curry' }, { id: '3', name: 'Luka Doncic' }]));
  });
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url()), id = url.searchParams.get('id');
    if (url.searchParams.has('recent')) return route.fulfill({ json: { recent: { games: [], fetchedAt: '2026-10-31T12:00:00Z' } } });
    return route.fulfill({ json: { player: { id, name: id, team: 'Team', position: 'F', season: '2026–27', games: '5', points: id === '1' ? '20' : '30', rebounds: '7', assists: '6', fetchedAt: '2026-10-31T12:00:00Z' } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  const section = page.locator('.nba-players');
  await expect(section.locator('.nba-player-card')).toHaveCount(3);
  const source = section.getByRole('button', { name: 'Reorder Luka Doncic' });
  const target = section.getByRole('button', { name: 'Reorder LeBron James' });
  const from = await source.boundingBox(), to = await target.boundingBox();
  if (!from || !to) throw new Error('Missing drag handles');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await expect(section.locator('.nba-player-drag-placeholder')).toHaveCount(1);
  await expect(page.locator('.nba-player-drag-overlay')).toContainText('Luka Doncic');
  await expect.poll(() => section.locator('.nba-player-card').first().evaluate(element => getComputedStyle(element).transform)).not.toBe('none');
  await page.mouse.up();
  await expect(section.locator('.nba-player-card h3').first()).toHaveText('Luka Doncic');
  const again = await source.boundingBox();
  if (!again) throw new Error('Missing handle after reorder');
  await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
  await page.mouse.down();
  await page.mouse.move(again.x + 20, again.y + 20, { steps: 4 });
  await page.mouse.move(1, 1, { steps: 12 });
  await page.mouse.up();
  await expect(section.locator('.nba-player-card h3').first()).toHaveText('Luka Doncic');
  await expect(section.getByRole('button', { name: 'List', exact: true })).toBeEnabled();
  await page.waitForTimeout(100);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(section.getByRole('button', { name: 'Reorder Luka Doncic' })).toBeVisible();
  }
  await section.getByRole('button', { name: 'List', exact: true }).click();
  const table = section.locator('table');
  await expect(table.locator('tbody tr').first()).toContainText('Luka Doncic');
  await table.getByRole('button', { name: 'Sort by Points per game' }).click();
  await expect(table.getByRole('button', { name: 'Reorder Luka Doncic' })).toBeDisabled();
  await section.getByRole('button', { name: 'Restore saved order' }).click();
  await table.getByRole('button', { name: 'Reorder LeBron James' }).scrollIntoViewIfNeeded();
  const listSource = await table.getByRole('button', { name: 'Reorder Luka Doncic' }).boundingBox();
  const listTarget = await table.getByRole('button', { name: 'Reorder LeBron James' }).boundingBox();
  if (!listSource || !listTarget) throw new Error('Missing list drag handles');
  await page.mouse.move(listSource.x + listSource.width / 2, listSource.y + listSource.height / 2);
  await page.mouse.down();
  await page.mouse.move(listTarget.x + listTarget.width / 2, listTarget.y + listTarget.height / 2, { steps: 12 });
  await expect(section.locator('.nba-player-drag-placeholder')).toHaveCount(1);
  await page.mouse.up();
  await expect(table.locator('tbody tr').nth(1)).toContainText('Luka Doncic');
  await page.waitForTimeout(100);
  await table.getByRole('button', { name: 'Reorder Luka Doncic' }).focus();
  await page.keyboard.press('Space');
  await expect(section.locator('.nba-player-drag-placeholder')).toHaveCount(1);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(100);
  await page.keyboard.press('Space');
  await expect(table.locator('tbody tr').first()).toContainText('Luka Doncic');
  await table.getByRole('button', { name: 'Reorder Luka Doncic' }).focus();
  await page.keyboard.press('Space');
  await expect(section.locator('.nba-player-drag-placeholder')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(100);
  await page.keyboard.press('Escape');
  await expect(table.locator('tbody tr').first()).toContainText('Luka Doncic');
  await table.getByRole('button', { name: 'Reorder Luka Doncic' }).focus();
  await page.keyboard.press('Space');
  await expect(section.locator('.nba-player-drag-placeholder')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(100);
  await page.keyboard.press('Space');
  await expect(table.locator('tbody tr').nth(1)).toContainText('Luka Doncic');
  await page.reload();
  await page.getByRole('tab', { name: 'My Players' }).click();
  await expect(section.locator('.nba-player-card h3').nth(1)).toHaveText('Luka Doncic');
});






