import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_TRAVEL_STATE } from '../../src/state/defaults';
import { createTravelScenarioCollection } from '../../src/state/scenarios';

async function expandBudgetSections(page: Page) {
  if (!new URL(page.url()).pathname.endsWith('/budget')) return;
  await expect(page.locator('.travel-budget-card')).toBeVisible();
  for (const section of await page.locator('.budget-section').all()) {
    if (await section.getAttribute('open') === null) await section.locator('summary').click();
  }
}

async function openStopEditor(stop: Locator) {
  const active = stop.page().locator('.japan-stop-editor[open]');
  if (await active.count()) await active.getByRole('button', { name: 'Save changes', exact: true }).click();
  await stop.locator('.japan-stop-editor-trigger').click();
}

test.beforeEach(async ({ page }) => {
  const entries: Record<string, string | null> = {
    'lifecalc.travelScenarios': JSON.stringify(createTravelScenarioCollection(DEFAULT_TRAVEL_STATE)),
  };
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  // Keep all edits and reload checks isolated from the user's SQLite database.
  await page.route('**/api/storage/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 1 } });
    if (url.pathname.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, change] of Object.entries(changes)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(url.pathname.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.route('https://api.frankfurter.dev/**', route => route.fulfill({ json: { rate: 0.032, date: '2026-10-09' } }));
  await page.goto('/travel/budget');
  await expandBudgetSections(page);
  await expect(page.locator('#trip-currency-select')).toHaveValue('JPY');
});

test('Travel fits narrow phone, tablet and desktop widths with long names and large amounts', async ({ page }, testInfo) => {
  const widths = testInfo.project.name.includes('mobile') ? [320, 390, 480] : [768, 1024, 1100, 1440];
  await page.setViewportSize({ width: testInfo.project.name.includes('mobile') ? 390 : 1440, height: 900 });
  await page.screenshot({ path: testInfo.outputPath('travel-default.png'), fullPage: true });
  await page.getByLabel('Destination', { exact: true }).fill('A very long destination name: Tokyo, Kyoto and the Japanese Alps / extended family holiday');
  await page.getByLabel('Flights & long-distance transit', { exact: true }).fill('123456789.123456');
  await page.getByLabel('Travelers', { exact: true }).fill('12');
  await page.getByLabel('Travelers', { exact: true }).blur();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const overflow = await page.locator('.travel-page').evaluate(element => [...element.querySelectorAll('input:not(#trip-destination), select, dd, strong:not(.quick-actions-trigger strong), h1, button')]
      .filter(el => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map(el => ({ text: el.textContent, id: el.id })));
    expect(overflow, `Clipped content at ${width}px`).toEqual([]);
    const inputWidths = await page.locator('.travel-money-field input').evaluateAll(inputs => inputs.map(input => input.getBoundingClientRect().width));
    for (const inputWidth of inputWidths) expect(inputWidth).toBeGreaterThan(120);
    const quickPosition = await page.locator('.quick-actions-wrap').evaluate(el => getComputedStyle(el).position);
    expect(quickPosition).toBe('relative');
    await page.locator('h1').scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`travel-${width}.png`), fullPage: true });
  }
});

test('formatted editing preserves precision, currencies remain equivalent and edits survive reload', async ({ page }) => {
  const estimate = page.locator('.travel-primary-budget > strong');
  const before = await estimate.textContent();
  await page.getByRole('button', { name: 'Ringgit (RM)', exact: true }).click();
  await expect(estimate).toHaveText(before!);
  await expect(page.getByLabel('Hotel / Accommodation (per night)')).toHaveValue('496.00');
  await page.getByLabel('Expense currency', { exact: true }).selectOption('MYR');
  await expandBudgetSections(page);
  await expect(estimate).toHaveText(before!);
  const hotel = page.getByLabel('Hotel / Accommodation (per night)');
  await hotel.fill('1234.56789');
  await hotel.blur();
  await expect(hotel).toHaveValue('1,234.57');
  await hotel.focus();
  await expect(hotel).toHaveValue('1234.56789');
  await hotel.blur();
  const after = await estimate.textContent();
  await page.reload();
  await expandBudgetSections(page);
  await expect(estimate).toHaveText(after!);
  await page.getByLabel('Travelers', { exact: true }).fill('1');
  await expect(page.locator('.travel-secondary-metrics').getByText('Per person', { exact: true })).toHaveCount(1);
  await page.getByLabel('Expense currency', { exact: true }).selectOption('VND');
  await expandBudgetSections(page);
  await expect(page.getByRole('group', { name: 'Currency entry mode' })).toBeVisible();
  await expect(page.getByLabel('Expense currency', { exact: true })).toHaveValue('VND');
});

