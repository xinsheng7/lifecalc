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


test('budget groups start compact, support keyboard, and retain precise expense values', async ({ page }) => {
  await page.goto('/travel/budget');
  const groups = page.locator('.budget-section');
  await expect(groups).toHaveCount(6);
  await expect(groups.filter({ has: page.locator('summary', { hasText: 'Trip details' }) })).toHaveAttribute('open', '');
  await expect(page.locator('.budget-section[open]')).toHaveCount(1);
  const currencies = groups.filter({ has: page.locator('summary', { hasText: 'Currency settings' }) });
  await expect(currencies.locator('summary')).toContainText('MYR · JPY display');
  await expect(page.getByLabel('Expense currency', { exact: true })).not.toBeVisible();
  await expect(page.getByText('Updates as you type', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Flights & long-distance transit', { exact: true })).not.toBeVisible();
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  const flights = page.locator('.budget-section').filter({ has: page.locator('summary', { hasText: 'Flights & accommodation' }) });
  await flights.locator('summary').focus(); await page.keyboard.press('Enter');
  await expect(page.getByLabel('Hotel / Accommodation (per night)', { exact: true })).toBeVisible();
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
  const hotel = page.getByLabel('Hotel / Accommodation (per night)', { exact: true });
  await hotel.fill('123.456789'); await hotel.blur();
  await flights.locator('summary').click();
  const updated = await page.locator('.travel-primary-budget > strong').textContent();
  await flights.locator('summary').click(); await hotel.focus();
  await expect(hotel).toHaveValue('123.456789');
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(updated!);
  await page.reload(); await flights.locator('summary').click(); await hotel.focus();
  await expect(hotel).toHaveValue('123.456789');
});

test('optional target is per trip, persists independently, and handles over-target and zero limits', async ({ page }) => {
  await page.goto('/travel/budget');
  await expect(page.getByRole('heading', { name: 'Budget summary', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set budget target', exact: true })).toBeVisible();
  await expect(page.locator('.budget-target-label')).toHaveText('Budget targetNot set');
  await expect(page.getByText('Track your remaining spending allowance.', { exact: true })).toHaveCount(0);
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  await page.getByRole('button', { name: 'Set budget target', exact: true }).click();
  const target = page.getByLabel('Budget target', { exact: true });
  await target.fill('20000'); await target.blur();
  await expect(page.locator('.budget-target-result')).toHaveText('Remaining budgetRM8,432.40');
  await target.fill('10000'); await target.blur();
  await expect(page.locator('.budget-target-result')).toHaveText('Over targetRM1,567.60');
  await target.fill('0'); await target.blur();
  await expect(page.locator('.budget-target-result')).toHaveText('Over targetRM11,567.60');
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
  await page.reload(); await expect(target).toHaveValue('0.00');
  await page.getByRole('tab', { name: 'Japan itinerary' }).click();
  await expect(page.locator('.japan-stop')).toHaveCount(3);
  await expect(page.locator('.budget-target-panel')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Trip budget', exact: true }).click();
  await expect(target).toHaveValue('0.00');
  await page.getByRole('button', { name: 'Remove budget target', exact: true }).click();
  await expect(target).toHaveCount(0); await page.reload();
  await expect(page.getByRole('button', { name: 'Set budget target', exact: true })).toBeVisible();
});

test('compact and expanded budgets fit 360–1440px with long amounts and retain desktop sticky results', async ({ page }, testInfo) => {
  await page.goto('/travel/budget');
  await page.getByRole('button', { name: 'Set budget target', exact: true }).click();
  await page.getByLabel('Budget target', { exact: true }).fill('123456789012.123456');
  await page.getByLabel('Budget target', { exact: true }).blur();
  await page.getByLabel('Destination', { exact: true }).fill('Tokyo, Kyoto, Osaka, Nara and the Japanese Alps — an extended family holiday with a very long destination name');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const clipped = await page.locator('#travel-panel-budget').evaluate(root => [...root.querySelectorAll('strong, dd, summary, output, select, button')].filter(el => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map(el => el.outerHTML));
    expect(clipped, `Clipped at ${width}px`).toEqual([]);
    if ([360, 1440].includes(width)) {
      await page.locator('h1').scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`budget-groups-${width}.png`), fullPage: true });
    }
  }
  for (const section of await page.locator('.budget-section').all()) if (await section.getAttribute('open') === null) await section.locator('summary').click();
  await page.locator('.travel-budget-card').evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top + 80, behavior: 'instant' }));
  await expect.poll(async () => (await page.locator('.travel-budget-overview').boundingBox())!.y).toBeCloseTo(16, 0);
  await page.setViewportSize({ width: 360, height: 950 });
  await page.getByLabel('Flights & long-distance transit', { exact: true }).fill('123456789012.123456');
  await expect(page.locator('.budget-mini-total')).toBeInViewport();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});


