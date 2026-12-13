import { expect, test } from '@playwright/test';
import { DEFAULT_TRAVEL_STATE } from '../../src/state/defaults';
import { createTravelScenarioCollection } from '../../src/state/scenarios';
import { mockMapTiles } from './map-tiles-fixture';

test.beforeEach(async ({ page }) => {
  const travel = structuredClone(DEFAULT_TRAVEL_STATE);
  travel.itinerary = { departureAirport: '', arrivalAirport: 'NRT', exitAirport: 'KIX', returnAirport: '', stops: [
    { id: 'tokyo', cityId: 'tokyo', nights: 3, notes: 'Keep Tokyo', highlights: 'My sights' },
    { id: 'kyoto', cityId: 'kyoto', nights: 2, notes: 'Keep Kyoto' },
    { id: 'osaka', cityId: 'osaka', nights: 1, notes: 'Keep Osaka' },
  ] };
  const entries: Record<string, string | null> = { 'lifecalc.travelScenarios': JSON.stringify(createTravelScenarioCollection(travel)) };
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 1 } });
    if (path.endsWith('/batch')) { for (const [key, change] of Object.entries(route.request().postDataJSON().changes as Record<string, { value: string | null }>)) entries[key] = change.value; return route.fulfill({ json: { saved: true } }); }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await mockMapTiles(page);
  await page.goto('/travel/itinerary');
  await expect(page.locator('.japan-stop')).toHaveCount(3);
  await expect(page.locator('.street-map-host')).toHaveAttribute('data-zoom', /\d+/);
});

test('opens a real embedded map without a key or setup screen and links pins to destination editing', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Map', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Google Maps', exact: true })).toHaveCount(0);
  await expect(page.locator('script[src*="maps.googleapis.com"]')).toHaveCount(0);
  await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible();
  await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
  const pin = page.getByRole('button', { name: 'Preview Tokyo · 東京', exact: true });
  await pin.click();
  const preview = page.getByRole('region', { name: 'Destination preview' });
  await expect(preview).toContainText('My sights');
  await expect(page.locator('[data-stop-id="tokyo"]')).toHaveAttribute('data-selected', 'true');
  await preview.getByRole('button', { name: 'Edit destination', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Tokyo · 東京', exact: true });
  await expect(drawer.getByLabel('Plans', { exact: true })).toHaveValue('Keep Tokyo');
  await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
});

test('destination search focuses existing stops and adds new cities only after confirmation by Add to route', async ({ page }) => {
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  const search = page.getByRole('searchbox', { name: 'Find a destination', exact: true });
  await search.fill('京都');
  await page.getByLabel('Destination search results').getByRole('button', { name: /Kyoto/ }).click();
  await expect(page.locator('.street-map-host')).toHaveAttribute('data-zoom', '11');
  await expect(page.getByRole('region', { name: 'Destination preview' })).toContainText('Kyoto');
  await search.fill('Hiroshima');
  await page.getByLabel('Destination search results').getByRole('button', { name: /Hiroshima/ }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(3);
  await page.getByRole('region', { name: 'City preview' }).getByRole('button', { name: 'Add to route', exact: true }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Preview Hiroshima · 広島', exact: true })).toBeVisible();
  await expect(page.locator('.global-storage-status')).toContainText('All changes saved');
  await page.reload();
  await expect(page.locator('.japan-stop')).toHaveCount(4);
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
});

test('zoom, day filtering and expanded mode retain the current map view', async ({ page }) => {
  const host = page.locator('.street-map-host');
  const before = Number(await host.getAttribute('data-zoom'));
  await page.getByRole('button', { name: 'Zoom in on Japan map', exact: true }).click();
  await expect(host).toHaveAttribute('data-zoom', String(before + 1));
  const center = await host.getAttribute('data-center');
  await page.getByRole('button', { name: 'Expand map', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Expanded Japan route map', exact: true });
  await expect(host).toHaveAttribute('data-zoom', String(before + 1));
  await expect(host).toHaveAttribute('data-center', center!);
  await dialog.getByRole('button', { name: 'Close map', exact: true }).click();
  await expect(host).toHaveAttribute('data-zoom', String(before + 1));
  const day = page.getByRole('slider', { name: 'Trip day', exact: true });
  await day.focus(); await day.press('Home'); for (let i = 0; i < 5; i++) await day.press('ArrowRight');
  await expect(day).toHaveAttribute('aria-valuetext', 'Day 5: Kyoto');
  await expect(page.locator('[data-street-city="tokyo"]')).toHaveCSS('opacity', '0.4');
  await page.locator('[data-street-city="kyoto"]').focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Destination preview' })).toContainText('Kyoto');
});

test('failed tile connections fall back to the route overview and retain saved plans', async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', route => route.abort());
  await page.reload();
  await expect(page.locator('.japan-route-map')).toBeVisible();
  await expect(page.locator('.japan-map-card')).toContainText('Street map tiles are unavailable');
  await expect(page.locator('[data-stop-id="tokyo"] textarea')).toHaveValue('Keep Tokyo');
  await expect(page.locator('.japan-stop')).toHaveCount(3);
});

test('map, destination controls and attribution fit phone and desktop widths in both themes', async ({ page }, info) => {
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Expand map', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Expanded Japan route map', exact: true });
    await expect(dialog.locator('.leaflet-control-attribution')).toBeVisible();
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const clipped = await dialog.locator('button, input').evaluateAll(elements => elements.filter(el => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map(el => el.outerHTML));
    expect(clipped).toEqual([]);
    if ([360, 1440].includes(width)) await dialog.screenshot({ path: info.outputPath(`embedded-map-tile-fixture-${width}.png`) });
    await dialog.getByRole('button', { name: 'Close map', exact: true }).click();
  }
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await page.getByRole('button', { name: 'Expand map', exact: true }).click();
  await page.getByRole('dialog', { name: 'Expanded Japan route map', exact: true }).screenshot({ path: info.outputPath('embedded-map-tile-fixture-light.png') });
});
