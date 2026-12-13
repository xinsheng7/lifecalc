import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_FINANCE_STATE } from '../../src/state/defaults';

test.beforeEach(async ({ page }) => {
  const entries: Record<string, string | null> = { 'lifecalc.finance': JSON.stringify({ ...DEFAULT_FINANCE_STATE,
    includeStock: true,
    holdings: [
      { ...DEFAULT_FINANCE_STATE.holdings[0], name: 'Emergency savings with a very long descriptive account name', balance: 123456789.12 },
      DEFAULT_FINANCE_STATE.holdings[1], DEFAULT_FINANCE_STATE.holdings[2],
      { ...DEFAULT_FINANCE_STATE.holdings[1], id: 'shares', name: 'Shares / ETF valuation', isStock: true, annualRatePercent: 0 },
      { ...DEFAULT_FINANCE_STATE.holdings[3], balance: 10000, annualRatePercent: 5 },
    ], purchase: { ...DEFAULT_FINANCE_STATE.purchase, paymentMode: 'installment', price: 17822.4, monthlyPayment: 1485.2, installmentMonths: 12, isActiveCommitment: false },
  }) };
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
  await page.route('**/api/f1/**', route => route.fulfill({ status: 503, json: { error: 'Not used in Finance tests' } }));
});

async function contained(page: Page, width: number) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: `Page overflow at ${width}px` }).toBeLessThanOrEqual(1);
  const clipped = await page.locator('.holding-account, .purchase-calculator, .purchase-configuration, .installment-fields, .purchase-results, .account-details:not([hidden])').evaluateAll(elements => elements.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className));
  expect(clipped, `Panel overflow at ${width}px`).toEqual([]);
  const overlaps = await page.locator('.account-summary').evaluateAll(elements => elements.filter(el => {
    const boxes = [...el.children].map(child => child.getBoundingClientRect());
    return boxes.some((box, i) => boxes.slice(i + 1).some(other => Math.min(box.right, other.right) - Math.max(box.left, other.left) > 1 && Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 1));
  }).length);
  expect(overlaps, `Account controls overlap at ${width}px`).toBe(0);
}

for (const theme of ['dark', 'light']) {
  test(`Finance reflows with expanded and collapsed accounts in ${theme} theme`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
    await page.goto('/finance/cash');
    await expect(page.locator('.compact-name-input').first()).toHaveValue(/Emergency savings/);
    await page.getByRole('button', { name: /Full Details/ }).click();
    await page.getByText('Interest forgone & total cash impact', { exact: true }).click();
    const widths = testInfo.project.name.includes('mobile') ? [360, 390, 480] : [768, 900, 1024, 1100, 1280, 1440];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 1000 });
      await page.getByRole('button', { name: 'Collapse all' }).click();
      await expect(page.getByRole('textbox', { name: 'Account name', exact: true })).toHaveCount(0);
      await contained(page, width);
      await page.getByRole('button', { name: 'Expand all' }).click();
      await expect(page.getByRole('textbox', { name: 'Account name', exact: true })).toHaveCount(5);
      await contained(page, width);
      // Currency is one line at every breakpoint, including the decimal fraction.
      const amount = page.locator('.commitment-reality-grid .sub-insight-box').first().locator('strong');
      await expect(amount).toContainText('1,485.20');
      expect(await amount.evaluate(el => getComputedStyle(el).whiteSpace)).toBe('nowrap');
      const columns = await page.locator('.purchase-calculator').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      const available = await page.locator('.purchase-calculator').evaluate(el => el.clientWidth);
      expect(columns).toBe(available >= 900 ? 2 : 1);
    }
    if (theme === 'dark') {
      const width = testInfo.project.name.includes('mobile') ? 390 : 1440;
      await page.setViewportSize({ width, height: 1000 });
      await page.getByRole('button', { name: 'Collapse all' }).click();
      await page.getByText('Interest forgone & total cash impact', { exact: true }).click();
      await page.screenshot({ path: `outputs/finance-${width}.png`, fullPage: true });
      await page.locator('.purchase-card').screenshot({ path: `outputs/purchase-${width}.png` });
    }
  });
}

