import { expect, test } from '@playwright/test';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_TRAVEL_STATE } from '../../src/state/defaults';
import { calculatePortfolioBalance, calculatePortfolioDailyInterest, getLiquidHoldings } from '../../src/utils/yieldCalculator';
import { calculateCommuteComparison, calculateRouteCashCost } from '../../src/utils/commuteCalculator';

test.beforeEach(async ({ page }) => {
  // Every personal-data request stays in this fixture, never in the user's database.
  const entries: Record<string, string | null> = {};
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  await page.route('**/api/storage/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 0 } });
    if (pathname.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, change] of Object.entries(changes)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(pathname.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.route('**/api/f1/**', route => {
    const path = new URL(route.request().url()).pathname.split('/');
    const tab = path.at(-1), season = path.at(-2);
    return route.fulfill({ json: tab === 'calendar' ? { MRData: { RaceTable: { season, Races: [{
      round: '18', raceName: 'Test Grand Prix', date: '2026-12-01', time: '12:00:00Z',
      Circuit: { circuitName: 'Test Circuit', Location: { country: 'Japan' } },
    }] } } } : { MRData: { StandingsTable: { season, StandingsLists: [{ season, round: '17',
      [tab === 'drivers' ? 'DriverStandings' : 'ConstructorStandings']: [{
        position: '1', points: '250', wins: '4',
        Driver: { driverId: 'norris', givenName: 'Lando', familyName: 'Norris', nationality: 'British' },
        Constructor: { constructorId: 'mclaren', name: 'McLaren', nationality: 'British' },
        Constructors: [{ constructorId: 'mclaren', name: 'McLaren' }],
      }],
    }] } } }, headers: { 'X-F1-Fetched-At': new Date().toISOString() } });
  });
});

test('responsive overview keeps navigation and every card contained', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.getByText('Test Grand Prix', { exact: true })).toBeVisible();
  await expect(page.locator('.dashboard-f1-person strong')).toHaveText(['Lando Norris', 'McLaren']);
  for (const width of [320, 390, 719, 720, 768, 900, 1024, 1100, 1199, 1200, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.locator('.dashboard-module-card, .dashboard-what-if-card, .dashboard-kpis').evaluateAll(elements => elements.filter(el => el.scrollWidth > el.clientWidth + 1).length), `Card overflow at ${width}`).toBe(0);
    if (width < 720) {
      await expect(page.getByRole('navigation', { name: 'Mobile workspace navigation' })).toBeVisible();
      await expect(page.locator('.app-sidebar')).not.toBeVisible();
    } else {
      await expect(page.locator('.app-sidebar')).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Mobile workspace navigation' })).not.toBeVisible();
      await expect(page.locator('.app-sidebar').getByRole('link', { name: /Home/ })).toHaveAttribute('aria-current', 'page');
      expect((await page.locator('.app-sidebar').boundingBox())!.width).toBe(width < 1200 ? 76 : 248);
    }
    await expect(page.locator('.global-storage-status')).toHaveCount(1);
    await expect(page.locator('.global-storage-status')).toContainText('Saved locally');
    expect(await page.getByRole('button', { name: 'Quick add', exact: true }).evaluate(el => getComputedStyle(el.parentElement!).position)).toBe('relative');
    if (testInfo.project.name === 'desktop-chrome' && [390, 768, 1100, 1440].includes(width)) {
      await page.screenshot({ path: `outputs/home-dashboard-dark-${width}.png`, fullPage: true });
    }
  }
});

test('light theme and reduced motion keep the overview and shortcuts usable', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'light'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.dashboard-f1-person strong')).toHaveText(['Lando Norris', 'McLaren']);
  expect(await page.locator('html').evaluate(el => getComputedStyle(el).scrollBehavior)).toBe('auto');
  await page.getByRole('button', { name: 'Open Finance details' }).click();
  await expect(page).toHaveURL(/\/finance\/cash/);
  await page.goBack();
  await page.getByRole('button', { name: 'Open Travel details' }).click();
  await expect(page).toHaveURL(/\/travel\/budget/);
  await page.goBack();
  await page.getByRole('button', { name: 'Open F1 details' }).click();
  await expect(page).toHaveURL(/\/f1\/drivers/);
  await page.goBack();
  await page.getByRole('button', { name: /Test Grand Prix/ }).click();
  await expect(page).toHaveURL(/\/f1\/calendar/);
  await page.goBack();
  if (testInfo.project.name === 'desktop-chrome') await page.screenshot({ path: 'outputs/home-dashboard-light-1440.png', fullPage: true });
});

