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

test('section tabs keep forms available across responsive widths', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/finance/lists');
  await page.getByLabel('Item name', { exact: true }).fill('Draft task');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const section of ['Purchase history', 'Commitments', 'Purchase planner', 'Subscriptions', 'To-do & shopping']) {
      const tab = page.getByRole('tab', { name: section, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await expect(page.getByLabel('Item name', { exact: true })).toHaveValue('Draft task');
  }
});

test('purchase history totals and filters remain usable at narrow widths', async ({ page }) => {
  await page.goto('/finance/lists');
  await page.getByRole('tab', { name: 'Purchase history', exact: true }).click();
  await page.getByRole('button', { name: '+ Add', exact: true }).click();
  await page.getByLabel('Purchased item name').fill('A particularly long purchase name for testing the responsive layout');
  await page.getByLabel('Purchase price (RM)', { exact: true }).fill('1234567.89');
  await page.getByLabel('Payment status', { exact: true }).selectOption('paying');
  await page.getByLabel('Purchase date (optional)').fill('2026-09-15');
  await page.getByRole('button', { name: 'Record purchase' }).click();
  await expect(page.locator('.purchase-history-summary')).toContainText('RM1,234,567.89');
  const status = page.getByLabel('Payment status for A particularly long purchase name for testing the responsive layout');
  await expect(status).toHaveValue('paying');
  await status.selectOption('paid');
  await expect(status).toHaveValue('paid');
  await page.reload();
  await page.getByRole('tab', { name: 'Purchase history', exact: true }).click();
  await expect(status).toHaveValue('paid');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByLabel('Search purchases')).toBeVisible();
    await expect(page.getByRole('button', { name: /Edit A particularly long/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/purchase-history-${width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 900 });
  const editButton = page.getByRole('button', { name: /Edit A particularly long/ });
  await editButton.click();
  await expect(page.getByLabel('Purchased item name')).toHaveValue('A particularly long purchase name for testing the responsive layout');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editButton).toBeFocused();
  await page.getByLabel('Search purchases').fill('no match');
  await expect(page.getByText('No purchases match these filters.')).toBeVisible();
});

test('to-do and shopping lists keep names, prices and actions readable', async ({ page }) => {
  await page.goto('/finance/lists');
  await page.getByLabel('Item name', { exact: true }).fill('Schedule a service appointment');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await page.getByLabel('List', { exact: true }).selectOption('purchase');
  await page.getByLabel('Item name', { exact: true }).fill('Wireless noise cancelling headphones');
  await page.getByLabel('Price (RM, optional)').fill('999999999.99');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.locator('.lists-columns').evaluate(root => {
      const cards = [...root.querySelectorAll(':scope > section')].map(element => element.getBoundingClientRect());
      const row = root.querySelector('.lists-list-row-purchase')!;
      const cells = [...row.children].map(element => element.getBoundingClientRect());
      const overlap = cells.some((a, index) => cells.slice(index + 1).some(b => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1));
      return { sideBySide: Math.abs(cards[0].top - cards[1].top) < 1, firstWidth: cards[0].width, secondWidth: cards[1].width, rowClipped: row.scrollWidth > row.clientWidth, overlap };
    });
    expect(layout.rowClipped).toBe(false);
    expect(layout.overlap).toBe(false);
    if (width === 1440) { expect(layout.sideBySide).toBe(true); expect(layout.secondWidth).toBeGreaterThan(layout.firstWidth); }
    if (width <= 768) expect(layout.sideBySide).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.getByRole('button', { name: 'Edit Wireless noise cancelling headphones' })).toBeVisible();
  }
});

