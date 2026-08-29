import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.clear());
});

test('direct routes, history, and keyboard tabs work', async ({ page }) => {
  await page.goto('/finance/cash');
  await expect(page.getByRole('heading', { name: /know your cash/i })).toBeVisible();
  const cashTab = page.getByRole('tab', { name: /cash & yield/i });
  await cashTab.focus();
  await cashTab.press('ArrowRight');
  await expect(page).toHaveURL(/\/finance\/runway/);
  await expect(page.getByRole('heading', { name: /emergency runway/i })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/finance\/cash/);
});

test('foreign budget remains equivalent when switching to MYR', async ({ page }) => {
  await page.goto('/travel/budget');
  const before = await page.getByText('Total trip estimate').locator('..').getByRole('strong').textContent();
  await page.getByLabel('Destination currency').selectOption('MYR');
  await expect(page.getByLabel('Hotel / Accommodation (per night)')).toHaveValue('496');
  const after = await page.getByText('Total trip estimate').locator('..').getByRole('strong').textContent();
  expect(after).toBe(before);
});

test('scenarios can be duplicated and linked', async ({ page }) => {
  await page.goto('/commute');
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.locator('#Commute-scenario-select option')).toHaveCount(2);
  await expect(page).toHaveURL(/scenario=commute-/);
});

test('scenario bars keep their icons and date column aligned', async ({ page }) => {
  await page.goto('/travel/budget');
  await expect(page.locator('.scenario-icon')).toHaveText('✈️');
  const travelMeta = await page.locator('.scenario-meta').boundingBox();

  await page.goto('/commute');
  await expect(page.locator('.scenario-icon')).toHaveText('🚗');
  const commuteMeta = await page.locator('.scenario-meta').boundingBox();

  expect(travelMeta).not.toBeNull();
  expect(commuteMeta).not.toBeNull();
  expect(Math.abs((travelMeta?.x ?? 0) - (commuteMeta?.x ?? 0))).toBeLessThan(1);
});

test('mobile navigation remains available above the safe area', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.includes('mobile'), 'Mobile-only assertion');
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Mobile workspace navigation' })).toBeVisible();
  await page.getByRole('link', { name: 'Travel', exact: true }).click();
  await expect(page).toHaveURL(/\/travel\/budget/);
});
