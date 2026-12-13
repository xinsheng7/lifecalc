import { expect, test } from '@playwright/test';
import { DEFAULT_TRAVEL_STATE } from '../../src/state/defaults';
import { createTravelScenarioCollection } from '../../src/state/scenarios';
import { mockGoogleMaps } from './google-maps-fixture';
import { mockMapTiles } from './map-tiles-fixture';

let entries: Record<string, string | null>;
test.beforeEach(async ({ page }) => {
  await mockMapTiles(page);
  const travel = structuredClone(DEFAULT_TRAVEL_STATE);
  travel.itinerary = { departureAirport: 'KUL', arrivalAirport: 'NRT', exitAirport: 'KIX', returnAirport: 'KUL', stops: [
    { id: 'tokyo', cityId: 'tokyo', nights: 3, notes: 'Keep Tokyo', highlights: 'My Tokyo plans' },
    { id: 'kyoto', cityId: 'kyoto', nights: 2, notes: 'Keep Kyoto' },
    { id: 'osaka', cityId: 'osaka', nights: 1, notes: 'Keep Osaka' },
  ] };
  entries = { 'lifecalc.travelScenarios': JSON.stringify(createTravelScenarioCollection(travel)) };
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
  await mockGoogleMaps(page);
  await page.goto('/travel/itinerary');
  await expect(page.locator('.japan-stop')).toHaveCount(3);
});

