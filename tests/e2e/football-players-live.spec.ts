import { test, expect } from '@playwright/test';

// Opt-in integration coverage: exercise real ESPN and the actual Vite API routes.
test('cold page loads all five players from ESPN alongside schedules and standings', async ({ page }, info) => {
  test.skip(process.env.FOOTBALL_LIVE_TEST !== '1', 'Requires ESPN network access.');
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  // Isolate saved preferences only. No football request or response is mocked.
  await page.route('**/api/storage/**', route => route.fulfill({ json: route.request().url().endsWith('/status') ? { initialized: true, keyCount: 0 } : { found: false, value: null } }));
  const payloads: unknown[] = [];
  page.on('response', async response => { if (response.url().includes('/api/football/players?ids=')) payloads.push(await response.json()); });
  await page.goto('/football');
  const section = page.getByRole('region', { name: 'My Players', exact: true });
  await expect(section.locator('.football-player-open')).toHaveCount(5, { timeout: 90_000 });
  await expect(section).toHaveAttribute('aria-busy', 'false');
  await expect(section.getByRole('alert')).toHaveCount(0);
  await expect(section.locator('.football-player-totals')).toHaveCount(5);
  await expect(section.locator('.football-player-dot')).toHaveCount(25);
  await expect(section.locator('.football-player-photo')).toHaveCount(5);
  // Lazy images load only when their card enters the horizontal viewport.
  for (const photo of await section.locator('.football-player-photo').all()) {
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate(e => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0), { timeout: 20_000 }).toBe(true);
    const card = photo.locator('xpath=ancestor::article');
    await card.screenshot({ path: info.outputPath(`real-portrait-${await card.getAttribute('data-player-id')}.png`), scale: 'css' });
  }
  const rail = section.locator('.football-player-row');
  await rail.focus(); await rail.press('Home');
  await expect(section.locator('.football-player-range')).toContainText('Showing 1');
  await expect(section.locator('.football-player-saved-count')).toHaveText('5 saved');
  await info.attach('actual-ESPN-player-responses', { body: JSON.stringify(payloads, null, 2), contentType: 'application/json' });
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await section.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    if (width === 1440) {
      await expect(section.locator('.football-player-range')).toHaveText('Showing 1–3 of 5');
      await expect(section.getByRole('group', { name: 'Player positions' }).getByRole('button')).toHaveCount(3);
    }
    await section.screenshot({ path: info.outputPath(`real-players-${width}.png`), scale: 'css' });
  }
  const dot = section.locator('[data-player-id="231388"] .football-player-dot').nth(3);
  await dot.hover();
  await expect(page.getByRole('tooltip')).toContainText('Real Madrid');
  await page.screenshot({ path: info.outputPath('real-player-tooltip.png'), scale: 'css' });
  await dot.press('Escape');
  await section.getByRole('button', { name: 'Open Kylian Mbappé stats' }).click();
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(5);
  await expect(page.getByRole('dialog').getByRole('link', { name: 'See full stats on ESPN ↗' })).toHaveAttribute('href', /www\.espn\.com\/soccer\/player\/stats/);
  await expect(page.getByRole('dialog').getByText('Kylian Mbappé', { exact: true })).toHaveCount(1);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.getByRole('dialog').screenshot({ path: info.outputPath(`real-player-modal-${width}.png`), scale: 'css' });
  }
});
