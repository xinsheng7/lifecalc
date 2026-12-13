import { expect, test } from '@playwright/test';
import { DEFAULT_TRAVEL_STATE } from '../../src/state/defaults';
import { createTravelScenarioCollection } from '../../src/state/scenarios';
import { mockMapTiles } from './map-tiles-fixture';

test.beforeEach(async ({ page }) => {
  await mockMapTiles(page);
  const travel = structuredClone(DEFAULT_TRAVEL_STATE);
  travel.itinerary = { departureAirport: 'KUL', arrivalAirport: 'NRT', exitAirport: 'KIX', returnAirport: 'KUL', stops: [
    { id: 'tokyo-stop', cityId: 'tokyo', nights: 3, notes: 'Keep Tokyo plans', highlights: 'Asakusa', arrivalMode: 'Train' },
    { id: 'kyoto-stop', cityId: 'kyoto', nights: 2, notes: 'Keep Kyoto plans' },
    { id: 'osaka-stop', cityId: 'osaka', nights: 1, notes: 'Keep Osaka plans' },
  ], journeyEstimates: { [JSON.stringify(['tokyo-stop', 'tokyo', 'kyoto-stop', 'kyoto'])]: { durationMinutes: 140, fareMyr: 420.5, transfers: 0 } } };
  const entries: Record<string, string | null> = { 'lifecalc.travelScenarios': JSON.stringify(createTravelScenarioCollection(travel)) };
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  await page.route('**/api/storage/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 1 } });
    if (url.pathname.endsWith('/batch')) {
      for (const [key, change] of Object.entries(route.request().postDataJSON().changes as Record<string, { value: string | null }>)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(url.pathname.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.goto('/travel/itinerary');
  await expect(page.locator('.japan-stop')).toHaveCount(3);
  await page.getByRole('button', { name: 'Route overview', exact: true }).click();
});

test('city pins preview saved plans and open the existing destination editor', async ({ page }) => {
  const map = page.locator('.japan-route-map');
  const originalView = await map.getAttribute('viewBox');
  await page.getByRole('button', { name: 'Preview Tokyo, stop 1', exact: true }).click();
  const preview = page.getByRole('region', { name: 'Destination preview' });
  await expect(preview).toContainText('Asakusa');
  await expect(preview).toContainText('Day 1 – 4');
  await expect(map).toHaveAttribute('viewBox', originalView!);
  await expect(page.locator('[data-stop-id="tokyo-stop"]')).toHaveAttribute('data-selected', 'true');
  await preview.getByRole('button', { name: 'Edit destination' }).click();
  const editor = page.getByRole('dialog', { name: 'Tokyo · 東京', exact: true });
  await expect(editor).toBeVisible();
  await editor.getByLabel('Main sights', { exact: true }).fill('Asakusa and Ueno');
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(preview).toContainText('Asakusa and Ueno');
  await page.locator('[data-stop-id="kyoto-stop"] .japan-stop-heading h3').click();
  await expect(preview).toContainText('Kyoto');
  await page.reload();
  await page.getByRole('button', { name: 'Route overview', exact: true }).click();
  await page.getByRole('button', { name: 'Preview Tokyo, stop 1', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(preview).toContainText('Asakusa and Ueno');
});

test('route lines support touch/click and keyboard previews with saved estimates and journey details', async ({ page, isMobile }) => {
  const map = page.locator('.japan-route-map');
  await map.scrollIntoViewIfNeeded();
  const point = await page.locator('[data-route-leg="kyoto-stop"]').evaluate(el => {
    const line = el as SVGPolylineElement;
    const a = line.points.getItem(0), b = line.points.getItem(1);
    const p = new DOMPoint((a.x + b.x) / 2, (a.y + b.y) / 2).matrixTransform(line.getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  if (isMobile) await page.touchscreen.tap(point.x, point.y); else await page.mouse.click(point.x, point.y);
  const preview = page.getByRole('region', { name: 'Journey preview' });
  await expect(preview).toContainText('140 min');
  await expect(preview).toContainText('RM420.50');
  await expect(preview).toContainText('Direct');
  await expect(page.locator('[data-journey-id="kyoto-stop"]')).toHaveAttribute('data-selected', 'true');
  await preview.getByRole('button', { name: 'Open journey details' }).click();
  await expect(page.locator('[data-journey-id="kyoto-stop"] .japan-connection-details')).toHaveAttribute('open', '');
  const departure = page.getByRole('button', { name: /^Preview journey Osaka.*KIX departure/ });
  await departure.focus(); await page.keyboard.press('Enter');
  await expect(preview).toContainText('KIX departure');
  await expect(preview).toContainText('Not set');
});

test('explore previews do not save until Add to route, then persist with existing plans and budget', async ({ page }) => {
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  await page.getByRole('button', { name: 'Explore cities', exact: true }).click();
  await page.getByRole('button', { name: 'Explore Hiroshima', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'City preview' })).toContainText('Hiroshima');
  await expect(page.locator('.japan-stop')).toHaveCount(3);
  await page.getByLabel('Explore available cities').selectOption('nara');
  await page.getByRole('region', { name: 'City preview' }).getByRole('button', { name: 'Add to route' }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(4);
  await expect(page.getByRole('region', { name: 'Destination preview' })).toContainText('Nara');
  await expect(page.getByRole('region', { name: 'Destination preview' })).toContainText('0 nights');
  await expect(page.getByLabel('Explore available cities').locator('option[value="nara"]')).toHaveCount(0);
  await expect(page.locator('.global-storage-status')).toContainText('All changes saved');
  await page.reload();
  await expect(page.locator('.japan-stop')).toHaveCount(4);
  await expect(page.locator('[data-stop-id="tokyo-stop"] textarea')).toHaveValue('Keep Tokyo plans');
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
});

test('day slider highlights both sides of a transition and the matching journey without saving changes', async ({ page }) => {
  const day = page.getByRole('slider', { name: 'Trip day' });
  await day.focus(); await day.press('Home');
  for (let i = 0; i < 4; i++) await day.press('ArrowRight');
  await expect(day).toHaveAttribute('aria-valuetext', 'Day 4: Tokyo, Kyoto');
  await expect(page.locator('[data-map-marker="tokyo"]')).toHaveAttribute('data-active', 'true');
  await expect(page.locator('[data-map-marker="kyoto"]')).toHaveAttribute('data-active', 'true');
  await expect(page.locator('[data-route-leg="kyoto-stop"]').locator('..')).toHaveAttribute('data-active', 'true');
  await day.press('ArrowRight');
  await expect(day).toHaveAttribute('aria-valuetext', 'Day 5: Kyoto');
  await expect(page.locator('[data-map-marker="tokyo"]')).toHaveAttribute('data-dimmed', 'true');
  await day.press('End');
  await expect(day).toHaveAttribute('aria-valuetext', 'Day 7: Osaka');
  await expect(page.locator('[data-route-leg="departure"]').locator('..')).toHaveAttribute('data-active', 'true');
  await page.reload();
  await expect(day).toHaveAttribute('aria-valuetext', 'All days');
  await expect(page.locator('.japan-nights-status')).toContainText('Planned 6 of 6 budgeted nights');
});

test('expanded map preserves the view, restores focus and scroll, and can hand off to destination editing', async ({ page }) => {
  const expand = page.getByRole('button', { name: 'Expand map', exact: true });
  await expand.scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => window.scrollY);
  await expand.click();
  const dialog = page.getByRole('dialog', { name: 'Expanded Japan route map' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await expect(page.locator('.japan-route-map')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe('hidden');
  await dialog.getByRole('button', { name: 'Zoom in on Japan map', exact: true }).click();
  const view = await dialog.locator('svg.japan-route-map').getAttribute('viewBox');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(expand).toBeFocused();
  await expect(page.locator('.japan-route-map')).toHaveAttribute('viewBox', view!);
  expect(Math.abs(await page.evaluate(() => window.scrollY) - scroll)).toBeLessThanOrEqual(1);
  await expand.click();
  await dialog.getByRole('button', { name: 'Focus stop 2, Kyoto, on map', exact: true }).click();
  await dialog.getByRole('button', { name: 'Edit destination', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const editor = page.getByRole('dialog', { name: 'Kyoto · 京都', exact: true });
  await expect(editor).toBeVisible();
  await expect(editor.getByLabel('Nights', { exact: true })).toHaveValue('2');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
});

test('normal and expanded maps fit all supported widths and themes with keyboard-accessible previews', async ({ page }, testInfo) => {
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await page.getByRole('button', { name: 'Fit route', exact: true }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Expand map', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Expanded Japan route map' });
    await dialog.getByRole('button', { name: 'Focus stop 2, Kyoto, on map', exact: true }).click();
    await expect(dialog.getByRole('region', { name: 'Destination preview' })).toContainText('Kyoto');
    await expect(dialog.getByRole('button', { name: 'Close map', exact: true })).toBeInViewport();
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const clipped = await dialog.locator('button, select, h2, h3').evaluateAll(elements => elements.filter(el => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map(el => el.outerHTML));
    expect(clipped, `clipped at ${width}`).toEqual([]);
    if ([360, 768, 1440].includes(width)) await dialog.screenshot({ path: testInfo.outputPath(`map-expanded-${width}.png`) });
    await dialog.getByRole('button', { name: 'Close map', exact: true }).click();
    await page.locator('.japan-map-card').screenshot({ path: testInfo.outputPath(`map-inline-${width}.png`) });
  }
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await page.getByRole('button', { name: 'Expand map', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Expanded Japan route map' });
  await dialog.screenshot({ path: testInfo.outputPath('map-expanded-light.png') });
  await page.keyboard.press('Escape');
});

test('pinch zoom and pointer dragging do not accidentally activate map features', async ({ page }) => {
  await page.getByRole('button', { name: 'Expand map', exact: true }).click();
  const map = page.locator('.japan-route-map');
  await map.scrollIntoViewIfNeeded();
  const box = (await map.boundingBox())!;
  const before = (await map.getAttribute('viewBox'))!.split(' ').map(Number);
  const x = box.x + box.width * .55, y = box.y + box.height * .4;
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 25, y, id: 1 }, { x: x + 25, y, id: 2 }] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 45, y, id: 1 }, { x: x + 45, y, id: 2 }] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => Number((await map.getAttribute('viewBox'))!.split(' ')[2])).toBeLessThan(before[2]);
  await expect(page.getByRole('region', { name: 'Destination preview' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Journey preview' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit route', exact: true }).click();
  const pin = page.locator('[data-map-marker="tokyo"]');
  const marker = (await pin.boundingBox())!;
  await page.mouse.move(marker.x + marker.width / 2, marker.y + marker.height / 2);
  await page.mouse.down(); await page.mouse.move(marker.x + marker.width / 2 - 40, marker.y + marker.height / 2 + 20, { steps: 8 }); await page.mouse.up();
  await expect(page.getByRole('region', { name: 'Destination preview' })).toHaveCount(0);
  await expect(map).not.toHaveAttribute('viewBox', before.join(' '));
  await page.getByRole('button', { name: 'Close map', exact: true }).click();
});

test('repeated city visits stay distinct and unallocated nights never invent map dates', async ({ page }) => {
  await page.getByRole('button', { name: 'Quick add Tokyo', exact: true }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(4);
  const day = page.getByRole('slider', { name: 'Trip day' });
  await day.focus(); await day.press('End');
  await expect(day).toHaveAttribute('aria-valuetext', 'Day 7: Osaka, Tokyo');
  await page.getByRole('button', { name: 'Preview Tokyo, stop 1,4', exact: true }).click();
  const preview = page.getByRole('region', { name: 'Destination preview' });
  await expect(preview).toContainText('0 nights · Day 7 · day visit');
  await expect(page.locator('.japan-stop').last()).toHaveAttribute('data-selected', 'true');
  for (const row of await page.locator('.japan-stop').all()) {
    await row.locator('.japan-stop-editor-trigger').click();
    const editor = row.locator('dialog');
    await editor.getByLabel('Nights', { exact: true }).fill('0');
    await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  }
  await expect(day).toHaveCount(0);
  await expect(preview).toContainText('Dates not allocated');
  await expect(page.locator('.japan-map-card')).toContainText('Allocate nights to explore your trip day by day.');
});