test('budget cards fit their own content and currency controls stay aligned without changing totals', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto('/travel/budget');
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  const pair = () => page.locator('.travel-planner-layout').evaluate(el => ['.travel-budget-card', '.travel-budget-overview'].map(selector => { const r = el.querySelector(selector)!.getBoundingClientRect(); return { y: r.y, height: r.height }; }));
  const [left, right] = await pair();
  expect(Math.abs(left.y - right.y)).toBeLessThanOrEqual(1);
  expect(left.height + 100).toBeLessThan(right.height);
  await expect(page.locator('.budget-planner-total strong')).toHaveText(total!);
  await page.locator('.travel-planner-layout').screenshot({ path: testInfo.outputPath('budget-pair-1440.png') });
  const currencies = page.locator('.budget-section').filter({ has: page.locator('summary', { hasText: 'Currency settings' }) });
  await currencies.locator('summary').focus(); await page.keyboard.press('Enter');
  await expect(currencies).toHaveAttribute('open', '');
  await expect(currencies.getByRole('button', { name: 'About currency settings', exact: true })).toBeVisible();
  await page.getByLabel('Expense currency', { exact: true }).selectOption('MYR');
  await expect(currencies).toHaveAttribute('open', '');
  const [main, secondary] = await page.locator('.budget-display-currencies').evaluate(el => [el.querySelector('.budget-main-currency')!, el.querySelector('#trip-display-currency')!.parentElement!].map(control => { const r = control.getBoundingClientRect(); return { y: r.y, height: r.height }; }));
  expect(Math.abs(main.y - secondary.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(main.height - secondary.height)).toBeLessThanOrEqual(1);
  await expect(currencies.getByRole('button', { name: 'About currency settings', exact: true })).toHaveCount(1);
  for (const section of await page.locator('.budget-section').all()) if (await section.getAttribute('open') === null) await section.locator('summary').click();
  expect((await pair())[0].height).toBeGreaterThan(left.height);
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
  await page.setViewportSize({ width: 360, height: 950 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.locator('.budget-display-currencies').screenshot({ path: testInfo.outputPath('budget-currencies-360.png') });
  for (const section of await page.locator('.budget-section').all()) if (await section.getAttribute('open') !== null) await section.locator('summary').click();
  const trip = page.locator('.budget-section').first();
  await expect(trip.locator('summary')).toContainText('Tokyo, Japan · 7 days · 6 nights · 2 people');
  await trip.locator('summary').click();
  await page.locator('.travel-budget-card').screenshot({ path: testInfo.outputPath('budget-planner-360.png') });
  await page.locator('.travel-budget-overview').screenshot({ path: testInfo.outputPath('budget-summary-360.png') });
});

test('category rows share heights and separators meet row edges; expanded groups match the spending breakdown', async ({ page }, testInfo) => {
  await page.goto('/travel/budget');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    const geometry = await page.locator('.travel-budget-card').evaluate(root => {
      const currency = [...root.querySelectorAll('.budget-section')].find(el => el.querySelector('summary')!.textContent!.includes('Currency settings'))!;
      const expenses = root.querySelector('.budget-expense-sections')!;
      const safety = expenses.lastElementChild!;
      const footer = root.querySelector('.budget-planner-total')!;
      return {
        heights: [currency, ...expenses.querySelectorAll('.budget-section')].map(el => el.getBoundingClientRect().height),
        gaps: [expenses.getBoundingClientRect().top - currency.getBoundingClientRect().bottom, footer.getBoundingClientRect().top - safety.getBoundingClientRect().bottom],
      };
    });
    expect(Math.max(...geometry.heights) - Math.min(...geometry.heights), 'Equal collapsed panels at ' + width).toBeLessThanOrEqual(1);
    expect(geometry.gaps.every(gap => Math.abs(gap) <= 1), 'Separators at ' + width).toBeTruthy();
    if ([360, 1440].includes(width)) await page.locator('.travel-budget-card').screenshot({ path: testInfo.outputPath('uniform-rows-' + width + '.png') });
  }
  for (const section of await page.locator('.budget-expense-sections .budget-section').all()) await section.locator('summary').click();
  const grouped = page.locator('.budget-group-breakdown > div');
  await expect(grouped).toHaveCount(5);
  const categories = await page.locator('.budget-category-row').evaluateAll(rows => rows.map(row => ({ name: row.querySelector('dt')!.textContent, amount: row.querySelector('dd > span')!.textContent })));
  const shown = await grouped.evaluateAll(rows => rows.map(row => ({ name: row.querySelector('dt')!.textContent, amount: row.querySelector('dd')!.textContent })));
  expect(shown).toEqual(categories);
  const flights = page.getByLabel('Flights & long-distance transit', { exact: true });
  await flights.fill('1234.5678'); await flights.blur();
  await expect(page.getByLabel('Flights & accommodation breakdown')).toContainText('RM1,234.57');
  await expect(page.locator('.budget-category-row[data-category="transport"] dd > span')).toHaveText('RM1,234.57');
  await page.setViewportSize({ width: 360, height: 950 });
  await page.locator('.budget-expense-sections').screenshot({ path: testInfo.outputPath('expanded-expense-groups-360.png') });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('currency changes keep editors open and cancel a pending rate for the previous currency', async ({ page }) => {
  let release!: () => void;
  let requested = false;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('https://api.frankfurter.dev/**', async route => {
    if (route.request().url().includes('/JPY/')) {
      requested = true;
      await held;
      await route.fulfill({ json: { rate: .099, date: '2026-10-19' } }).catch(() => {});
    } else await route.fulfill({ json: { rate: .123, date: '2026-10-19' } });
  });
  await page.goto('/travel/budget');
  const settings = page.locator('.budget-section').filter({ has: page.locator('summary', { hasText: 'Currency settings' }) });
  await settings.locator('summary').click();
  const daily = page.locator('.budget-section').filter({ has: page.locator('summary', { hasText: 'Daily expenses' }) });
  await daily.locator('summary').click();
  const refresh = page.getByRole('button', { name: 'Refresh exchange rate', exact: true });
  await refresh.click();
  await expect.poll(() => requested).toBeTruthy();
  await page.getByLabel('Expense currency', { exact: true }).selectOption('THB');
  await expect(settings).toHaveAttribute('open', '');
  await expect(daily).toHaveAttribute('open', '');
  const currentRate = await page.locator('#trip-exchange-rate').inputValue();
  release();
  await expect(refresh).toBeEnabled();
  await expect(page.locator('#trip-exchange-rate')).toHaveValue(currentRate);
  await refresh.click();
  // THB rates are entered per 100 baht in the existing currency preset.
  await expect(page.locator('#trip-exchange-rate')).toHaveValue('12.3');
  await expect(refresh).toBeEnabled();
  await expect(settings).toHaveAttribute('open', '');
  await expect(page.getByLabel('Expense currency', { exact: true })).toHaveValue('THB');
});
