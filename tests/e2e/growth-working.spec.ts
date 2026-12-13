import { expect, test } from '@playwright/test';
import { DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE, normalizeFinanceState } from '../../src/state/defaults';
import { expectVerticallyCentered } from './layout-assertions';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-07T04:00:00Z'));
  const cash = { ...DEFAULT_FINANCE_STATE.holdings[0], balance: 10000, annualRatePercent: 0, fixedDepositTenureMonths: null };
  const finance = { ...DEFAULT_FINANCE_STATE, includeEpf: false, includeStock: false, holdings: [cash,
    { ...cash, id: 'stock', name: 'Shares', isStock: true, balance: 5000 },
    { ...cash, id: 'epf', name: 'EPF', isEpf: true, balance: 5000 },
  ], subscriptions: [], timelineRules: [], timelinePurchases: [], purchase: { ...DEFAULT_FINANCE_STATE.purchase, isActiveCommitment: false },
    runway: { ...DEFAULT_FINANCE_STATE.runway, monthlyBaseExpenses: 500, monthlyHouseholdContribution: 0, monthlyInvestment: 200, includeSubscriptions: false } };
  const entries: Record<string, string | null> = { 'lifecalc.finance': JSON.stringify(finance), 'lifecalc.goals': JSON.stringify({ ...DEFAULT_GOALS_STATE, monthlyIncome: 2000, installmentItems: [] }) };
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 2 } });
    if (path.endsWith('/batch')) {
      for (const [key, change] of Object.entries(route.request().postDataJSON().changes as Record<string, { value: string | null }>)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.goto('/finance/activity');
  await expect(page.locator('.projection-result')).toContainText('RM10,000.00');
  await expect(page.locator('.projection-chart [data-axis=amount]')).toHaveCount(3);
  await expect(page.locator('.projection-chart [data-axis=time]')).toHaveText(['Today', '6 months', '1 Year']);
});

test('decade horizons use salary after spending and all-assets toggle does not edit saved balances', async ({ page }, testInfo) => {
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('lifecalc.finance')!));
  await page.getByRole('button', { name: 'Keep working', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /Include all assets/ })).toBeChecked();
  await expect(page.locator('.working-result')).toContainText('RM20,000.00');
  for (const [years, amount] of [[10, '200,000'], [20, '380,000'], [30, '560,000'], [40, '740,000'], [50, '920,000']] as const) {
    await page.getByRole('button', { name: `${years} years · Age ${23 + years}`, exact: true }).click();
    await expect(page.locator('.working-result')).toContainText(`After ${years} years`);
    await expect(page.locator('.working-result')).toContainText(`RM${amount}.00`);
  }
  await page.getByRole('button', { name: '40 years · Age 63', exact: true }).click();
  await page.getByRole('checkbox', { name: /Include all assets/ }).uncheck();
  await expect(page.locator('.working-result')).toContainText('RM730,000.00');
  await expect(page.locator('.working-result')).toContainText('RM10,000.00');
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('lifecalc.finance')!));
  expect(after.holdings).toEqual(normalizeFinanceState(before).holdings);
  expect(after.includeEpf).toBe(false);
  expect(after.includeStock).toBe(false);
  expect(after.projectionPeriod).toBe('40years');
  await page.getByRole('button', { name: 'Assets only', exact: true }).click();
  await expect(page.locator('.working-assets-projection')).toHaveCount(0);
  await expect(page.locator('.projection-result')).toContainText('RM10,000.00');
  await page.reload();
  await expect(page.getByRole('button', { name: /40Y/ })).toHaveAttribute('aria-pressed', 'true');
  const periods = page.getByRole('group', { name: 'Projection period', exact: true });
  await expect(periods.locator('small')).toHaveText(['Age 23', 'Age 23', 'Age 23', 'Age 23', 'Age 23', 'Age 24', 'Age 26', 'Age 28', 'Age 33', 'Age 43', 'Age 53', 'Age 63', 'Age 73']);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    for (const button of await periods.getByRole('button').all()) await expectVerticallyCentered(button, button.locator(':scope > .projection-period-label'), 'Duration and age text block', 1);
    await periods.screenshot({ path: testInfo.outputPath(`age-labels-${width}.png`) });
    await page.locator('.projection-chart').screenshot({ path: testInfo.outputPath(`assets-chart-${width}.png`) });
  }
});

