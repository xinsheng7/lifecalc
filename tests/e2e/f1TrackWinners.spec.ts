import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import tracks from '../../src/data/f1Tracks.json' with { type: 'json' };

const history = (circuitId: string) => ({ circuitId, source: 'Jolpica', fetchedAt: '2026-10-11T12:00:00Z', winners: [
  { season: '2025', round: '18', date: '2025-10-05', race: 'Singapore Grand Prix', driver: { id: 'russell', name: 'George Russell' }, team: { id: 'mercedes', name: 'Mercedes' } },
  { season: '2024', round: '18', date: '2024-09-22', race: 'Singapore Grand Prix', driver: { id: 'norris', name: 'Lando Norris' }, team: { id: 'mclaren', name: 'McLaren' } },
  { season: '2023', round: '15', date: '2023-09-17', race: 'Singapore Grand Prix', driver: { id: 'sainz', name: 'Carlos Sainz' }, team: { id: 'ferrari', name: 'Ferrari' } },
  { season: '2022', round: '17', date: '2022-10-02', race: 'Singapore Grand Prix', driver: { id: 'perez', name: 'Sergio Pérez' }, team: { id: 'red_bull', name: 'Red Bull' } },
  { season: '2019', round: '15', date: '2019-09-22', race: 'Singapore Grand Prix', driver: { id: 'vettel', name: 'Sebastian Vettel' }, team: { id: 'ferrari', name: 'Ferrari' } },
] });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  await page.route('**/api/f1/2026/*', route => {
    const tab = new URL(route.request().url()).pathname.split('/').at(-1);
    return route.fulfill({ json: tab === 'calendar' ? { MRData: { RaceTable: { season: '2026', Races: Object.keys(tracks).map((id, i) => ({ round: String(i + 1), raceName: `${id} Grand Prix`, date: '2026-12-06', time: '12:00:00Z', Circuit: { circuitId: id, circuitName: id, Location: { country: 'Singapore' } } })) } } } : { MRData: { StandingsTable: { season: '2026', StandingsLists: [] } } } });
  });
});

test('all available track detail windows load their own history only on click', async ({ page }) => {
  const requested: string[] = [];
  await page.route('**/api/f1/circuits/*/winners', route => {
    const id = new URL(route.request().url()).pathname.split('/')[4]; requested.push(id);
    return route.fulfill({ json: history(id) });
  });
  await page.goto('/f1/calendar');
  await expect(page.locator('.f1-track-button')).toHaveCount(Object.keys(tracks).length);
  expect(requested).toHaveLength(0);
  for (const id of Object.keys(tracks)) {
    const trigger = page.getByRole('button', { name: `Explore ${id} circuit`, exact: true });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: id, exact: true });
    await expect(dialog.getByRole('heading', { name: 'Recent winners', exact: true })).toBeVisible();
    await expect(dialog.locator('.f1-track-winners-list > li')).toHaveCount(5);
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  }
  expect(requested).toEqual(Object.keys(tracks));
});

test('recent winners fit the dialog and persist when enlarging or reopening', async ({ page, isMobile }) => {
  let requests = 0;
  await page.route('**/api/f1/circuits/marina_bay/winners', route => { requests++; return route.fulfill({ json: history('marina_bay') }); });
  await page.goto('/f1/calendar');
  const trigger = page.getByRole('button', { name: 'Explore marina_bay circuit', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'marina_bay', exact: true });
  const winners = dialog.locator('.f1-track-winners');
  await expect(winners.locator('li')).toHaveCount(5);
  await expect(winners.locator('.f1-driver-link').first()).toHaveAttribute('href', 'https://www.formula1.com/en/drivers/george-russell');
  await expect(winners.locator('.f1-team-link').first()).toHaveAttribute('href', 'https://www.formula1.com/en/teams/mercedes');
  await expect(winners).toContainText('2019');
  await dialog.screenshot({ path: `outputs/f1-track-modal-top-${isMobile ? 'mobile' : 'desktop'}.png`, animations: 'disabled' });
  await dialog.locator('.f1-track-modal-body').evaluate(el => { el.scrollTop = el.scrollHeight; });
  await dialog.screenshot({ path: `outputs/f1-track-winners-${isMobile ? 'mobile' : 'desktop'}.png`, animations: 'disabled' });
  expect(await dialog.evaluate(el => { const box = el.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight + 1 && el.scrollWidth <= el.clientWidth; })).toBe(true);
  await dialog.getByRole('button', { name: 'Enlarge track layout' }).click();
  await expect(winners).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Back to circuit details' }).click();
  await expect(winners.locator('li')).toHaveCount(5);
  await page.keyboard.press('Escape'); await trigger.click();
  await expect(winners.locator('li')).toHaveCount(5);
  expect(requests).toBe(1);
});

