import { expect, test } from './football-test';
import { FOOTBALL_COMPETITIONS } from '../../src/data/footballCompetitions';
import type { FootballSnapshot } from '../../src/types/football';

const now = Date.parse('2026-10-12T10:00Z');
const iso = (time = now) => new Date(time).toISOString();
function snapshot(time = now): FootballSnapshot {
  return { source: 'ESPN', checkedAt: iso(time), windowStart: '2026-10-04T16:00Z', windowEnd: '2026-11-11T16:00Z', competitions: FOOTBALL_COMPETITIONS.map((competition, index) => ({
    id: competition.id, fetchedAt: iso(time), attemptedAt: iso(time), lastAttempt: 'success', validation: 'passed', cached: false, stale: false,
    matches: [{ id: `${competition.id}:${index}`, competition: competition.id, date: iso(now + 86400_000), timeConfirmed: true, verification: 'reported', state: 'pre', status: 'Upcoming', home: { id: '86', name: 'Real Madrid' }, away: { id: '83', name: 'Barcelona' } }],
  })) };
}
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: now });
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  // Never access personal calculator/favorite database records during these tests.
  await page.route('**/api/storage/**', route => route.fulfill({ json: { initialized: true, keyCount: 0, found: false, value: null } }));
});

test('football header keeps the title, refresh action and freshness readable at all widths', async ({ page }) => {
  await page.route('**/api/football', route => route.fulfill({ json: snapshot() }));
  await page.goto('/football');
  const header = page.locator('.football-page > .page-header');
  const title = header.getByRole('heading', { name: 'Football now' });
  const refresh = header.getByRole('button', { name: '↻ Refresh' });
  await expect(page.locator('.football-timezone')).toHaveText('MYT · UTC+8');
  await expect(page.locator('.football-freshness')).toContainText('Last updated');
  await expect(page.locator('.football-data-details summary')).toHaveText('Details');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const bounds = await header.evaluate(element => {
      const title = element.querySelector('h1')!.getBoundingClientRect();
      const button = element.querySelector('button')!.getBoundingClientRect();
      const parent = element.getBoundingClientRect();
      return { title: title.toJSON(), button: button.toJSON(), parent: parent.toJSON(), scrollWidth: element.scrollWidth, clientWidth: element.clientWidth };
    });
    expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.clientWidth);
    expect(bounds.title.right).toBeLessThanOrEqual(bounds.button.left);
    expect(bounds.button.right).toBeLessThanOrEqual(bounds.parent.right + 1);
    expect(Math.abs((bounds.title.top + bounds.title.bottom) / 2 - (bounds.button.top + bounds.button.bottom) / 2)).toBeLessThan(2);
    await expect(title).toBeVisible();
    await expect(refresh).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('failed refresh keeps data age and status stable through loading, navigation and reload', async ({ page }) => {
  let mode = 'success', calls = 0, release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/football', async route => {
    calls++;
    if (mode === 'waiting') { await waiting; return route.fulfill({ status: 502, json: { error: 'Offline' } }); }
    return route.fulfill({ json: snapshot() });
  });
  await page.goto('/football');
  await expect(page.locator('.football-data-details')).toContainText('Updated · 10 competitions');
  const update = await page.locator('.football-freshness').innerText();
  await page.clock.fastForward(30_000); mode = 'waiting';
  await page.getByRole('button', { name: '↻ Refresh', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Refreshing…', exact: true })).toBeDisabled();
  await expect(page.locator('.football-data-details')).toContainText('Updated · 10 competitions');
  await expect(page.locator('.football-my-matches .football-match')).toHaveCount(3);
  release();
  await expect(page.locator('.football-page > .football-notice[role="alert"]')).toContainText('Showing the last available snapshot');
  await expect(page.locator('.football-data-details')).toContainText('Cached · 10 competitions');
  expect(await page.locator('.football-freshness').innerText()).toContain(update.split('Last updated')[1]);
  await expect(page.locator('.football-match-freshness')).toHaveCount(0);
  await page.getByText('Details', { exact: true }).click();
  await expect(page.locator('.football-data-details')).toContainText('Refresh attempt: 12 Oct 2026, 06:00 pm');
  await expect(page.locator('.football-data-details')).toContainText('Validation: passed');
  await page.reload();
  await expect(page.locator('.football-page > .football-notice[role="alert"]')).toBeVisible();
  await expect(page.locator('.football-data-details')).toContainText('Cached · 10 competitions');
  expect(calls).toBe(2);
  await page.goto('/goals'); await page.goto('/football');
  await expect(page.locator('.football-data-details')).toContainText('Cached · 10 competitions');
  expect(calls).toBe(2);
});

test('cold-server partial updates preserve browser fixtures; expiry and status verification stay distinct', async ({ page }, testInfo) => {
  let partial = false;
  await page.route('**/api/football', route => {
    const result = snapshot(partial ? now + 301_000 : now);
    if (partial) result.competitions = result.competitions.map(item => item.id === 'esp.1' ? { ...item, fetchedAt: undefined, validation: 'failed', lastAttempt: 'failed', error: 'HTTP 503', matches: [] } : item);
    return route.fulfill({ json: result });
  });
  await page.goto('/football'); await expect(page.locator('.football-data-details')).toContainText('Updated · 10 competitions');
  await page.clock.fastForward(301_000); partial = true;
  await page.getByRole('button', { name: '↻ Refresh', exact: true }).click();
  await expect(page.locator('.football-data-details')).toContainText('Updated · 9 competitions');
  await expect(page.locator('.football-data-details')).toContainText('Cached · 1 competitions');
  await expect(page.getByText('Some competitions could not be updated.', { exact: false })).toBeVisible();
  await page.getByText('Details', { exact: true }).click();
  await expect(page.locator('.football-data-details')).toContainText('La Liga · Cached');
  await expect(page.locator('.football-data-details')).toContainText('HTTP 503');
  await page.getByText('Details', { exact: true }).click();
  await page.clock.fastForward(600_000); // La Liga's original age is >15m; successful competitions are only 10m old.
  await expect(page.locator('.football-data-details')).toContainText('Stale · 1 competitions');
  await expect(page.locator('.football-data-details')).toContainText('Updated · 9 competitions');
  const oldCard = page.locator('.football-my-matches .football-match').filter({ hasText: 'La Liga' });
  await expect(oldCard).toContainText('Stale · details');
  await oldCard.click();
  await expect(page.getByRole('dialog')).toContainText('Data age: 15 minutes');
  await expect(page.getByRole('dialog')).toContainText('explicitly reported by ESPN');
  await page.getByRole('dialog').press('Escape');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByText('Details', { exact: true }).click();
    expect(await page.locator('.football-data-details').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath(`freshness-details-${width}.png`), fullPage: true });
    await page.getByText('Details', { exact: true }).click();
  }
});