test('working view fits both themes, keeps labels readable and aligns its toggles at every width', async ({ page }, testInfo) => {
  await page.getByRole('button', { name: 'Keep working', exact: true }).click();
  for (const theme of ['dark', 'light']) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.getByRole('button', { name: theme === 'light' ? 'Switch to light mode' : 'Switch to dark mode', exact: true }).click();
    await page.waitForTimeout(250); // Capture settled theme colors after the shared 200ms transition.
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      const active = page.getByRole('tab', { name: 'Planning', exact: true });
      expect(await active.evaluate(node => getComputedStyle(node).color)).toBe(theme === 'light' ? 'rgb(35, 79, 59)' : 'rgb(158, 212, 179)');
      const toggle = page.locator('.working-assets-toggle');
      await expectVerticallyCentered(toggle, toggle.locator(':scope > input, :scope > span'), 'All assets toggle', 1);
      for (const button of await page.locator('.working-horizons > button').all()) await expectVerticallyCentered(button, button.locator(':scope > .projection-period-label'), 'Year selector', 1);
      const result = await page.locator('.working-result').boundingBox();
      const container = await page.locator('.projection-card').boundingBox();
      expect(result!.x - container!.x).toBeGreaterThanOrEqual(15);
      expect(container!.x + container!.width - result!.x - result!.width).toBeGreaterThanOrEqual(15);
      if (width === 390 || width === 1440) await page.screenshot({ path: testInfo.outputPath(`growth-working-${theme}-${width}.png`), fullPage: true });
    }
  }
  await page.getByRole('button', { name: 'Scenario settings', exact: true }).click();
  await page.locator('.scenario-source > summary').click();
  await page.getByRole('button', { name: 'Edit saved salary & budget', exact: true }).click();
  const editor = page.getByRole('dialog');
  await expect(editor.getByLabel('Monthly take-home income', { exact: true })).toHaveValue('2000');
  await page.keyboard.press('Escape');
  await expect(editor).not.toBeVisible();
});

