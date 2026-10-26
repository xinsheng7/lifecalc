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

test('budget route is collapsed, uses identical airport pickers and never changes costs', async ({ page }) => {
  await page.goto('/travel/budget');
  await expandBudgetSections(page);
  const estimate = page.locator('.travel-primary-budget > strong');
  await expect(estimate).toBeVisible();
  const before = await estimate.textContent();
  await expect(page.locator('.budget-flight-summary')).toContainText('KUL → Tokyo · Leave Osaka · Return KUL');
  await expect(page.getByLabel('Departure airport', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit route', exact: true }).click();
  expect(await page.locator('.budget-airport-picker input').evaluateAll(inputs => inputs.map(input => input.getAttribute('list')))).toEqual(Array(4).fill('budget-airports'));
  await page.getByLabel('Arrival airport', { exact: true }).fill('HND');
  await page.getByLabel('Return airport (optional)').fill('SIN');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('.budget-flight-summary')).toContainText('Return SIN');
  await expect(estimate).toHaveText(before!);
  await page.reload();
  await expandBudgetSections(page);
  await expect(page.locator('.budget-flight-summary')).toContainText('Return SIN');
  await page.getByRole('tab', { name: 'Japan itinerary' }).click();
  await expect(page.locator('.travel-airport-card')).toHaveCount(0);
  await expect(page.locator('.budget-mini-total')).toHaveCount(0);
  await expect(page.locator('.japan-journey-timeline')).toContainText('HND arrival');
});

test('dated existing rates, compact distribution and computed subtotals stay consistent', async ({ page }, testInfo) => {
  let rateRequests = 0;
  await page.route('https://api.frankfurter.dev/**', async route => { rateRequests++; await route.abort(); });
  await page.addInitScript(() => localStorage.setItem('lifecalc.exchangeRate.JPY', JSON.stringify({ currencyCode: 'JPY', rateToMyr: .032, rateDate: '2026-10-09', fetchedAt: new Date().toISOString(), source: 'Test reference rate' })));
  await page.goto('/travel/budget');
  await expandBudgetSections(page);
  await page.getByLabel('Expense currency', { exact: true }).selectOption('MYR');
  await expandBudgetSections(page);
  await expect(page.locator('.travel-header-exchange .budget-currency-equivalent')).toContainText('¥');
  await expect(page.locator('.budget-rate-provenance')).toContainText('9 Oct 2026');
  expect(rateRequests).toBe(0);
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await page.locator('h1').scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`budget-normal-${width}.png`), fullPage: true });
  }
  await page.getByLabel('Food & Dining (per day per person)', { exact: true }).fill('126.10');
  await expect(page.getByLabel('Food subtotal', { exact: true })).toHaveText('= RM1,765.40');
  await expect(page.locator('.budget-computed-subtotal').last()).toContainText('126.10 × 7 days × 2 travelers');
  await page.getByLabel('Hotel / Accommodation (per night)', { exact: true }).fill('101.123456');
  await expect(page.getByLabel('Accommodation subtotal', { exact: true })).toHaveText('= RM606.74');
  await expect(page.locator('.budget-computed-subtotal').first()).toContainText('101.12 × 6 nights');
  await expect(page.locator('.travel-cost-pie .travel-pie-heading')).toHaveText(/\d+\.\d%/);
  await expect(page.locator('.budget-rate-provenance')).toHaveCount(1);
  await expect(page.locator('.travel-budget-overview')).not.toContainText('Oct 2026');
  await expect(page.locator('.travel-progress-bar')).toHaveCount(0);
  const labels = await page.locator('.travel-cost-legend dt').allTextContents();
  expect(labels).toEqual(['Transport', 'Accommodation', 'Food & daily', 'Activities', 'Shopping & other']);
  await expect(page.locator('.budget-estimate-totals')).toContainText('Planned expenses');
  await expect(page.locator('.budget-buffer-row')).toContainText('Safety buffer (10%)');
  await expect(page.locator('.budget-summary-current')).toHaveCount(0);
  await expect(page.locator('.budget-total-row')).toHaveCount(1);
  await expect(page.locator('.travel-secondary-metrics > div')).toHaveCount(2);
  await expect(page.locator('.travel-secondary-metrics dt').last()).toContainText('Per person / day');
  await page.getByRole('button', { name: 'About daily trip costs', exact: true }).click();
  await expect(page.getByRole('tooltip')).toContainText('Per day (everyone)');
  await page.keyboard.press('Escape');
  await expect(page.locator('.budget-shared-assumptions')).toHaveCount(1);
  await expect(page.locator('.travel-insight details, .travel-insight input')).toHaveCount(0);
});

