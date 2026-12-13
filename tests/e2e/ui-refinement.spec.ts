import { expect, test } from '@playwright/test';
import { DEFAULT_GOALS_STATE } from '../../src/state/defaults';
import { formatCurrency } from '../../src/utils/formatters';
import { expectVerticallyCentered } from './layout-assertions';

test.beforeEach(async ({ page }) => {
  // All writes stay in this fixture, never in a personal database.
  const entries: Record<string, string | null> = {};
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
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
  await page.route('**/api/f1/**', route => route.fulfill({ status: 503, json: { error: 'Offline review fixture' } }));
});

test('goal editing stays discoverable, preserves saved values and protects reset', async ({ page }) => {
  await page.goto('/goals');
  await expect(page.getByRole('heading', { name: 'Cash could cover this goal' })).toBeVisible();
  const sections = page.locator('.goal-plan-section');
  expect(await sections.evaluateAll(nodes => nodes.every(node => !(node as HTMLDetailsElement).open))).toBe(true);
  const goal = sections.filter({ has: page.locator('summary strong', { hasText: 'Goal details' }) });
  await goal.locator('summary').focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Target amount', { exact: true }).fill('12345');
  await page.getByLabel('Target amount', { exact: true }).blur();
  await expect(page.locator('.goal-outcome-metrics')).toContainText('RM12,345.00');
  await expect(page.locator('.global-storage-status')).toContainText('Saved locally');
  await page.getByLabel('Target amount', { exact: true }).fill('-1');
  await page.getByLabel('Target amount', { exact: true }).press('Tab');
  await expect(page.getByLabel('Target amount', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Target amount', { exact: true })).toHaveAccessibleDescription(/last valid value/);
  await expect(page.locator('.goal-outcome-metrics')).toContainText('RM12,345.00');
  await page.getByLabel('Target amount', { exact: true }).fill('12345');
  await goal.locator('summary').click();
  await expect(page.getByRole('region', { name: 'Cash coverage forecast' })).toBeVisible();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Reset plan' }).click();
  await expect(page.locator('.goal-outcome-metrics')).toContainText('RM12,345.00');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Reset plan' }).click();
  await expect(page.locator('.goal-outcome-metrics')).toContainText(formatCurrency(DEFAULT_GOALS_STATE.targetAmount));
});

test('expanded goal settings and long currency values remain usable at 200 percent layout zoom', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/goals');
  await page.locator('.goal-plan-section > summary').first().click();
  await page.getByLabel('Target amount', { exact: true }).fill('123456789.12');
  await page.getByLabel('Target amount', { exact: true }).blur();
  await page.addStyleTag({ content: 'html { zoom: 2; }' });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await expect(page.getByLabel('Target amount', { exact: true })).toHaveValue('123456789.12');
  await expect(page.locator('.goal-outcome-metrics')).toContainText('RM123,456,789.12');
  await page.screenshot({ path: testInfo.outputPath('goals-expanded-layout-zoom-200.png'), fullPage: true });
});

test('travel retains category exploration, optional chart and live budget editing', async ({ page }) => {
  const keyWarnings: string[] = [];
  page.on('console', message => { if (message.type() === 'error' && message.text().includes('same key')) keyWarnings.push(message.text()); });
  await page.goto('/travel/budget');
  await page.getByRole('button', { name: 'Transport', exact: true }).click();
  await expect(page.locator('.budget-category-row[data-category=transport]')).toHaveAttribute('data-emphasis', 'active');
  await page.getByText('Explore category chart', { exact: true }).click();
  await expect(page.getByRole('img', { name: /^Trip expense pie chart/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Transport', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Transport', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const before = await page.locator('.travel-primary-budget strong').innerText();
  await page.getByLabel('Days', { exact: true }).fill('10');
  await expect(page.locator('.travel-primary-budget strong')).not.toHaveText(before);
  await expect(page.locator('.travel-trip-meta')).toContainText('10 days');
  expect(keyWarnings).toEqual([]);
});

test('refined layouts maintain containment, common gutters and measured control alignment', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  for (const theme of ['dark', 'light']) {
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      let contentLeft: number | undefined;
      for (const path of ['/finance/accounts', '/goals', '/travel/budget', '/finance/planning']) {
        await page.goto(path);
        if (await page.locator('html').getAttribute('data-theme') !== theme) await page.getByRole('button', { name: theme === 'light' ? 'Switch to light mode' : 'Switch to dark mode', exact: true }).click();
        await expect(page.locator('h1')).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
        const left = (await page.locator('.page-shell').boundingBox())!.x + Number(await page.locator('.page-shell').evaluate(el => parseFloat(getComputedStyle(el).paddingLeft)));
        if (contentLeft === undefined) contentLeft = left;
        expect(Math.abs(left - contentLeft), `${path} content guideline at ${width}`).toBeLessThan(1);
        if (path.startsWith('/finance/')) {
          const add = page.getByRole('button', { name: '+ Add New', exact: true });
          await expectVerticallyCentered(add, add.locator('svg,span'), 'Finance Add', 1);
          const tabs = await page.getByRole('tab', { name: /^(Overview|Accounts|Activity|Planning)$/ }).all();
          const addBox = (await add.boundingBox())!;
          for (const tab of tabs) {
            const box = (await tab.boundingBox())!;
            expect(Math.abs(box.y + box.height / 2 - addBox.y - addBox.height / 2)).toBeLessThanOrEqual(1);
          }
        }
        if (path === '/goals') {
          const summaries = await page.locator('.goal-plan-section > summary').all();
          for (const summary of summaries) await expectVerticallyCentered(summary, summary.locator(':scope > span'), 'Goal summary', 1);
        }
        if (path === '/finance/planning' && width < 600) {
          await expect(page.locator('.timeline-breakdown-card')).not.toHaveAttribute('open');
          await page.locator('.timeline-breakdown-card > summary').click();
          await expect(page.getByRole('region', { name: 'Monthly breakdown table, scroll horizontally' })).toBeVisible();
        }
        if ([390, 1440].includes(width)) await page.screenshot({ path: testInfo.outputPath(`${theme}-${width}-${path.replaceAll('/', '-')}.png`), fullPage: true });
      }
    }
  }
});