test('what-if inputs update results without changing saved plans', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.global-storage-status')).toContainText('Saved locally');
  await page.getByRole('link', { name: /Try a quick what-if/ }).click();
  const before = await page.evaluate(() => ['lifecalc.finance', 'lifecalc.commute', 'lifecalc.commuteScenarios'].map(key => localStorage.getItem(key)));
  const cash = calculatePortfolioBalance(getLiquidHoldings(DEFAULT_FINANCE_STATE.holdings));
  await page.getByLabel('Purchase amount', { exact: true }).fill(String(cash + 100));
  const sandbox = page.getByRole('region', { name: 'Try a different number.' });
  await expect(sandbox).toContainText('Above liquid cash');
  await expect(sandbox).toContainText('RM100.00');
  await page.getByLabel('Fuel price', { exact: true }).fill('3.5');
  await expect(sandbox).toContainText('more / month');
  expect(await page.evaluate(() => ['lifecalc.finance', 'lifecalc.commute', 'lifecalc.commuteScenarios'].map(key => localStorage.getItem(key)))).toEqual(before);
  await page.getByLabel('Purchase amount', { exact: true }).fill('1000');
  await expect(sandbox).toContainText('Cash left');
  await expect(sandbox).not.toContainText('Above liquid cash');
});

test('coverage comes from actual values and caps only the progress bar', async ({ page }) => {
  const finance = { ...DEFAULT_FINANCE_STATE, holdings: [{ ...DEFAULT_FINANCE_STATE.holdings[0], balance: 1_000_000 }] };
  await page.route('**/api/storage/lifecalc.finance', route => route.fulfill({ json: { found: true, value: JSON.stringify(finance) } }));
  await page.goto('/');
  const daily = calculatePortfolioDailyInterest(getLiquidHoldings(finance.holdings));
  const comparison = calculateCommuteComparison(DEFAULT_COMMUTE_STATE.routeA, DEFAULT_COMMUTE_STATE.routeB, DEFAULT_COMMUTE_STATE.settings);
  const commuteCost = calculateRouteCashCost(comparison.fasterRoute!, DEFAULT_COMMUTE_STATE.settings.fuelPricePerLiter).totalCashCost * DEFAULT_COMMUTE_STATE.settings.tripsPerDay;
  const coverage = daily / commuteCost * 100;
  const progress = page.getByRole('progressbar', { name: 'Daily commute covered by yield' });
  await expect(progress).toHaveAttribute('value', '100');
  await expect(progress).toHaveAttribute('aria-valuetext', `${coverage.toFixed(1)}% coverage, commute fully covered`);
  await expect(page.locator('.synergy-coverage strong')).toHaveText(`${coverage.toFixed(0)}%`);
  await page.getByText('How this is calculated', { exact: true }).click();
  await expect(page.locator('.dashboard-assumptions').first()).toContainText('Daily liquid cash yield ÷ daily commute cost × 100');
});

test('zero-cost commute and solo trips avoid misleading numbers and repetition', async ({ page }) => {
  const commute = { ...DEFAULT_COMMUTE_STATE, settings: { ...DEFAULT_COMMUTE_STATE.settings, tripsPerDay: 0 } };
  const travel = { ...DEFAULT_TRAVEL_STATE, budget: { ...DEFAULT_TRAVEL_STATE.budget, paxCount: 1 } };
  await page.route('**/api/storage/lifecalc.commute', route => route.fulfill({ json: { found: true, value: JSON.stringify(commute) } }));
  await page.route('**/api/storage/lifecalc.travel', route => route.fulfill({ json: { found: true, value: JSON.stringify(travel) } }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'No daily commute cost to cover' })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.locator('.dashboard-travel-card')).toContainText('1 traveler');
  await expect(page.locator('.dashboard-travel-card')).not.toContainText('Cost per person');
  await expect(page.locator('.dashboard-travel-card')).not.toContainText('Total trip');
});

test('menus support keyboard navigation, dismissal and focus restoration', async ({ page }) => {
  await page.goto('/');
  const quick = page.getByRole('button', { name: 'Quick add', exact: true });
  await quick.focus();
  await quick.press('Enter');
  await expect(page.getByRole('menuitem', { name: /Add parking/ })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem', { name: /Plan a trip/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(quick).toBeFocused();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  const more = page.getByRole('button', { name: 'More', exact: true });
  await more.click();
  const dialog = page.getByRole('dialog', { name: 'More workspaces' });
  const close = dialog.getByRole('button', { name: 'Close more menu' });
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Always show scrollbars' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await more.click();
  await dialog.getByRole('link', { name: /Goals/ }).click();
  await expect(page).toHaveURL(/\/goals/);
  await expect(dialog).not.toBeVisible();
  await more.click();
  await expect(dialog.getByRole('link', { name: /Goals/ })).toHaveAttribute('aria-current', 'page');
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(dialog).not.toBeVisible();
});
