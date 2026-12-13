import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { DEFAULT_TRAVEL_STATE } from '../../src/state/defaults';
import { createTravelScenarioCollection } from '../../src/state/scenarios';
import { mockMapTiles } from './map-tiles-fixture';

async function openStopEditor(stop: Locator) {
  const active = stop.page().locator('.japan-stop-editor[open]');
  if (await active.count()) await active.getByRole('button', { name: 'Save changes', exact: true }).click();
  await stop.locator('.japan-stop-editor-trigger').click();
}

test.beforeEach(async ({ page }) => {
  await mockMapTiles(page);
  const travel = structuredClone(DEFAULT_TRAVEL_STATE);
  travel.itinerary = { departureAirport: 'KUL', arrivalAirport: 'NRT', exitAirport: 'KIX', returnAirport: 'KUL', stops: [
    { id: 'tokyo-stop', cityId: 'tokyo', nights: 3, notes: 'Asakusa and Shibuya' },
    { id: 'kyoto-stop', cityId: 'kyoto', nights: 2, notes: 'Temples and food' },
    { id: 'osaka-stop', cityId: 'osaka', nights: 1, notes: 'Namba' },
  ] };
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
});

test('route summary reflects saved plans and remains usable across widths', async ({ page }) => {
  await page.goto('/travel/itinerary');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const summary = page.locator('.japan-route-summary');
    if (!(await summary.evaluate(el => (el as HTMLDetailsElement).open))) await summary.locator('summary').click();
    const text = page.getByLabel('Itinerary summary');
    await expect(text).toHaveValue(/Asakusa and Shibuya/);
    await expect(text).toHaveValue(/fare not set/);
    await expect(page.getByRole('button', { name: 'Copy itinerary' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBeTruthy();
  }
});

test('stop fields, add search, safe removal and confirmed budget syncing preserve saved plans', async ({ page }) => {
  await page.goto('/travel/itinerary');
  const first = page.locator('.japan-stop').first();
  await expect(first.getByLabel('Nights', { exact: true })).toHaveValue('3');
  await expect(first.getByLabel('Plans', { exact: true })).toHaveValue('Asakusa and Shibuya');
  await expect(first.locator('.japan-stop-heading h3')).toHaveText('Tokyo · 東京');
  await expect(page.getByLabel('Find a place in Japan')).toHaveCount(0);
  const positions = await page.evaluate(() => ({ stops: document.querySelector('.japan-stop-list')!.getBoundingClientRect().y, add: document.querySelector('.japan-add-toolbar')!.getBoundingClientRect().y }));
  expect(positions.add).toBeLessThan(positions.stops);
  await openStopEditor(first);
  await first.getByLabel('Nights', { exact: true }).fill('4');
  await first.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.locator('.japan-nights-status')).toContainText('Planned 7 of 6 budgeted nights');
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Use itinerary nights in budget' }).click();
  await expect(page.locator('.japan-nights-status')).toContainText('Planned 7 of 6 budgeted nights');
  page.once('dialog', async dialog => { expect(dialog.message()).toContain('from 6 to 7'); await dialog.accept(); });
  await page.getByRole('button', { name: 'Use itinerary nights in budget' }).click();
  await expect(page.locator('.japan-nights-status')).toContainText('Planned 7 of 7 budgeted nights');
  await page.getByLabel('Stop 1, Tokyo, more actions', { exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Remove stop 1, Tokyo', exact: true })).not.toBeVisible();
  await page.getByLabel('Stop 1, Tokyo, more actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Remove stop 1, Tokyo', exact: true }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(2);
  const undo = page.locator('.japan-itinerary-toast .undo-notice');
  await expect(undo).toBeVisible();
  await expect(undo.getByRole('button', { name: 'Undo', exact: true })).toBeInViewport();
  await undo.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(first.getByLabel('Plans', { exact: true })).toHaveValue('Asakusa and Shibuya');
  await expect(first.getByLabel('Nights', { exact: true })).toHaveValue('4');
  await page.getByRole('button', { name: '+ Add stop', exact: true }).click();
  const search = page.getByLabel('Find a place in Japan');
  await expect(search).toBeFocused();
  await search.fill('広島');
  await search.press('Enter');
  await expect(page.locator('.japan-stop')).toHaveCount(4);
  await search.press('Escape');
  await expect(page.getByRole('button', { name: '+ Add stop', exact: true })).toBeFocused();
  await page.reload();
  await expect(first.getByLabel('Plans', { exact: true })).toHaveValue('Asakusa and Shibuya');
  await expect(page.locator('.japan-stop')).toHaveCount(4);
  await expect(page.locator('.japan-nights-status')).toContainText('Planned 7 of 7 budgeted nights');
  await page.getByRole('tab', { name: 'Trip budget', exact: true }).click();
  await expect(page.getByLabel('Nights', { exact: true })).toHaveValue('7');
  await expect(page.getByLabel('Days', { exact: true })).toHaveValue('7');
  await page.getByLabel('Destination', { exact: true }).fill('Penang, Malaysia');
  await page.getByRole('tab', { name: 'Japan itinerary' }).click();
  await expect(page.getByRole('note')).toContainText('Japan-only planner');
  await expect(page.locator('.japan-stop')).toHaveCount(4);
  await expect(first.getByLabel('Plans', { exact: true })).toHaveValue('Asakusa and Shibuya');
  await expect(page.getByRole('button', { name: 'Use itinerary nights in budget' })).toBeDisabled();
});

test('eight stops fit 360px with named padded map markers, ordered line steps and conditional legends', async ({ page }, testInfo) => {
  await page.goto('/travel/itinerary');
  await page.getByRole('button', { name: 'Route overview', exact: true }).click();
  await page.getByRole('button', { name: '+ Add stop', exact: true }).click();
  const search = page.getByLabel('Find a place in Japan');
  for (const city of ['Nara', 'Kobe', 'Hiroshima', 'Sapporo', 'Naha']) {
    await search.fill(city);
    await page.getByRole('button', { name: new RegExp(`^Add ${city}.*to itinerary$`) }).click();
  }
  await search.press('Escape');
  await expect(page.locator('.japan-stop')).toHaveCount(8);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const clipped = await page.locator('.japan-itinerary-workspace').evaluate(root => [...root.querySelectorAll('button, input, textarea, h2, h3')].filter(el => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map(el => el.outerHTML));
    expect(clipped, `Clipped at ${width}px`).toEqual([]);
    await page.getByRole('button', { name: 'Fit route', exact: true }).click();
    const boxes = await page.locator('.japan-route-map').evaluate(svg => {
      const view = (svg as SVGSVGElement).viewBox.baseVal;
      return [...svg.querySelectorAll('[data-map-label] rect')].map(rect => {
        const box = (rect as SVGRectElement).getBBox();
        return { left: box.x >= view.x, right: box.x + box.width <= view.x + view.width, top: box.y >= view.y, bottom: box.y + box.height <= view.y + view.height };
      });
    });
    expect(boxes.length).toBe(8);
    expect(boxes.every(box => Object.values(box).every(Boolean))).toBe(true);
    await expect(page.locator('[data-map-label="tokyo"]')).toContainText('東京');
    await expect(page.locator('[data-map-label="hiroshima"]')).toContainText('Hiroshima');
    await expect(page.getByLabel('Visible map features')).toContainText('Flight connection');
    if ([360, 1440].includes(width)) {
      await page.locator('h1').scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`japan-eight-stops-${width}.png`), fullPage: true });
      await page.locator('.japan-map-card').screenshot({ path: testInfo.outputPath(`japan-eight-map-${width}.png`) });
    }
  }
  const hiroshimaConnection = page.locator('.japan-journey-connection').filter({ has: page.locator('.japan-leg-route', { hasText: 'Kobe' }) }).filter({ has: page.locator('.japan-leg-route', { hasText: 'Hiroshima' }) });
  await expect(hiroshimaConnection.locator('.japan-journey-steps')).toContainText('Okayama · 岡山');
  await expect(hiroshimaConnection.locator('.japan-journey-steps')).toContainText('Sanyo Shinkansen');
  await page.getByRole('button', { name: 'Focus stop 1, Tokyo, on map' }).click();
  await expect(page.getByLabel('Visible map features')).not.toContainText('Flight connection');
});