test('trip actions support keyboard, cancellation, last-trip safeguard, delete undo and presets', async ({ page }) => {
  const actions = page.getByLabel('Trip actions', { exact: true });
  await actions.focus();
  await actions.press('Enter');
  await expect(page.getByRole('button', { name: 'Delete trip', exact: true })).toBeDisabled();
  await actions.press('Escape');
  await expect(page.getByRole('button', { name: 'Duplicate trip' })).not.toBeVisible();
  await expect(actions).toBeFocused();
  await actions.click();
  await page.getByRole('button', { name: 'Duplicate trip' }).click();
  await expect(page.locator('#Travel-scenario-select option')).toHaveCount(2);
  await actions.click();
  page.once('dialog', dialog => dialog.accept('My renamed trip'));
  await page.getByRole('button', { name: 'Rename trip' }).click();
  await expect(page.locator('#Travel-scenario-select option:checked')).toHaveText('My renamed trip');
  await actions.click();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Delete trip', exact: true }).click();
  await expect(page.locator('#Travel-scenario-select option')).toHaveCount(2);
  await actions.click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete trip', exact: true }).click();
  await expect(page.locator('#Travel-scenario-select option')).toHaveCount(1);
  await page.getByRole('button', { name: /Undo/ }).click();
  await expect(page.locator('#Travel-scenario-select option')).toHaveCount(2);
  await expect(page.locator('#Travel-scenario-select option:checked')).toHaveText('My renamed trip');
  await page.getByText('Start from a preset', { exact: false }).click();
  await page.getByRole('button', { name: /Penang 3D2N/ }).click();
  await expect(page.getByLabel('Destination', { exact: true })).toHaveValue('Penang, Malaysia');
  await page.getByRole('button', { name: /Undo/ }).click();
  await expect(page.getByLabel('Destination', { exact: true })).toHaveValue('Tokyo, Japan');
  await page.getByRole('button', { name: '+ New trip', exact: true }).click();
  await expect(page.locator('#Travel-scenario-select option')).toHaveCount(3);
});

test('all insights expand and transport tabs and contextual Quick Add still work', async ({ page }) => {
  for (const detail of await page.locator('.budget-shared-assumptions').all()) {
    await detail.locator('summary').press('Enter');
    await expect(detail).toHaveAttribute('open', '');
    await expect(detail.locator('p').first()).toBeVisible();
  }
  await page.getByLabel('Months until departure').fill('8');
  await page.getByRole('tab', { name: 'Trip budget', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/\/travel\/transport/);
  await expect(page.locator('#travel-panel-transport')).toBeVisible();
  await page.getByRole('tab', { name: 'Compare transport' }).press('ArrowLeft');
  await expect(page.getByLabel('Months until departure')).toHaveValue('8');
  await page.getByRole('button', { name: 'Travel actions', exact: true }).click();
  await page.getByRole('menuitem', { name: /Manage subscriptions/ }).click();
  await expect(page).toHaveURL(/\/finance\/subscriptions/);
});

test('Japan airport routes, ordered plans and nights persist per trip without changing the budget', async ({ page }) => {
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  await page.getByRole('button', { name: /Add route|Edit route/, exact: true }).click();
  await page.getByLabel('Departure airport', { exact: true }).fill('KUL · Kuala Lumpur');
  await page.getByLabel('Arrival airport', { exact: true }).fill('HND');
  await page.getByLabel('Leaving airport', { exact: true }).fill('KIX');
  await page.getByLabel('Return airport (optional)').fill('SIN · Singapore');
  await page.getByRole('tab', { name: 'Japan itinerary' }).click();
  await expect(page).toHaveURL(/\/travel\/itinerary/);
  await page.getByRole('button', { name: 'Add example route' }).click();
  await openStopEditor(page.locator('.japan-stop').nth(0));
  await page.locator('.japan-stop').nth(0).getByLabel('Nights', { exact: true }).fill('3');
  await openStopEditor(page.locator('.japan-stop').nth(1));
  await page.locator('.japan-stop').nth(1).getByLabel('Nights', { exact: true }).fill('2');
  await openStopEditor(page.locator('.japan-stop').nth(0));
  await page.locator('.japan-stop').nth(0).getByLabel('Plans', { exact: true }).fill('浅草, Shibuya\nHotel near Ueno');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(4);
  await expect(page.locator('.japan-route-map [data-route-leg]')).toHaveCount(5);
  await expect(page.locator('.japan-journey-timeline')).toContainText('HND arrival');
  await expect(page.locator('.japan-journey-timeline')).toContainText('KIX departure');
  await expect(page.locator('.japan-journey-timeline')).toContainText('Tokaido Shinkansen');
  await page.getByLabel('Stop 4, Osaka, more actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Move stop 4, Osaka, up', exact: true }).click();
  await expect(page.locator('.japan-stop-heading h3').nth(2)).toContainText('Osaka');
  await page.getByLabel('Stop 4, Nara, more actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Remove stop 4, Nara', exact: true }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(3);
  await page.locator('.japan-itinerary-toast').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(4);
  await page.reload();
  await expandBudgetSections(page);
  await expect(page.locator('.japan-stop').nth(0).getByLabel('Plans', { exact: true })).toHaveValue('浅草, Shibuya\nHotel near Ueno');
  await expect(page.locator('.japan-stop').nth(0).getByLabel('Nights', { exact: true })).toHaveValue('3');
  await expect(page.locator('.travel-airport-card')).toHaveCount(0);
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
  await page.getByLabel('Trip actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Duplicate trip' }).click();
  await expect(page.locator('.japan-stop').nth(0).getByLabel('Plans', { exact: true })).toHaveValue('浅草, Shibuya\nHotel near Ueno');
  await openStopEditor(page.locator('.japan-stop').nth(0));
  await page.locator('.japan-stop').nth(0).getByLabel('Plans', { exact: true }).fill('Changed in copy');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.locator('#Travel-scenario-select').selectOption('travel-primary');
  await expect(page.locator('.japan-stop').nth(0).getByLabel('Plans', { exact: true })).toHaveValue('浅草, Shibuya\nHotel near Ueno');
  await page.getByRole('button', { name: '+ New trip', exact: true }).click();
  await page.getByRole('tab', { name: 'Japan itinerary' }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(0);
  await expect(page.locator('.travel-airport-card')).toHaveCount(0);
});

