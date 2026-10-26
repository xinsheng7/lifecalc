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
  await page.getByLabel('Expense currency', { exact: true }).selectOption('MYR');
  await expect(page.getByLabel('Hotel / Accommodation (per night)')).toHaveValue('496.00');
  const after = await page.getByText('Total trip estimate').locator('..').getByRole('strong').textContent();
  expect(after).toBe(before);
});

test('goal planner connects finance targets and commute choices', async ({ page }) => {
  await page.goto('/goals');
  await expect(page.getByRole('heading', { name: 'Build the plan' })).toBeVisible();
  await page.getByRole('button', { name: /Purchase Use your Finance purchase/i }).click();
  await expect(page.getByLabel('Target amount')).toHaveValue('4699');
  await page.getByRole('button', { name: /Use this route Normal Road/i }).click();
  await expect(page.getByRole('button', { name: /Current plan Normal Road/i })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(window.localStorage.getItem('lifecalc.goals') ?? '{}').commuteChoice)).toBe('routeB');
});

test('a delayed exchange-rate refresh preserves newer trip edits', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ rate: 0.032, date: '2026-08-29' }),
    });
  });
  await page.goto('/travel/budget');
  await page.getByRole('button', { name: 'Refresh exchange rate' }).click();
  await page.getByLabel('Destination', { exact: true }).fill('Newer trip name');
  await expect(page.getByRole('button', { name: 'Refresh exchange rate' })).toBeEnabled();
  await expect(page.getByLabel('Destination', { exact: true })).toHaveValue('Newer trip name');
});

test('scenarios can be duplicated and linked', async ({ page }) => {
  await page.goto('/commute');
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.locator('#Commute-scenario-select option')).toHaveCount(2);
  await expect(page).toHaveURL(/scenario=commute-/);
});

test('concurrent tabs preserve independent edits to the same record', async ({ context, page }) => {
  const secondPage = await context.newPage();
  await Promise.all([page.goto('/finance/cash'), secondPage.goto('/finance/cash')]);

  await Promise.all([
    page.locator('.compact-name-input').first().fill('Concurrent savings'),
    secondPage.locator('.compact-balance-input').first().fill('54321'),
  ]);

  await expect.poll(() => page.evaluate(() => {
    const finance = JSON.parse(window.localStorage.getItem('lifecalc.finance') ?? '{}');
    return finance.holdings?.[0];
  })).toMatchObject({ name: 'Concurrent savings', balance: 54321 });

  await secondPage.reload();
  await expect(secondPage.locator('.compact-name-input').first()).toHaveValue('Concurrent savings');
  await expect(secondPage.locator('.compact-balance-input').first()).toHaveValue('54321');
  await secondPage.close();
});

test('mobile navigation remains available above the safe area', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.includes('mobile'), 'Mobile-only assertion');
  await page.goto('/');
  const mobileNav = page.getByRole('navigation', { name: 'Mobile workspace navigation' });
  await expect(mobileNav).toBeVisible();
  await expect(mobileNav.getByRole('link')).toHaveCount(4);
  await page.getByRole('link', { name: 'Travel', exact: true }).click();
  await expect(page).toHaveURL(/\/travel\/budget/);
  await mobileNav.getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('dialog', { name: 'More workspaces' })).toBeVisible();
  await page.getByRole('link', { name: /Goals Plan what comes next/ }).click();
  await expect(page).toHaveURL(/\/goals/);
});