test('details editing, conversions, undo, keyboard sorting and reload preserve records', async ({ page }) => {
  await page.goto('/finance/cash');
  await expect(page.locator('.compact-name-input').first()).toHaveValue(/Emergency savings/);
  await page.getByRole('button', { name: /Full Details/ }).click();
  const first = page.locator('.account-flex').first();
  await first.getByRole('spinbutton', { name: 'Balance', exact: true }).fill('12345.67');
  await first.locator('.account-expand').press('Enter');
  await first.getByRole('textbox', { name: 'Account name', exact: true }).fill('Renamed savings');
  await first.getByRole('spinbutton', { name: 'Annual yield', exact: true }).fill('4.25');
  await first.getByLabel('Purpose', { exact: true }).selectOption('sinking_fund');
  await first.getByRole('button', { name: 'Actions for Renamed savings' }).click();
  await page.getByRole('menuitem', { name: 'Convert to FD', exact: true }).press('Enter');
  const converted = page.locator('.account-fd').filter({ has: page.getByRole('button', { name: 'Actions for Renamed savings' }) });
  await expect(converted.getByRole('button', { name: 'Actions for Renamed savings' })).toBeFocused();
  await converted.getByLabel('Placement date').fill('2026-01-31');
  await converted.getByLabel('FD tenure', { exact: true }).fill('1');
  await expect(converted).toContainText('28 Feb 2026');
  await expect(converted).toContainText('Matured');
  await converted.getByRole('button', { name: 'Actions for Renamed savings' }).click();
  await page.getByRole('menuitem', { name: 'Move Renamed savings down', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Actions for Renamed savings' }).click();
  await page.getByRole('menuitem', { name: 'Remove Renamed savings' }).click();
  await page.getByRole('button', { name: /Undo/ }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lifecalc.finance') ?? '{}').holdings?.[1]?.name)).toBe('Renamed savings');
  await page.reload();
  await expect(page.locator('.compact-name-input').nth(1)).toHaveValue('Renamed savings');
  await expect(page.locator('.compact-balance-input').nth(1)).toHaveValue('12345.67');
  await page.getByRole('button', { name: /Full Details/ }).click();
  await page.getByRole('button', { name: 'Expand all' }).click();
  const restored = page.locator('.account-fd').filter({ has: page.getByRole('button', { name: 'Actions for Renamed savings' }) });
  await expect(restored.getByLabel('Annual yield', { exact: true })).toHaveValue('4.25');
  await expect(restored.getByLabel('Placement date')).toHaveValue('2026-01-31');
});

test('cash, financing, discounts and EPF controls retain their calculations', async ({ page }) => {
  await page.goto('/finance/cash');
  await expect(page.getByLabel('Purchase price', { exact: true })).toHaveValue('17822.4');
  const balanceBefore = await page.locator('.portfolio-header-summary strong').textContent();
  await page.getByRole('radio', { name: 'Include all' }).check();
  await expect(page.locator('.portfolio-header-summary strong')).not.toHaveText(balanceBefore!);
  await page.getByRole('radio', { name: 'Exclude EPF' }).check();
  await expect(page.locator('.portfolio-header-summary strong')).toHaveText(balanceBefore!);
  await page.getByRole('button', { name: /Pay in full/ }).click();
  await page.getByLabel('Purchase price', { exact: true }).fill('2000');
  await expect(page.locator('.purchase-overview')).toContainText('RM2,000.00');
  await expect(page.locator('.opportunity-details')).toHaveAttribute('open', '');
  await page.getByRole('button', { name: /Installments \(Commitment\)/ }).click();
  await page.getByLabel('Commitment Plan Type', { exact: true }).selectOption('loan');
  await page.getByLabel('Financing / Fee Rate', { exact: true }).fill('6');
  await page.getByLabel('Number of months', { exact: true }).fill('12');
  await page.getByLabel('Monthly installment', { exact: true }).fill('180');
  await expect(page.locator('.commitment-reality-grid').first()).toContainText('RM180.00');
  await expect(page.locator('.plan-difference')).toContainText('RM160.00 above the cash price');
  await page.getByLabel('Cash discount offered').fill('10');
  await page.getByText('How the strategies compare', { exact: true }).click();
  await expect(page.locator('.strategy-comparison')).toContainText('Cash: interest forgone');
  await page.getByText('Interest forgone & total cash impact', { exact: true }).click();
  await page.getByRole('button', { name: /Payoff Schedule/ }).click();
  await page.setViewportSize({ width: 390, height: 900 });
  await contained(page, 390);
  await page.getByLabel('Commitment Plan Type', { exact: true }).selectOption('bnpl');
  await expect(page.getByLabel('Financing / Fee Rate', { exact: true })).toHaveValue('6');
  await page.getByLabel('Commitment Plan Type', { exact: true }).selectOption('custom');
  await page.getByLabel('Down payment', { exact: true }).fill('999999999');
  await expect(page.getByRole('alert')).toContainText('Down payment exceeds available balance');
});

test('portfolio inclusion choice changes totals and persists at responsive widths', async ({ page }) => {
  await page.goto('/finance/cash');
  const balance = page.locator('.portfolio-header-summary strong');
  await expect(page.getByRole('radio', { name: 'Exclude EPF' })).toBeChecked();
  await expect(balance).toHaveText('RM123,506,789.12');
  await page.getByRole('radio', { name: 'Exclude EPF & stocks' }).check();
  await expect(balance).toHaveText('RM123,491,789.12');
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Exclude EPF & stocks' })).toBeChecked();
  await expect(balance).toHaveText('RM123,491,789.12');
  await page.getByRole('radio', { name: 'Include all' }).check();
  await expect(balance).toHaveText('RM123,516,789.12');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('radio', { name: 'Exclude EPF & stocks' })).toBeVisible();
    await contained(page, width);
  }
});

test('portfolio inclusion controls keep their geometry when the selection changes', async ({ page }) => {
  await page.goto('/finance/cash');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const layouts: Array<{ groupHeight: number; itemWidths: number[]; itemHeights: number[] }> = [];
    for (const label of ['Exclude EPF', 'Exclude EPF & stocks', 'Include all']) {
      await page.getByRole('radio', { name: label, exact: true }).check();
      layouts.push(await page.locator('.holding-inclusion-options').evaluate(element => ({
        groupHeight: element.getBoundingClientRect().height,
        itemWidths: [...element.querySelectorAll('label')].map(item => item.getBoundingClientRect().width),
        itemHeights: [...element.querySelectorAll('label span')].map(item => item.getBoundingClientRect().height),
      })));
    }
    expect(layouts[1]).toEqual(layouts[0]);
    expect(layouts[2]).toEqual(layouts[0]);
    await contained(page, width);
  }
});