test('city search supports Chinese, repeated visits, island flights, map controls and live expense pie', async ({ page }) => {
  const pie = page.getByRole('img', { name: /^Trip expense pie chart/ });
  await expect(pie).toBeVisible();
  await page.getByLabel('Flights & long-distance transit', { exact: true }).fill('5555');
  await expect(pie).toHaveAccessibleName(/Transport RM5,555.00/);
  await page.getByRole('tab', { name: 'Japan itinerary' }).click();
  await page.getByRole('button', { name: '+ Add stop', exact: true }).click();
  const search = page.getByLabel('Find a place in Japan');
  await search.fill('东京');
  await search.press('Enter');
  await search.fill('京都');
  await page.getByRole('button', { name: 'Add Kyoto to itinerary' }).click();
  await search.fill('东京');
  await search.press('Enter');
  await search.fill('北海道');
  await page.getByRole('button', { name: 'Add Sapporo to itinerary' }).click();
  await search.fill('沖縄');
  await page.getByRole('button', { name: 'Add Naha / Okinawa to itinerary' }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(5);
  await expect(page.locator('.japan-map-flight')).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Compare flights', includeHidden: true })).toHaveCount(2);
  const map = page.locator('.japan-route-map');
  const initialView = await map.getAttribute('viewBox');
  await page.getByRole('button', { name: 'Focus stop 2, Kyoto, on map' }).click();
  await expect(map).not.toHaveAttribute('viewBox', initialView!);
  const focusedView = await map.getAttribute('viewBox');
  await page.getByRole('button', { name: 'Zoom in on Japan map' }).click();
  await expect(map).not.toHaveAttribute('viewBox', focusedView!);
  await page.getByRole('button', { name: 'Fit route', exact: true }).click();
  await expect(map).toHaveAttribute('viewBox', initialView!);
  await page.getByRole('button', { name: 'All Japan', exact: true }).click();
  await expect(map).toHaveAttribute('viewBox', '-540 0 3080 2200');
});

test('Japan planner fits phone, tablet, desktop, both themes and enlarged text', async ({ page }, testInfo) => {
  await page.getByRole('button', { name: /Add route|Edit route/, exact: true }).click();
  await page.getByLabel('Arrival airport', { exact: true }).fill('NRT');
  await page.getByLabel('Leaving airport', { exact: true }).fill('KIX');
  await page.getByRole('tab', { name: 'Japan itinerary' }).click();
  await page.getByRole('button', { name: 'Add example route' }).click();
  await openStopEditor(page.locator('.japan-stop').nth(0));
  await page.locator('.japan-stop').nth(0).getByLabel('Plans', { exact: true }).fill('A long itinerary note about museums, train stations and accommodation with useful details. 東京・京都・大阪・奈良');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  for (const theme of ['dark', 'light']) {
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    for (const width of [360, 390, 768, 1024, 1100, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      const clipped = await page.locator('.travel-page').evaluate(el => [...el.querySelectorAll('button, select, textarea, h2, h3')].filter(node => node.getBoundingClientRect().width > 0 && node.scrollWidth > node.clientWidth + 1).map(node => ({ text: node.textContent, class: node.className })));
      expect(clipped, `${theme} ${width}px`).toEqual([]);
      if ([390, 1024, 1440].includes(width)) {
        await page.locator('h1').scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath(`japan-${theme}-${width}.png`), fullPage: true });
      }
    }
  }
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.evaluate(() => { document.documentElement.style.zoom = '1.25'; });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});
