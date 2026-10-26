import { expect, test } from '@playwright/test';
test.beforeEach(async ({ page }) => {
  // Exercise persistence without touching the user's real SQLite database.
  const entries: Record<string, string | null> = {};
  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 0 } });
    if (path.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, change] of Object.entries(changes)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
});


test('lists support editing, completion, deletion and persistence at responsive widths', async ({ page }) => {
  await page.goto('/lists');
  await expect(page.getByRole('heading', { name: 'Lists', exact: true })).toBeVisible();
  await page.getByLabel('Item name', { exact: true }).fill('Book a service appointment');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Item added.' })).toBeVisible();
  await page.getByLabel('List', { exact: true }).selectOption('purchase');
  await page.getByLabel('Item name', { exact: true }).fill('Headphones');
  await page.getByLabel('Price (RM, optional)').fill('1250.50');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await expect(page.locator('.lists-summary')).toContainText('RM1,250.50');
  await page.getByRole('button', { name: 'Edit Headphones', exact: true }).click();
  await page.getByLabel('Price (RM, optional)').fill('1300.25');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByLabel('Item name', { exact: true }).fill('A very long planned purchase name '.repeat(5));
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await expect(page.locator('.lists-summary')).toContainText('1 without a price');
  await page.reload();
  await expect(page.locator('.lists-price').first()).toHaveText('RM1,300.25');
  await page.getByRole('checkbox', { name: 'Mark bought: Headphones', exact: true }).check();
  await expect(page.locator('.lists-summary')).toContainText('RM0.00');
  await page.getByRole('checkbox', { name: 'Reopen Headphones', exact: true }).uncheck();
  await expect(page.locator('.lists-summary')).toContainText('RM1,300.25');
  await page.getByLabel('List', { exact: true }).selectOption('purchase');
  await page.getByLabel('Item name', { exact: true }).fill('Large purchase');
  await page.getByLabel('Price (RM, optional)').fill('999999999.99');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  for (const width of [360, 390, 600, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('button', { name: 'Add item', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: 'test-results/lists-' + width + '.png', fullPage: true });
  }
  await page.getByRole('button', { name: 'Edit Headphones', exact: true }).click();
  await expect(page.getByLabel('Item name', { exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Cancel editing' }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete Headphones', exact: true }).click();
  await expect(page.getByText('Headphones', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Switch to dark mode' }).filter({ visible: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: 'test-results/lists-dark-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/lists-dark-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Lists' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close more menu', exact: true }).last().click();
  await page.getByRole('navigation', { name: 'Mobile workspace navigation' }).getByRole('link', { name: 'Finance', exact: true }).click();
  await page.getByRole('tab', { name: 'Lists', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'To-dos & shopping', exact: true })).toBeVisible();
});

test('Finance replaces Monthly Snapshots with the shared Lists tab', async ({ page }) => {
  await page.goto('/finance/cash');
  await expect(page.locator('.sidebar-nav').getByRole('link', { name: 'Lists', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Monthly Snapshots', exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Lists', exact: true }).click();
  await expect(page).toHaveURL(/\/finance\/lists$/);
  await expect(page.getByRole('tab', { name: 'Lists', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('Item name', { exact: true }).fill('Finance shopping item');
  await page.getByLabel('List', { exact: true }).selectOption('purchase');
  await page.getByLabel('Price (RM, optional)').fill('99.90');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await expect(page.locator('.lists-price')).toHaveText('RM99.90');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('tab', { name: 'Lists', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `test-results/finance-lists-${width}.png`, fullPage: true });
  }
  await page.reload();
  await expect(page.locator('.lists-price')).toHaveText('RM99.90');
  await page.goto('/lists');
  await expect(page.getByRole('checkbox', { name: 'Mark bought: Finance shopping item', exact: true })).toBeVisible();
  await page.goto('/finance/snapshots');
  await expect(page.getByRole('tab', { name: 'Lists', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('checkbox', { name: 'Mark bought: Finance shopping item', exact: true })).toBeVisible();
});