test('subscription rows open a shared editor and persist changes', async ({ page }) => {
  await page.goto('/finance/lists');
  await page.getByRole('tab', { name: 'Subscriptions', exact: true }).click();
  const row = page.locator('.subscription-manager-list > li').filter({ hasText: 'Home Fiber Broadband' });
  await row.getByRole('button', { name: 'Edit Home Fiber Broadband', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Edit subscription', exact: true });
  await expect(drawer.getByLabel('Subscription / Bill Name')).toHaveValue('Home Fiber Broadband');
  await drawer.getByLabel('Monthly Amount', { exact: true }).fill('145');
  await drawer.getByRole('button', { name: 'Save subscription', exact: true }).click();
  await expect(row).toContainText('RM145.00');
  await page.reload();
  await page.getByRole('tab', { name: 'Subscriptions', exact: true }).click();
  await expect(row).toContainText('RM145.00');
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
  await page.evaluate(() => window.scrollTo(0, 0));
  const headphonesRow = page.locator('.lists-list-row-purchase').filter({ hasText: 'Headphones' });
  await headphonesRow.locator('input[type="checkbox"]').check();
  await expect(page.locator('.lists-summary')).toContainText('RM0.00');
  await headphonesRow.locator('input[type="checkbox"]').uncheck();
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
  await page.getByRole('tab', { name: 'Planning', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Wishlist & shopping/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Planned Purchases', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Planned Trips', exact: true })).toBeVisible();
});

test('Planned Trips and Planned Purchases share Balance timeline in Planning', async ({ page }) => {
  await page.goto('/finance/planning');
  await expect(page.getByRole('button', { name: /^Wishlist & shopping/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Balance timeline', exact: true })).toBeVisible();
  const planned = page.locator('#purchases-panel-planned');
  await planned.getByRole('button', { name: '+ Add', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill('Finance shopping item');
  await page.getByLabel('Total price including fees (RM)').fill('99.90');
  await page.getByRole('button', { name: 'Save plan', exact: true }).click();
  await expect(planned.getByText('RM99.90')).toBeVisible();
  await planned.getByRole('button', { name: '+ Add trip', exact: true }).click();
  await page.getByLabel('Trip name', { exact: true }).fill('Japan trip');
  await page.getByLabel('Total amount (RM)', { exact: true }).fill('3200');
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(planned.getByText('Japan trip')).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('tab', { name: 'Planning', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `test-results/finance-lists-${width}.png`, fullPage: true });
  }
  await page.reload();
  await expect(page.locator('#purchases-panel-planned').getByText('RM99.90')).toBeVisible();
  await expect(page.locator('#purchases-panel-planned').getByText('Japan trip')).toBeVisible();
});

test('old subscription links open the Lists subscription section', async ({ page }) => {
  await page.goto('/finance/subscriptions');
  await expect(page.getByRole('tab', { name: 'Planning', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Subscriptions & bills', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Subscriptions & bills', exact: true })).toBeVisible();
  await expect(page.locator('.subscription-manager').getByRole('button', { name: '+ Add', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /renewal/i })).toBeVisible();
});

test('balance timeline projects a saved one-time purchase without changing holdings', async ({ page }) => {
  await page.goto('/finance/timeline');
  await expect(page.getByRole('tab', { name: 'Planning', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: /^Balance timeline/ })).toHaveAttribute('aria-pressed', 'true');
  const start = await page.locator('.timeline-heading strong').textContent();
  const before = await page.locator('.timeline-controls strong').textContent();
  await page.getByText('Add other one-time purchase', { exact: true }).click();
  await page.getByLabel('Purchase name').fill('Planned laptop');
  await page.getByLabel('Price (RM)', { exact: true }).fill('3000');
  await page.getByRole('button', { name: 'Add purchase', exact: true }).click();
  await expect(page.getByText('Planned purchase saved.')).toBeVisible();
  await expect(page.locator('.timeline-controls strong')).not.toHaveText(before!);
  await expect(page.locator('.timeline-heading strong')).toHaveText(start!);
  await page.reload();
  await expect(page.locator('.purchase-item-name').filter({ hasText: 'Planned laptop' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Projected cash flow by month' })).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test('wishlist purchases can be included in Balance timeline forecast', async ({ page }) => {
  const itemName = `Future laptop ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await page.goto('/lists');
  await page.getByLabel('List', { exact: true }).selectOption('purchase');
  await page.getByLabel('Item name', { exact: true }).fill(itemName);
  await page.getByLabel('Price (RM, optional)', { exact: true }).fill('2400');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await expect(page.getByText('Item added.', { exact: true })).toBeVisible();
  await page.goto('/finance/timeline');
  await expect(page.getByRole('progressbar', { name: 'Loading data' })).toHaveCount(0);
  const planned = page.getByRole('region', { name: 'Future wishlist items' });
  const laptop = planned.getByLabel(itemName, { exact: true });
  const before = await page.locator('.timeline-controls strong').textContent();
  await laptop.click();
  await expect(laptop).toBeChecked();
  await expect(planned.locator('li')).toHaveAttribute('data-selected', 'true');
  await expect(page.locator('.timeline-controls strong')).not.toHaveText(before!);
  await expect(page.getByRole('heading', { name: 'Planned Purchases', exact: true })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Projected cash flow by month' })).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width === 390 || width === 1440) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `test-results/wishlist-timeline-${width}.png`, fullPage: true });
    }
  }
});