test('budget handles 360px, long values, aligned trade-offs and a visible sticky mobile total', async ({ page }, testInfo) => {
  await page.goto('/travel/budget');
  await expandBudgetSections(page);
  await page.getByLabel('Destination', { exact: true }).fill('Tokyo, Kyoto, Osaka, Nara and the Japanese Alps — an extended family holiday with a very long destination name');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const heights = await page.locator('.travel-insight').evaluateAll(cards => cards.map(card => card.getBoundingClientRect().height));
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
    if (width === 360) {
      await page.getByLabel('Flights & long-distance transit', { exact: true }).fill('123456789012.123456');
      await page.getByLabel('Travelers', { exact: true }).fill('12345');
      await page.getByLabel('Flights & long-distance transit', { exact: true }).scrollIntoViewIfNeeded();
      const mini = page.locator('.budget-mini-total');
      await expect(mini).toBeVisible();
      const position = await mini.boundingBox();
      const header = await page.locator('.mobile-header').boundingBox();
      expect(position!.y).toBeGreaterThanOrEqual(header!.height - 1);
      expect(position!.y).toBeLessThanOrEqual(header!.height + 1);
      await expect(mini.locator('strong')).toHaveText(await page.locator('.travel-primary-budget > strong').textContent() ?? '');
      await page.screenshot({ path: testInfo.outputPath('budget-360-sticky.png') });
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const clipped = await page.locator('.travel-budget-page').evaluate(root => [...root.querySelectorAll('strong, dd, button, output, select')].filter(el => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map(el => ({ tag: el.tagName, text: el.textContent })));
    expect(clipped, `Clipped at ${width}px`).toEqual([]);
    await page.locator('h1').scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`budget-long-${width}.png`), fullPage: true });
  }
});

test('secondary currency changes only display, reports rate age once, and desktop results stay sticky', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lifecalc.exchangeRate.JPY', JSON.stringify({ currencyCode: 'JPY', rateToMyr: .02522, rateDate: '2026-09-02', fetchedAt: new Date().toISOString(), source: 'Test reference' })));
  await page.goto('/travel/budget');
  await expandBudgetSections(page);
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  const hotel = await page.getByLabel('Hotel / Accommodation (per night)', { exact: true }).inputValue();
  await expect(page.locator('.budget-main-currency')).toHaveText('MYR (RM)');
  await expect(page.getByLabel('Also show in', { exact: true })).toHaveValue('JPY');
  await expect(page.locator('.budget-rate-provenance')).toHaveText(/Rate as of 2 Sept? 2026 · ¥39.65 per RM1Rate may be outdated/);
  await expect(page.getByText(/Rate as of/)).toHaveCount(1);
  await expect(page.locator('.travel-budget-overview')).not.toContainText('2026');
  await page.getByLabel('Also show in', { exact: true }).selectOption('USD');
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
  await expect(page.getByLabel('Hotel / Accommodation (per night)', { exact: true })).toHaveValue(hotel);
  await page.reload();
  await expandBudgetSections(page);
  await expect(page.getByLabel('Also show in', { exact: true })).toHaveValue('USD');
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.locator('.travel-budget-card').evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top + 80, behavior: 'instant' }));
  const card = page.locator('.travel-budget-overview');
  expect(await card.evaluate(el => getComputedStyle(el).position)).toBe('sticky');
  await expect.poll(async () => (await card.boundingBox())!.y).toBeCloseTo(16, 0);
});