test('itinerary editing preserves budget layout and all Travel tabs share the same header', async ({ page }) => {
  await page.goto('/travel/budget');
  await expect(page.locator('.travel-budget-card')).toBeVisible();
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    const budget = page.locator('.travel-budget-card');
    const stableMarkup = (html: string) => html.replace(/_r_[a-z0-9]+_/g, 'tooltip-id');
    const before = stableMarkup(await budget.innerHTML());
    const total = await page.locator('.travel-primary-budget').textContent();
    await page.getByRole('tab', { name: 'Japan itinerary' }).click();
    await expect(page.locator('.travel-primary-budget')).toHaveText(total!);
    await openStopEditor(page.locator('.japan-stop').first());
    await page.locator('.japan-stop').first().getByLabel('Plans', { exact: true }).fill('Extended visit');
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    await page.getByRole('tab', { name: 'Compare transport' }).click();
    await expect(page.locator('.travel-primary-budget')).toHaveText(total!);
    await page.getByRole('tab', { name: 'Trip budget', exact: true }).click();
    expect(stableMarkup(await budget.innerHTML())).toBe(before);
  }
});

test('zero nights cannot replace the budget, and the map supports dragging, zooming and reset', async ({ page }) => {
  await page.goto('/travel/itinerary');
  await page.getByRole('button', { name: 'Route overview', exact: true }).click();
  await expect(page.getByLabel('Nights', { exact: true })).toHaveCount(3);
  for (const stop of await page.locator('.japan-stop').all()) {
    await openStopEditor(stop);
    await stop.getByLabel('Nights', { exact: true }).fill('0');
    await stop.getByRole('button', { name: 'Save changes', exact: true }).click();
  }
  await expect(page.getByRole('button', { name: 'Use itinerary nights in budget' })).toBeDisabled();
  await expect(page.locator('.japan-nights-status')).toContainText('Planned 0 of 6 budgeted nights');
  await expect(page.locator('.japan-quick-add button').first()).toContainText('+ Tokyo');
  await page.setViewportSize({ width: 1440, height: 950 });
  const map = page.locator('.japan-route-map');
  await map.scrollIntoViewIfNeeded();
  const initial = await map.getAttribute('viewBox');
  const box = (await map.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 55, box.y + box.height / 2 + 35, { steps: 5 });
  await page.mouse.up();
  expect(await map.getAttribute('viewBox')).not.toBe(initial);
  await page.getByRole('button', { name: 'Fit route', exact: true }).click();
  await expect(map).toHaveAttribute('viewBox', initial!);
  await page.getByRole('button', { name: 'Zoom in on Japan map' }).click();
  expect(Number((await map.getAttribute('viewBox'))!.split(' ')[2])).toBeLessThan(Number(initial!.split(' ')[2]));
  await page.getByRole('button', { name: 'Zoom out on Japan map' }).click();
  await expect(map).toHaveAttribute('viewBox', initial!);
  await map.hover();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, -240);
  await expect.poll(async () => Number((await map.getAttribute('viewBox'))!.split(' ')[2])).toBeLessThan(Number(initial!.split(' ')[2]));
  const zoomedWidth = Number((await map.getAttribute('viewBox'))!.split(' ')[2]);
  await page.mouse.wheel(0, 160);
  await expect.poll(async () => Number((await map.getAttribute('viewBox'))!.split(' ')[2])).toBeGreaterThan(zoomedWidth);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  await page.getByRole('button', { name: 'Fit route', exact: true }).click();
  await map.focus(); await page.keyboard.press('ArrowRight');
  expect(await map.getAttribute('viewBox')).not.toBe(initial);
  await page.keyboard.press('Home'); await expect(map).toHaveAttribute('viewBox', initial!);
  expect(await page.locator('.japan-route-column').evaluate(el => getComputedStyle(el).position)).toBe('sticky');
  await page.setViewportSize({ width: 360, height: 950 });
  const order = await page.evaluate(() => ['.japan-stops-card', '.japan-transport-card', '.japan-map-card'].map(selector => document.querySelector(selector)!.getBoundingClientRect().top));
  expect(order[0]).toBeLessThan(order[1]); expect(order[1]).toBeLessThan(order[2]);
  const chips = page.locator('.japan-quick-add');
  await expect(page.locator('.japan-quick-add-wrap')).toHaveClass(/fade-end/);
  await chips.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  await expect(page.locator('.japan-quick-add-wrap')).toHaveClass(/fade-start/);
  await expect(page.locator('.japan-quick-add-wrap')).not.toHaveClass(/fade-end/);
});