test('loads Google only on request and preserves markers, journey previews, day filtering and fallback', async ({ page }) => {
  await expect(page.locator('script[src*="maps.googleapis.com"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Google Maps', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Find hotels, stations and sights in Japan' })).toBeVisible();
  await expect.poll(() => page.evaluate('window.__googleMapFixture.maps')).toBe(1);
  await page.getByRole('button', { name: 'Preview Tokyo · 東京', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Destination preview' })).toContainText('My Tokyo plans');
  await page.locator('.japan-map-journey-picker > summary').click();
  await page.locator('.japan-map-journey-picker button').nth(1).click();
  await expect(page.getByRole('region', { name: 'Journey preview' })).toContainText('Tokyo');
  const day = page.getByRole('slider', { name: 'Trip day' });
  await day.focus(); await day.press('Home'); for (let i = 0; i < 5; i++) await day.press('ArrowRight');
  await expect(day).toHaveAttribute('aria-valuetext', 'Day 5: Kyoto');
  await expect(page.getByRole('button', { name: 'Preview Tokyo · 東京', exact: true }).locator('span')).toHaveCSS('opacity', '0.35');
  await page.getByRole('button', { name: 'Route overview', exact: true }).click();
  await expect(page.locator('.japan-route-map')).toBeVisible();
  await page.getByRole('button', { name: 'Google Maps', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Find hotels, stations and sights in Japan' })).toBeVisible();
  await expect.poll(() => page.evaluate('window.__googleMapFixture.maps')).toBe(1);
});

test('search saves only references and personal fields to the selected destination and survives reload and reorder', async ({ page }) => {
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  await page.getByRole('button', { name: 'Google Maps', exact: true }).click();
  await page.getByRole('textbox', { name: 'Find hotels, stations and sights in Japan' }).fill('Asakusa');
  await page.getByRole('button', { name: 'Choose fixture place', exact: true }).click();
  const preview = page.getByRole('region', { name: 'Google place preview' });
  await expect(preview).toContainText('Fixture address');
  expect(entries['lifecalc.travelScenarios']).not.toContain('fixture-asakusa');
  await preview.getByLabel('Save to destination', { exact: true }).selectOption('kyoto');
  await preview.getByLabel('Your label (optional)', { exact: true }).fill('My lunch stop');
  await preview.getByLabel('Day within destination (optional)', { exact: true }).fill('2');
  await preview.getByRole('button', { name: 'Save place to itinerary', exact: true }).click();
  await expect(preview.getByRole('button', { name: 'Already saved for this day', exact: true })).toBeDisabled();
  await expect(page.locator('.global-storage-status')).toContainText('All changes saved');
  expect(entries['lifecalc.travelScenarios']).toContain('fixture-asakusa');
  expect(entries['lifecalc.travelScenarios']).toContain('My lunch stop');
  expect(entries['lifecalc.travelScenarios']).not.toContain('Fixture address');
  expect(entries['lifecalc.travelScenarios']).not.toContain('Fixture Asakusa sight');
  await page.reload();
  const stop = page.locator('[data-stop-id="kyoto"]');
  await expect(stop).toContainText('1 saved place');
  await page.getByLabel('Stop 2, Kyoto, more actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Move stop 2, Kyoto, up', exact: true }).click();
  await stop.locator('.japan-stop-editor-trigger').click();
  const drawer = stop.locator('dialog');
  await expect(drawer.getByLabel('Your label for saved place 1', { exact: true })).toHaveValue('My lunch stop');
  await expect(drawer.getByRole('region', { name: 'Saved places' })).toContainText('Day 2');
  await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
  await page.getByRole('button', { name: 'Google Maps', exact: true }).click();
  await expect.poll(() => page.evaluate('window.__googleMapFixture.fetches.length')).toBe(1);
  await page.locator('.google-saved-places > summary').click();
  await page.locator('.google-saved-places').getByRole('button', { name: /^My lunch stop/ }).click();
  await expect(preview).toContainText('Fixture Asakusa sight');
});

test('expanded map reuses its instance and preserves a selected place and keyboard focus', async ({ page }) => {
  await page.getByRole('button', { name: 'Google Maps', exact: true }).click();
  await page.getByRole('textbox', { name: 'Find hotels, stations and sights in Japan' }).fill('Sight');
  await page.getByRole('button', { name: 'Choose fixture place', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Google place preview' })).toBeVisible();
  await page.getByLabel('Your label (optional)', { exact: true }).fill('Draft label');
  await page.getByRole('button', { name: 'Expand map', exact: true }).click();
  const expanded = page.getByRole('dialog', { name: 'Expanded Japan route map', exact: true });
  await expect(expanded).toBeVisible();
  await expect(expanded.getByRole('textbox', { name: 'Find hotels, stations and sights in Japan' })).toBeVisible();
  await expect(expanded.getByRole('region', { name: 'Google place preview' })).toContainText('Fixture Asakusa sight');
  await expect(expanded.getByLabel('Your label (optional)', { exact: true })).toHaveValue('Draft label');
  expect(await page.evaluate('window.__googleMapFixture.maps')).toBe(1);
  await expanded.getByRole('button', { name: 'Close map', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Expand map', exact: true })).toBeFocused();
  await expect(page.getByLabel('Your label (optional)', { exact: true })).toHaveValue('Draft label');
  await expect.poll(() => page.evaluate('window.__googleMapFixture.maps')).toBe(1);
});

test('connection and authorization failures restore the original map without losing trip data', async ({ page }) => {
  await page.route('https://maps.googleapis.com/**', route => route.abort());
  await page.getByRole('button', { name: 'Google Maps', exact: true }).click();
  await expect(page.locator('.japan-map-card')).toContainText('Google Maps could not connect');
  await expect(page.locator('.japan-route-map')).toBeVisible();
  await expect(page.locator('.japan-stop')).toHaveCount(3);
  await page.unroute('https://maps.googleapis.com/**'); await mockGoogleMaps(page);
  await page.getByRole('button', { name: 'Google Maps', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Find hotels, stations and sights in Japan' })).toBeVisible();
  await page.evaluate('window.gm_authFailure()');
  await expect(page.locator('.japan-route-map')).toBeVisible();
  await expect(page.locator('[data-stop-id="tokyo"] textarea')).toHaveValue('Keep Tokyo');
});

test('unavailable Places keeps the map usable and saved references intact', async ({ page }) => {
  const collection = JSON.parse(entries['lifecalc.travelScenarios']!);
  collection.items[0].state.itinerary.stops[0].places = [{ id: 'saved', placeId: 'unavailable', label: 'Keep my reference' }];
  entries['lifecalc.travelScenarios'] = JSON.stringify(collection);
  await page.reload();
  await page.getByRole('button', { name: 'Google Maps', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Find hotels, stations and sights in Japan' })).toBeVisible();
  await page.locator('gmp-place-autocomplete').evaluate(el => el.dispatchEvent(new Event('gmp-error')));
  await expect(page.locator('.google-travel-search')).toContainText('Place search is unavailable');
  await page.locator('.google-saved-places > summary').click();
  await expect(page.locator('.google-saved-places')).toContainText('Saved references are retained');
  expect(entries['lifecalc.travelScenarios']).toContain('Keep my reference');
  await expect(page.locator('.google-travel-map-host')).toBeVisible();
});

test('saved-place label edits and removal are drafts until Save changes', async ({ page }) => {
  const collection = JSON.parse(entries['lifecalc.travelScenarios']!);
  collection.items[0].state.itinerary.stops[0].places = [{ id: 'saved', placeId: 'fixture-asakusa', label: 'Original label', dayOffset: 1 }];
  entries['lifecalc.travelScenarios'] = JSON.stringify(collection);
  await page.reload();
  const stop = page.locator('[data-stop-id="tokyo"]');
  const drawer = stop.locator('dialog');
  await stop.locator('.japan-stop-editor-trigger').click();
  await drawer.getByLabel('Your label for saved place 1', { exact: true }).fill('Discard this label');
  page.once('dialog', dialog => dialog.accept());
  await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
  await stop.locator('.japan-stop-editor-trigger').click();
  await expect(drawer.getByLabel('Your label for saved place 1', { exact: true })).toHaveValue('Original label');
  await drawer.getByLabel('Your label for saved place 1', { exact: true }).fill('My updated label');
  await drawer.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.locator('.global-storage-status')).toContainText('All changes saved');
  expect(entries['lifecalc.travelScenarios']).toContain('My updated label');
  await stop.locator('.japan-stop-editor-trigger').click();
  page.once('dialog', dialog => dialog.accept());
  await drawer.getByRole('button', { name: 'Remove saved place 1', exact: true }).click();
  page.once('dialog', dialog => dialog.accept());
  await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(stop).toContainText('1 saved place');
  await stop.locator('.japan-stop-editor-trigger').click();
  page.once('dialog', dialog => dialog.accept());
  await drawer.getByRole('button', { name: 'Remove saved place 1', exact: true }).click();
  await drawer.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(stop).not.toContainText('1 saved place');
  await expect(page.locator('.global-storage-status')).toContainText('All changes saved');
  expect(entries['lifecalc.travelScenarios']).not.toContain('fixture-asakusa');
});

test('responsive map and place forms fit normal and expanded layouts in both themes', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Google Maps', exact: true }).click();
  await page.getByRole('textbox', { name: 'Find hotels, stations and sights in Japan' }).fill('Place');
  await page.getByRole('button', { name: 'Choose fixture place', exact: true }).click();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Expand map', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Expanded Japan route map', exact: true });
    await expect(dialog.getByRole('region', { name: 'Google place preview' })).toBeVisible();
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const clipped = await dialog.locator('button, select, input, h2').evaluateAll(elements => elements.filter(el => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map(el => el.outerHTML));
    expect(clipped).toEqual([]);
    if ([360, 768, 1440].includes(width)) await dialog.screenshot({ path: info.outputPath(`google-sdk-fixture-${width}.png`) });
    if (width === 360) await dialog.getByRole('region', { name: 'Google place preview' }).screenshot({ path: info.outputPath('google-place-panel-360.png') });
    await dialog.getByRole('button', { name: 'Close map', exact: true }).click();
  }
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await page.getByRole('button', { name: 'Expand map', exact: true }).click();
  await page.getByRole('dialog', { name: 'Expanded Japan route map', exact: true }).screenshot({ path: info.outputPath('google-sdk-fixture-light.png') });
});