test('simulation stays temporary while explicit tracking persists independently', async ({ page }) => {
  await page.goto('/finance/cash');
  await expect(page.getByLabel('Purchase price', { exact: true })).toHaveValue('17822.4');
  await page.getByRole('button', { name: /\+ MacBook Air/ }).click();
  await page.getByLabel('Purchase price', { exact: true }).fill('2400');
  await page.getByLabel('Cash discount offered').fill('5');
  await page.getByLabel('Start Date', { exact: true }).fill('2026-11-30');
  await page.getByRole('button', { name: /Payoff Schedule/ }).click();
  await expect(page.getByRole('region', { name: 'Payoff schedule table' })).toContainText('Dec 2026');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lifecalc.finance') ?? '{}').purchase.price)).toBe(17822.4);
  await page.getByRole('button', { name: 'Save as active commitment' }).click();
  await expect(page.getByText(/Tracked: MacBook Air/)).toBeVisible();
  await page.getByRole('button', { name: /\+ iPhone 16 Pro/ }).click();
  await expect(page.getByText(/Tracked: MacBook Air/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lifecalc.finance') ?? '{}').purchase.name)).toBe('MacBook Air');
  await page.reload();
  await expect(page.getByText(/Tracked: MacBook Air/)).toBeVisible();
  await expect(page.getByLabel('Purchase price', { exact: true })).toHaveValue('2400');
  await page.getByRole('button', { name: 'Stop tracking' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lifecalc.finance') ?? '{}').purchase.isActiveCommitment)).toBe(false);
});