test('track modals stay centered at different scroll positions and viewport sizes', async ({ page }) => {
  await page.route('**/api/f1/circuits/*/winners', route => route.fulfill({ json: history(new URL(route.request().url()).pathname.split('/')[4]) }));
  for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 320, height: 640 }, { width: 1280, height: 600 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/f1/calendar');
    for (const id of ['albert_park', 'yas_marina']) {
      const trigger = page.getByRole('button', { name: `Explore ${id} circuit`, exact: true });
      await trigger.click();
      const dialog = page.getByRole('dialog', { name: id, exact: true });
      await expect(dialog.locator('.f1-track-winners-list li')).toHaveCount(5);
      const box = await dialog.boundingBox();
      const availableWidth = await page.evaluate(() => document.documentElement.getBoundingClientRect().width);
      expect(Math.abs(box!.x + box!.width / 2 - availableWidth / 2)).toBeLessThan(2);
      expect(Math.abs(box!.y + box!.height / 2 - viewport.height / 2)).toBeLessThan(2);
      expect(box!.y).toBeGreaterThanOrEqual(10);
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height - 10);
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      if (id === 'albert_park') await dialog.screenshot({ path: `outputs/f1-track-modal-${viewport.width}.png`, animations: 'disabled' });
      const headerBefore = await dialog.locator('.f1-track-preview-heading').boundingBox();
      const pageScroll = await page.evaluate(() => scrollY);
      const body = dialog.locator('.f1-track-modal-body');
      await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
      expect(await body.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
      expect(await page.evaluate(() => scrollY)).toBe(pageScroll);
      expect((await dialog.locator('.f1-track-preview-heading').boundingBox())!.y).toBe(headerBefore!.y);
      await dialog.getByRole('button', { name: 'Close track preview' }).click();
      await expect(dialog).not.toBeVisible();
      await expect(trigger).toBeFocused();
    }
  }
});

test('modal supports outside click, Escape, focus containment and preserved hover previews', async ({ page, isMobile }) => {
  await page.route('**/api/f1/circuits/*/winners', route => route.fulfill({ json: history(new URL(route.request().url()).pathname.split('/')[4]) }));
  await page.goto('/f1/calendar');
  const trigger = page.getByRole('button', { name: 'Explore albert_park circuit', exact: true });
  if (!isMobile) {
    await trigger.hover();
    await expect(page.locator('.f1-track-tooltip:popover-open')).toHaveCount(1);
  }
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'albert_park', exact: true });
  await expect(dialog.getByRole('button', { name: 'Close track preview' })).toBeFocused();
  await expect(page.locator('.f1-track-tooltip:popover-open')).toHaveCount(0);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.mouse.click(2, 2);
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
});

test('track hover previews keep their arrow outside the scrolling content', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Mouse hover preview; mobile retains click-to-open details.');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mkdir('outputs/f1-track-hover', { recursive: true });
  await page.route('**/api/f1/2026/calendar', route => route.fulfill({ json: { MRData: { RaceTable: { season: '2026', Races: [{ round: '17', raceName: 'Singapore Grand Prix', date: '2026-01-01', time: '12:00:00Z', Circuit: { circuitId: 'marina_bay', circuitName: 'Marina Bay Street Circuit', Location: { country: 'Singapore' } }, LifeCalcWinner: { id: 'russell', name: 'George Russell', team: 'Mercedes', source: 'Jolpica' } }] } } } }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/f1/calendar');
  const trigger = page.getByRole('button', { name: 'Explore Marina Bay Street Circuit circuit', exact: true });
  await trigger.hover();
  const tooltip = page.locator('.f1-track-tooltip:popover-open');
  await expect(tooltip).toBeVisible();
  const geometry = await tooltip.evaluate(el => ({
    side: (el as HTMLElement).dataset.side, width: el.clientWidth, scrollWidth: el.scrollWidth,
    overflowX: getComputedStyle(el).overflowX, overflowY: getComputedStyle(el).overflowY,
    arrowRight: getComputedStyle(el, '::after').right,
  }));
  await writeFile('outputs/f1-track-hover/geometry.json', JSON.stringify(geometry, null, 2));
  await tooltip.screenshot({ path: 'outputs/f1-track-hover/marina-bay.png' });
  expect(geometry.overflowX).toBe('visible');
  expect(geometry.overflowY).toBe('visible');
  const body = tooltip.locator('.f1-track-tooltip-body');
  expect(await body.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  expect(await body.evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('none');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 420, height: 160 });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.focus();
  await expect(tooltip).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(body).toBeFocused();
  await writeFile('outputs/f1-track-hover/short-geometry.json', JSON.stringify(await body.evaluate(el => ({ width: innerWidth, height: innerHeight, clientHeight: el.clientHeight, scrollHeight: el.scrollHeight, maxHeight: getComputedStyle(el).maxHeight, overflowY: getComputedStyle(el).overflowY })), null, 2));
  await expect.poll(() => body.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
  await body.press('End');
  await expect.poll(() => body.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(1);
  await expect(tooltip.getByText('Click for circuit details')).toBeInViewport({ ratio: 1 });
  expect(await body.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  await tooltip.screenshot({ path: 'outputs/f1-track-hover/short-viewport.png' });
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
});

test('history failures can be retried and new tracks have a useful empty state', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/f1/circuits/madring/winners', route => {
    requests++;
    return requests === 1 ? route.fulfill({ status: 502, json: { error: 'Race history is temporarily unavailable.' } }) : route.fulfill({ json: { ...history('madring'), winners: [] } });
  });
  await page.goto('/f1/calendar');
  await page.getByRole('button', { name: 'Explore madring circuit', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'madring', exact: true });
  await expect(dialog).toContainText('Race history is temporarily unavailable.');
  await dialog.getByRole('button', { name: 'Retry recent winners' }).click();
  await expect(dialog).toContainText('No published Grand Prix winners are available for this circuit yet.');
  await expect(dialog.locator('.f1-track-winners-list')).toHaveCount(0);
});