test('donut and legend highlight the matching category on hover, keyboard focus and touch', async ({ page }, testInfo) => {
  await page.goto('/travel/budget');
  const total = await page.locator('.travel-primary-budget > strong').textContent();
  const chart = page.locator('.travel-cost-pie');
  const rows = page.locator('.budget-category-row');
  const categories = await rows.evaluateAll(items => items.map(row => ({ key: row.getAttribute('data-category')!, name: row.querySelector('dt')!.textContent!, amount: Number(row.querySelector('dd > span')!.textContent!.replace(/[^\d.]/g, '')) })));
  const sum = categories.reduce((value, category) => value + category.amount, 0);
  const highlight = async (key: string, name: string) => {
    await expect(chart).toHaveAttribute('data-highlighted', key);
    await expect(chart.locator('.travel-pie-caption')).toHaveText(name);
    await expect(rows.filter({ has: page.locator(`button`, { hasText: name }) })).toHaveAttribute('data-emphasis', 'active');
    await expect(chart.locator('circle[data-emphasis="dimmed"]')).toHaveCount(4);
    await expect.poll(() => chart.locator('circle[data-emphasis="dimmed"]').first().evaluate(el => getComputedStyle(el).opacity)).toBe('0.22');
  };
  await page.setViewportSize({ width: 1440, height: 1100 });
  await chart.evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2 - window.innerHeight / 2, behavior: 'instant' }));
  const box = (await chart.boundingBox())!;
  let cumulative = 0;
  for (const category of categories) {
    const angle = (cumulative + category.amount / 2) / sum * Math.PI * 2 - Math.PI / 2;
    await page.mouse.move(box.x + box.width * (.5 + 78 / 224 * Math.cos(angle)), box.y + box.height * (.5 + 78 / 224 * Math.sin(angle)));
    await highlight(category.key, category.name);
    cumulative += category.amount;
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(chart).not.toHaveAttribute('data-highlighted');
  await expect(page.locator('.budget-category-row[data-emphasis]')).toHaveCount(0);
  const food = rows.filter({ has: page.getByRole('button', { name: 'Food & daily', exact: true }) });
  await food.hover(); await highlight('food', 'Food & daily');
  await page.mouse.move(0, 0);
  await expect(chart).not.toHaveAttribute('data-highlighted');
  // A mouse click must not leave a pinned category behind after pointer exit.
  const activities = rows.filter({ has: page.getByRole('button', { name: 'Activities', exact: true }) });
  await activities.getByRole('button').click();
  await highlight('activities', 'Activities');
  await page.mouse.move(0, 0);
  await expect(chart).not.toHaveAttribute('data-highlighted');
  await expect(page.locator('.budget-category-row[data-emphasis]')).toHaveCount(0);
  await expect(activities.getByRole('button')).toHaveAttribute('aria-pressed', 'false');
  await chart.evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2 - window.innerHeight / 2, behavior: 'instant' }));
  const clickBox = (await chart.boundingBox())!;
  const clickAngle = categories[0].amount / 2 / sum * Math.PI * 2 - Math.PI / 2;
  await page.mouse.click(clickBox.x + clickBox.width * (.5 + 78 / 224 * Math.cos(clickAngle)), clickBox.y + clickBox.height * (.5 + 78 / 224 * Math.sin(clickAngle)));
  await highlight('transport', 'Transport');
  await page.mouse.move(0, 0);
  await expect(chart).not.toHaveAttribute('data-highlighted');
  await expect(page.locator('.budget-largest-heading')).toHaveText('Spending breakdown');
  await rows.first().getByRole('button').focus();
  await page.keyboard.press('Tab');
  await highlight('stay', 'Accommodation');
  await page.keyboard.press('Escape');
  await expect(chart).not.toHaveAttribute('data-highlighted');
  await page.getByRole('heading', { name: 'Budget summary', exact: true }).click();
  if (testInfo.project.name === 'mobile-chrome') {
    await page.setViewportSize({ width: 360, height: 950 });
    const button = food.getByRole('button');
    await button.tap(); await highlight('food', 'Food & daily');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await button.tap();
    await expect(chart).not.toHaveAttribute('data-highlighted');
    await chart.evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2 - window.innerHeight / 2, behavior: 'instant' }));
    const touchBox = (await chart.boundingBox())!;
    const touchAngle = categories[0].amount / 2 / sum * Math.PI * 2 - Math.PI / 2;
    await page.touchscreen.tap(touchBox.x + touchBox.width * (.5 + 78 / 224 * Math.cos(touchAngle)), touchBox.y + touchBox.height * (.5 + 78 / 224 * Math.sin(touchAngle)));
    await highlight('transport', 'Transport');
    await page.touchscreen.tap(touchBox.x + touchBox.width / 2, touchBox.y + touchBox.height / 2);
    await expect(chart).not.toHaveAttribute('data-highlighted');
  }
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1100 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.mouse.move(0, 0);
    await food.evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - window.innerHeight / 2, behavior: 'instant' }));
    const foodBox = (await food.boundingBox())!;
    await page.mouse.move(foodBox.x + foodBox.width / 2, foodBox.y + foodBox.height / 2);
    await highlight('food', 'Food & daily');
    if ([360, 1440].includes(width)) {
      await food.getByRole('button').click();
      await page.locator('.travel-budget-overview').screenshot({ path: testInfo.outputPath(`donut-highlight-${width}.png`) });
      await page.keyboard.press('Escape');
      await food.getByRole('button').evaluate(el => el.blur());
    }
    await page.mouse.move(0, 0);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await food.hover();
  expect(await chart.locator('circle[data-emphasis="active"]').evaluate(el => parseFloat(getComputedStyle(el).transitionDuration))).toBeLessThanOrEqual(.001);
  await expect(page.locator('.travel-primary-budget > strong')).toHaveText(total!);
});