test('missing validation and past scheduled kickoff are unverified even after a successful HTTP response', async ({ page }) => {
  await page.route('**/api/football', route => {
    const result = snapshot();
    result.competitions[0].validation = undefined; result.competitions[0].matches[0].verification = undefined;
    result.competitions[1].matches[0].date = iso(now - 1000);
    return route.fulfill({ json: result });
  });
  await page.goto('/football');
  await expect(page.locator('.football-data-details')).toContainText('Unverified · 2 competitions');
  await expect(page.locator('.football-data-details')).toContainText('Updated · 8 competitions');
  await expect(page.locator('.football-today-highlights .football-match').filter({ hasText: 'La Liga' })).toContainText('Status unverified');
  await expect(page.locator('.football-status-live')).toHaveCount(0);
});

test('rate-limited refresh explains failure without discarding still-valid data', async ({ page }) => {
  let limited = false;
  await page.route('**/api/football', route => limited ? route.fulfill({ status: 429, headers: { 'Retry-After': '120' }, json: { error: 'Limited' } }) : route.fulfill({ json: snapshot() }));
  await page.goto('/football'); await expect(page.locator('.football-data-details')).toContainText('Updated · 10 competitions');
  limited = true; await page.getByRole('button', { name: '↻ Refresh', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('request limit reached');
  await expect(page.locator('.football-data-details')).toContainText('Cached · 10 competitions');
  await expect(page.locator('.football-my-matches .football-match')).toHaveCount(3);
  await expect(page.locator('.football-match-freshness')).toHaveCount(0);
});
