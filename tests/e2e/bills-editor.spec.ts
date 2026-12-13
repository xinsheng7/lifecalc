import { expect, test } from '@playwright/test';

test('shared bill editors support shortcuts, custom values and responsive alignment', async ({ page }) => {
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
  await page.goto('/finance/subscriptions');
  await page.getByRole('button', { name: 'Switch to dark mode' }).filter({ visible: true }).click();
  await page.getByRole('tab', { name: 'Installments', exact: true }).click();
  await page.locator('.installments-heading').getByRole('button', { name: '+ Add', exact: true }).click();
  await page.getByRole('button', { name: 'Phone installment', exact: true }).click();
  await expect(page.getByLabel('Commitment name', { exact: true })).toHaveValue('Phone installment');
  await page.getByLabel('Total price (RM)', { exact: true }).fill('1200');
  await page.getByRole('group', { name: 'Payment duration', exact: true }).getByRole('button', { name: '6 months', exact: true }).click();
  await expect(page.getByLabel('Number of payments', { exact: true })).toHaveValue('6');
  await expect(page.locator('.installment-preview')).toContainText('RM200.00');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const centers = await page.locator('.payment-choices button:visible').evaluateAll(buttons => buttons.map(button => {
      const outer = button.getBoundingClientRect(), inner = button.querySelector('span')!.getBoundingClientRect();
      return Math.abs((outer.top + outer.bottom) / 2 - (inner.top + inner.bottom) / 2);
    }));
    expect(Math.max(...centers)).toBeLessThanOrEqual(1);
    await page.evaluate(() => window.scrollTo(0, 0));
    if (width === 390 || width === 1440) await page.screenshot({ path: `test-results/installments-editor-${width}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Add commitment', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await page.getByRole('tab', { name: 'Subscriptions & bills', exact: true }).click();
  const row = page.locator('.subscription-manager-list > li').first();
  await row.getByRole('button', { name: /^Edit / }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Annual / Yearly', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Annual / Yearly', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('dialog').getByLabel('Annual Amount', { exact: true })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cloud & Software', exact: true }).click();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    if (width === 390 || width === 1440) await page.screenshot({ path: `test-results/subscriptions-editor-${width}.png`, fullPage: true });
  }
});