test('scenario settings apply locally, cancel safely and survive switching projection modes', async ({ page }) => {
  await page.getByRole('button', { name: 'Keep working', exact: true }).click();
  const before = await page.evaluate(() => ({ finance: localStorage.getItem('lifecalc.finance'), goals: localStorage.getItem('lifecalc.goals') }));
  const trigger = page.getByRole('button', { name: 'Scenario settings', exact: true });
  await trigger.click();
  let dialog = page.getByRole('dialog', { name: 'Work scenario settings', exact: true });
  await dialog.getByLabel('Monthly take-home salary', { exact: true }).fill('3000');
  await dialog.getByLabel('Annual bonus months', { exact: true }).fill('2');
  await expect(page.locator('.working-result')).toContainText('RM200,000.00');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  dialog = page.getByRole('dialog', { name: 'Work scenario settings', exact: true });
  await expect(dialog.getByLabel('Monthly take-home salary', { exact: true })).toHaveValue('2000');
  await dialog.getByLabel('Monthly take-home salary', { exact: true }).fill('3000');
  await dialog.getByLabel('Annual bonus months', { exact: true }).fill('2');
  await dialog.getByRole('button', { name: 'Apply scenario', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('.working-result')).toContainText('RM380,000.00');
  await expect(page.locator('.working-total-breakdown')).toContainText('RM60,000.00 in bonuses');
  await expect(page.locator('.working-assumption-note')).toContainText('Custom scenario');
  await page.getByRole('button', { name: 'Assets only', exact: true }).click();
  await page.getByRole('button', { name: 'Keep working', exact: true }).click();
  await expect(page.locator('.working-result')).toContainText('RM380,000.00');
  const after = await page.evaluate(() => ({ finance: localStorage.getItem('lifecalc.finance'), goals: localStorage.getItem('lifecalc.goals') }));
  expect(after).toEqual(before);
  await trigger.click();
  dialog = page.getByRole('dialog', { name: 'Work scenario settings', exact: true });
  await dialog.getByRole('button', { name: 'Use saved values', exact: true }).click();
  await dialog.getByRole('button', { name: 'Apply scenario', exact: true }).click();
  await expect(page.locator('.working-result')).toContainText('RM200,000.00');
});

test('dated career and bonus changes calculate together and invalid bonus values stay in the dialog', async ({ page }) => {
  await page.getByRole('button', { name: 'Keep working', exact: true }).click();
  await page.getByRole('button', { name: 'Scenario settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Work scenario settings', exact: true });
  await dialog.getByLabel('Annual bonus months', { exact: true }).fill('25');
  await dialog.getByRole('button', { name: 'Apply scenario', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('between 0 and 24');
  await dialog.getByLabel('Annual bonus months', { exact: true }).fill('0');
  for (const [kind, month, value] of [['stop-work', '2027-12', null], ['resume-work', '2028-12', null], ['salary', '2028-12', '4000'], ['bonus', '2028-12', '2']] as const) {
    await dialog.getByRole('button', { name: 'Add change', exact: true }).click();
    const row = dialog.locator('.scenario-change-row').last();
    await row.getByLabel('Change type', { exact: true }).selectOption(kind);
    await row.getByLabel('Effective month', { exact: true }).fill(month);
    if (value !== null) await row.getByLabel(kind === 'salary' ? 'New monthly salary' : 'New bonus months', { exact: true }).fill(value);
  }
  await dialog.getByRole('button', { name: 'Apply scenario', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('.working-result')).toContainText('RM432,000.00');
  await expect(page.locator('.working-total-breakdown')).toContainText('RM64,000.00 in bonuses');
});

test('scenario dialog stays centered, scrollable and aligned in desktop/mobile and both themes', async ({ page }, testInfo) => {
  await page.getByRole('button', { name: 'Keep working', exact: true }).click();
  for (const theme of ['dark', 'light']) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.getByRole('button', { name: theme === 'light' ? 'Switch to light mode' : 'Switch to dark mode', exact: true }).click();
    await page.waitForTimeout(250);
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const trigger = page.getByRole('button', { name: 'Scenario settings', exact: true });
      await trigger.click();
      const dialog = page.getByRole('dialog', { name: 'Work scenario settings', exact: true });
      await dialog.getByRole('button', { name: 'Add change', exact: true }).click();
      const bounds = (await dialog.boundingBox())!;
      expect(Math.abs(bounds.x + bounds.width / 2 - width / 2)).toBeLessThanOrEqual(1);
      expect(Math.abs(bounds.y + bounds.height / 2 - 450)).toBeLessThanOrEqual(1);
      expect(await dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      const body = dialog.locator('.ui-drawer-body');
      expect(await body.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      const offsets = await dialog.locator('.ui-drawer-footer button').evaluateAll(buttons => buttons.map(button => {
        const outer = button.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(button); const text = range.getBoundingClientRect();
        return Math.abs(text.y + text.height / 2 - outer.y - outer.height / 2);
      }));
      expect(offsets.every(offset => offset <= 1.5)).toBe(true);
      if (width === 390 || width === 1440) {
        await body.evaluate(node => { node.scrollTop = 0; });
        await page.screenshot({ path: testInfo.outputPath(`scenario-dialog-${theme}-${width}.png`) });
      }
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
      await expect(trigger).toBeFocused();
    }
  }
});
