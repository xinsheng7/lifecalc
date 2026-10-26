import { expect, test } from '@playwright/test';
import { DEFAULT_TRAVEL_STATE } from '../../src/state/defaults';
import { createTravelScenarioCollection } from '../../src/state/scenarios';

test.beforeEach(async ({ page }) => {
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



test('shared overview has four metrics, clear Travel actions, and one refreshable rate date', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', route => route.fulfill({ json: { rate: .02522, date: '2026-10-16' } }));
  await page.goto('/travel/budget');
  await expect(page.locator('.travel-header-metric')).toHaveCount(4);
  await expect(page.locator('.travel-header-metric').nth(0)).toHaveText('Duration7 days / 6 nights');
  await expect(page.locator('.travel-header-per-person')).toContainText('RM5,783.80');
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  await page.locator('.travel-header-exchange > summary').click();
  await page.getByRole('button', { name: 'Refresh display rate', exact: true }).click();
  await expect(page.locator('.budget-rate-provenance')).toContainText('Rate as of 16 Oct 2026 · ¥39.65 per RM1');
  await expect(page.getByText('Rate as of', { exact: false })).toHaveCount(1);
  await expect(page.locator('.budget-rate-rounding')).toContainText('full stored rate (1 JPY = RM0.02522)');
  await expect(page.locator('.travel-header-exchange > summary .budget-currency-equivalent')).toHaveText(`≈ ¥${(11567.60 / .02522).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
  await page.getByRole('button', { name: 'Travel actions', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Edit trip expenses' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Add itinerary stop' }).click();
  await expect(page.getByLabel('Find a place in Japan')).toBeFocused();
  await page.getByLabel('Find a place in Japan').fill('Hiroshima');
  await page.getByRole('button', { name: 'Add Hiroshima to itinerary', exact: true }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(4);
  await page.getByRole('button', { name: 'Travel actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add itinerary stop' }).click();
  await expect(page.getByLabel('Find a place in Japan')).toBeFocused();
  await expect(page.locator('.global-storage-status')).toContainText('All changes saved');
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
});

test('stop summary uses budget costs and relative days, retains richer plans, and never alters budget values', async ({ page }) => {
  await page.goto('/travel/itinerary');
  const stop = page.locator('[data-stop-id="tokyo-stop"]');
  await expect(stop.locator('.japan-stop-content > .japan-stop-facts')).toContainText('RM1,488.00');
  await expect(stop.locator('.japan-stop-days')).toHaveText('Day 1 – Day 4');
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  await stop.getByLabel('Edit stop 1, Tokyo', { exact: true }).click();
  await stop.getByLabel('Main sights', { exact: true }).fill('Shibuya Sky, Akihabara, Asakusa, Shinjuku');
  await stop.getByLabel('Arrival method', { exact: true }).fill('Shinkansen · planned');
  await stop.getByLabel('Use a different nightly stay estimate').check();
  await stop.getByLabel('Nightly stay estimate', { exact: true }).fill('700.123456');
  await stop.getByLabel('Nights', { exact: true }).fill('4');
  await stop.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(stop.locator('.japan-stop-content > .japan-stop-facts')).toContainText('RM2,800.49');
  await expect(stop.locator('.japan-stop-highlights')).toContainText('Shibuya Sky');
  await expect(stop.getByLabel('Arrival method', { exact: true })).toHaveValue('Shinkansen · planned');
  await expect(stop.getByText('Ready', { exact: true })).toBeVisible();
  await page.getByLabel('Stop 1, Tokyo, more actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Move stop 1, Tokyo, down', exact: true }).click();
  await expect(stop.locator('.japan-stop-days')).toHaveText('Day 3 – Day 7');
  await page.reload();
  await expect(stop.locator('.japan-stop-highlights')).toContainText('Akihabara');
  await expect(stop.locator('.japan-stop-content > .japan-stop-facts')).toContainText('RM2,800.49');
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
  await expect(page.locator('.japan-nights-status')).toContainText('Planned 7 of 6 budgeted nights');
  await page.getByLabel('Stop 2, Tokyo, more actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Remove stop 2, Tokyo', exact: true }).click();
  await page.locator('.japan-itinerary-toast').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(stop.locator('.japan-stop-highlights')).toContainText('Akihabara');
  await expect(stop.locator('.japan-stop-content > .japan-stop-facts')).toContainText('RM2,800.49');
});

test('city timeline distinguishes via points and preserves user estimates only for the matching journey', async ({ page }) => {
  await page.goto('/travel/itinerary');
  const leg = page.locator('.japan-journey-connection').filter({ has: page.locator('.japan-leg-route', { hasText: 'Tokyo' }) }).filter({ has: page.locator('.japan-leg-route', { hasText: 'Kyoto' }) });
  await expect(leg.locator('.japan-city-timeline')).toContainText('Via city · train change not confirmed');
  await expect(leg.locator('.japan-city-timeline')).toContainText('Tokaido Shinkansen');
  await expect(leg.locator('.japan-journey-empty')).toContainText('Journey estimates not added');
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  if (await leg.locator('.japan-connection-disclosure').getAttribute('open') === null) await leg.locator('.japan-connection-disclosure > summary').click();
  await leg.getByText(/^(Edit journey estimates|\+ Add estimates)$/).click();
  await leg.getByLabel('Travel time estimate', { exact: true }).fill('148');
  await leg.getByLabel('Fare estimate per person', { exact: true }).fill('450.50');
  await leg.getByLabel('Transfer count estimate', { exact: true }).fill('0');
  await expect(leg.locator('.japan-journey-estimate')).toContainText('148 min');
  await expect(leg.locator('.japan-journey-estimate')).toContainText('RM450.50');
  await expect(leg.locator('.japan-journey-estimate')).toContainText('Direct');
  await page.reload();
  await expect(leg.locator('.japan-journey-estimate')).toContainText('RM450.50');
  await page.getByLabel('Stop 2, Kyoto, more actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Move stop 2, Kyoto, down', exact: true }).click();
  await expect(page.locator('.japan-journey-timeline')).not.toContainText('Direct');
  await page.getByLabel('Stop 3, Kyoto, more actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Move stop 3, Kyoto, up', exact: true }).click();
  await expect(leg.locator('.japan-journey-estimate')).toContainText('Direct');
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
});

test('richer stop cards, timeline and overview remain readable at 360–1440px', async ({ page }, testInfo) => {
  await page.goto('/travel/itinerary');
  const stop = page.locator('[data-stop-id="tokyo-stop"]');
  await stop.getByLabel('Edit stop 1, Tokyo', { exact: true }).click();
  await stop.getByLabel('Main sights', { exact: true }).fill('Shibuya Sky, Akihabara, Asakusa, Shinjuku and a very long description of museums and neighbourhoods · 東京');
  await stop.getByLabel('Use a different nightly stay estimate').check();
  await stop.getByLabel('Nightly stay estimate', { exact: true }).fill('123456789012.123456');
  await stop.getByLabel('Nightly stay estimate', { exact: true }).blur();
  await stop.getByRole('button', { name: 'Save changes', exact: true }).click();
  const journey = page.locator('.japan-journey-connection').nth(1);
  if (await journey.locator('.japan-connection-disclosure').getAttribute('open') === null) await journey.locator('.japan-connection-disclosure > summary').click();
  await journey.getByText(/^(Edit journey estimates|\+ Add estimates)$/).click();
  await journey.getByLabel('Fare estimate per person', { exact: true }).fill('123456789012.12');
  await journey.getByLabel('Travel time estimate', { exact: true }).fill('1234567890');
  await journey.getByText(/^(Edit journey estimates|\+ Add estimates)$/).click();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const clipped = await page.locator('.travel-page').evaluate(root => [...root.querySelectorAll('strong, dd, summary, select, button')].filter(el => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map(el => ({ text: el.textContent, class: el.className })));
    expect(clipped, `Clipped at ${width}px`).toEqual([]);
    if ([360, 1440].includes(width)) {
      await page.locator('h1').scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`travel-rich-${width}.png`), fullPage: true });
      await stop.screenshot({ path: testInfo.outputPath(`stop-rich-${width}.png`) });
    }
  }
});

test('visual state, accessible explanations and route progress replace repeated prose', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 950 });
  await page.goto('/travel/budget');
  await expect(page.locator('.budget-summary-current')).toHaveCount(0);
  await expect(page.locator('.budget-total-row')).toContainText('Total estimate');
  await page.locator('.budget-section').filter({ has: page.locator('summary', { hasText: 'Currency settings' }) }).locator('summary').click();
  const help = page.getByRole('button', { name: 'About currency settings', exact: true });
  await help.click();
  const tip = page.getByRole('tooltip').filter({ hasText: 'Also show in: adds an approximate conversion' });
  await expect(tip).toBeVisible();
  const box = (await tip.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(360);
  await page.keyboard.press('Escape'); await expect(tip).not.toBeVisible();
  await page.getByRole('button', { name: 'Set budget target', exact: true }).click();
  await page.getByLabel('Budget target', { exact: true }).fill('10000');
  await expect(page.getByRole('progressbar', { name: 'Budget target used', exact: true })).toHaveAttribute('value', '100');
  await expect(page.locator('.budget-target-usage')).toContainText('116% of target');
  await page.getByRole('tab', { name: 'Japan itinerary' }).click();
  const stop = page.locator('[data-stop-id="tokyo-stop"]');
  await expect(stop.getByText('Needs planning', { exact: true })).toBeVisible();
  await expect(stop.getByText('No sights yet', { exact: true })).not.toBeVisible();
  await expect(stop.locator('.japan-stop-content > .travel-itinerary-note')).toHaveCount(0);
  await stop.getByRole('button', { name: 'About stop 1, Tokyo, stay estimate', exact: true }).click();
  await expect(page.getByRole('tooltip').filter({ hasText: '496 × 3 nights' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Trip planning progress', exact: true })).toBeVisible();
  await expect(page.locator('.japan-progress-nights')).toHaveText('6 / 6 nights allocated');
  await expect(page.locator('.japan-route-budget')).toContainText('RM2,976.00');
  await expect(page.locator('.japan-progress-coverage')).toHaveText('0 / 4 journeys priced');
  const leg = page.locator('.japan-journey-connection').filter({ has: page.locator('.japan-leg-route', { hasText: 'Tokyo' }) }).filter({ has: page.locator('.japan-leg-route', { hasText: 'Kyoto' }) });
  await expect(leg.locator('.japan-city-timeline')).not.toBeVisible();
  await expect(leg.locator('.japan-journey-comparison')).toHaveCount(0);
  await leg.locator('.japan-connection-disclosure > summary').click();
  await expect(leg.locator('.japan-journey-empty')).toBeVisible();
  await leg.getByText('Route details', { exact: true }).click();
  await expect(leg.locator('.japan-city-timeline')).toBeVisible();
  await leg.getByText('Route details', { exact: true }).click();
  await leg.getByText(/^(Edit journey estimates|\+ Add estimates)$/).click();
  await leg.getByLabel('Fare estimate per person', { exact: true }).fill('500.25');
  await expect(page.locator('.japan-route-budget')).toContainText('RM500.25');
  await expect(page.locator('.japan-progress-coverage')).toHaveText('1 / 4 journeys priced');
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText('RM11,567.60');
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await page.locator('h1').scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`hierarchy-${width}.png`), fullPage: true });
    await stop.screenshot({ path: testInfo.outputPath(`hierarchy-stop-${width}.png`) });
  }
});

test('compact stops disclose details, selection is unique, and planning tasks open the right editor', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 360, height: 950 });
  await page.goto('/travel/itinerary');
  const stops = page.locator('.japan-stop');
  await expect(page.locator('.japan-stop[data-selected="true"]')).toHaveCount(0);
  await expect(page.locator('.japan-task-count')).toHaveText('1 / 3');
  await page.getByRole('button', { name: 'Focus stop 2, Kyoto, on map', exact: true }).click();
  await expect(page.locator('.japan-stop[data-selected="true"]')).toHaveCount(1);
  await expect(page.locator('[data-stop-id="kyoto-stop"]')).toHaveAttribute('data-selected', 'true');
  await page.getByRole('button', { name: /Add sightseeing plans/ }).click();
  await expect(stops.first().getByLabel('Main sights', { exact: true })).toBeFocused();
  for (const stop of await stops.all()) {
    const editor = stop.locator('.japan-stop-editor');
    if (await editor.getAttribute('open') === null) await stop.locator('.japan-stop-editor-trigger').click();
    await stop.getByLabel('Main sights', { exact: true }).fill('Temples, neighbourhoods and museums');
    await stop.getByRole('button', { name: 'Save changes', exact: true }).click();
  }
  await expect(page.locator('.japan-task-count')).toHaveText('2 / 3');
  await page.getByRole('button', { name: /Estimate 4 journeys/ }).click();
  await expect(page.locator('.japan-journey-connection').first().getByLabel('Travel time estimate', { exact: true })).toBeFocused();
  for (const leg of await page.locator('.japan-journey-connection').all()) {
    if (await leg.locator('.japan-connection-disclosure').getAttribute('open') === null) await leg.locator('.japan-connection-disclosure > summary').click();
    const editor = leg.locator('.japan-journey-estimate details');
    if (!(await editor.evaluate(el => (el as HTMLDetailsElement).open))) await editor.locator('summary').click();
    await leg.getByLabel('Travel time estimate', { exact: true }).fill('0');
    await leg.getByLabel('Fare estimate per person', { exact: true }).fill('0');
    await leg.getByLabel('Transfer count estimate', { exact: true }).fill('0');
    await editor.locator('summary').click();
  }
  await expect(page.locator('.japan-task-count')).toHaveText('3 / 3');
  await expect(page.getByRole('progressbar', { name: 'Planning tasks complete' })).toHaveAttribute('value', '3');
  for (const stop of await stops.all()) {
    await stop.locator('.japan-stop-editor-trigger').click();
    await stop.getByLabel('Nights', { exact: true }).fill('0');
    await stop.getByRole('button', { name: 'Save changes', exact: true }).click();
  }
  await expect(page.locator('.japan-task-count')).toHaveText('2 / 3');
  await expect(page.locator('.japan-stop-days')).toHaveCount(0);
  await expect(page.locator('.japan-stop-summary-line').filter({ hasText: 'Needs planning' })).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Use itinerary nights in budget' })).toBeDisabled();
  for (const stop of await stops.all()) expect((await stop.boundingBox())!.height).toBeLessThan(280);
  await stops.first().screenshot({ path: testInfo.outputPath('compact-zero-stop-360.png') });
  await page.getByRole('button', { name: /Allocate 6 budgeted nights/ }).click();
  await expect(stops.first().getByLabel('Nights', { exact: true })).toBeFocused();
  await page.reload();
  await expect(page.locator('.japan-stop-days')).toHaveCount(0);
  await expect(page.locator('.japan-stop-summary-line').filter({ hasText: 'Needs planning' })).toHaveCount(3);
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText('RM11,567.60');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    if ([360, 1440].includes(width)) {
      await page.locator('h1').scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`compact-default-${width}.png`), fullPage: true });
      await page.locator('.travel-dashboard-header').screenshot({ path: testInfo.outputPath(`compact-header-${width}.png`) });
      await page.locator('.japan-trip-progress').screenshot({ path: testInfo.outputPath(`compact-progress-${width}.png`) });
    }
  }
});

test('journey order, drawer save/cancel and modal focus keep browsing separate from editing', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/travel/itinerary');
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  const order = await page.locator('.japan-journey-timeline > li').evaluateAll(rows => rows.map(row => row.classList.contains('japan-stop') ? row.getAttribute('data-stop-id') : `journey:${row.getAttribute('data-journey-id')}`));
  expect(order).toEqual(['journey:arrival', 'tokyo-stop', 'journey:kyoto-stop', 'kyoto-stop', 'journey:osaka-stop', 'osaka-stop', 'journey:departure']);
  const stop = page.locator('[data-stop-id="tokyo-stop"]');
  await stop.locator('.japan-stop-editor-trigger').scrollIntoViewIfNeeded();
  const before = await page.locator('.japan-stop-heading').evaluateAll(rows => rows.map(row => row.getBoundingClientRect().y));
  const scroll = await page.evaluate(() => window.scrollY);
  await stop.locator('.japan-stop-editor-trigger').click();
  const drawer = page.getByRole('dialog', { name: 'Tokyo · 東京', exact: true });
  await expect(drawer).toBeVisible();
  expect(await page.locator('.japan-stop-heading').evaluateAll(rows => rows.map(row => row.getBoundingClientRect().y))).toEqual(before);
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  await stop.getByLabel('Nights', { exact: true }).fill('5');
  await expect(page.locator('.japan-nights-status')).toContainText('Planned 6 of 6');
  page.once('dialog', dialog => dialog.dismiss());
  await drawer.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(drawer).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.keyboard.press('Escape');
  await expect(drawer).not.toBeVisible();
  await expect(stop.locator('.japan-stop-editor-trigger')).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  await stop.locator('.japan-stop-editor-trigger').click();
  await expect(stop.getByLabel('Nights', { exact: true })).toHaveValue('3');
  await stop.getByLabel('Arrival method', { exact: true }).fill('Shinkansen');
  await stop.getByLabel('Main sights', { exact: true }).fill('Asakusa and Shibuya');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => Boolean(document.querySelector('dialog[open]')?.contains(document.activeElement)))).toBe(true);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    const box = (await drawer.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    if (width <= 390) expect(box.width).toBe(width);
    expect(await drawer.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await expect(drawer.getByRole('button', { name: 'Save changes', exact: true })).toBeInViewport();
    if ([360, 1440].includes(width)) await drawer.screenshot({ path: testInfo.outputPath(`destination-drawer-${width}.png`) });
  }
  await drawer.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(stop.getByText('Ready', { exact: true })).toBeVisible();
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
  await page.reload();
  await expect(stop.getByText('Ready', { exact: true })).toBeVisible();
  await stop.locator('.japan-stop-editor-trigger').click();
  await stop.getByLabel('Nights', { exact: true }).fill('0');
  await stop.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(stop.locator('.japan-stop-content > .japan-stop-facts')).toHaveCount(0);
  await page.locator('.japan-stops-card').screenshot({ path: testInfo.outputPath('journey-timeline-1440.png') });
  await expect(page.locator('.japan-transport-overview')).toContainText('Not set');
});
