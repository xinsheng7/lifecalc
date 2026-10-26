import { expect, test } from '@playwright/test';
import { DEFAULT_GOALS_STATE, DEFAULT_FINANCE_STATE } from '../../src/state/defaults';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-11T12:00:00Z'));
  const entries: Record<string, string | null> = {
    'lifecalc.goals': JSON.stringify({ ...DEFAULT_GOALS_STATE, goalType: 'purchase', targetAmount: 4000, startingAmount: 5000, monthlyIncome: 1000, essentialExpenses: 1500, plannedMonthlyContribution: 800, targetDate: '2027-03-02' }),
    'lifecalc.finance': JSON.stringify({ ...DEFAULT_FINANCE_STATE, purchase: { ...DEFAULT_FINANCE_STATE.purchase, price: 4000, isActiveCommitment: false } }),
  };
  await page.route('**/api/storage/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 2 } });
    if (url.pathname.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, change] of Object.entries(changes)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(url.pathname.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.route('**/api/f1/**', route => route.fulfill({ status: 503, json: { error: 'Not used in goal tests' } }));
});

for (const theme of ['dark', 'light']) {
  test(`goal planner fits workspace widths in ${theme} theme`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
    await page.goto('/goals');
    await expect(page.getByRole('heading', { name: 'Fully funded today' })).toBeVisible();
    await page.getByText('Monthly balances & deposits', { exact: true }).click();
    await page.getByLabel('Target amount', { exact: true }).fill('123456789.12');
    const widths = testInfo.project.name.includes('mobile') ? [320, 360, 390, 480] : [768, 900, 1024, 1100, 1280, 1440];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 1000 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: `Page overflow at ${width}px` }).toBeLessThanOrEqual(1);
      const clipped = await page.locator('.goal-outcome-card, .goal-form-card, .goal-forecast-card, .goal-route-card, .goal-fields-grid, .goal-monthly-details table, .goal-route-options, .goal-affordable').evaluateAll(elements => elements.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className));
      expect(clipped, `Clipped content at ${width}px`).toEqual([]);
      const contentWidth = await page.locator('.goals-layout').evaluate(el => el.clientWidth);
      const columns = await page.locator('.goals-layout').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      expect(columns).toBe(contentWidth >= 900 ? 2 : 1);
      if (columns === 1) {
        const sections = await page.locator('.goal-outcome-card, .goal-form-card, .goal-forecast-card, .goal-route-card').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().top));
        expect(sections).toEqual([...sections].sort((a, b) => a - b));
      }
      const fields = await page.locator('#goal-target, #goal-target-date').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().top));
      const fieldColumns = await page.locator('.goal-fields-grid').first().evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      if (fieldColumns === 2) expect(Math.abs(fields[0] - fields[1])).toBeLessThanOrEqual(1);
      await expect(page.getByLabel('Target date', { exact: true })).toBeVisible();
      await expect.poll(() => page.locator('.goal-line-chart svg').evaluate(el => {
        const svg = el as SVGSVGElement;
        return svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
      }), { message: 'Forecast labels should retain their readable font size' }).toBeGreaterThan(.98);
    }
    await page.getByLabel('Target amount', { exact: true }).fill('4000');
    await page.getByText('Monthly balances & deposits', { exact: true }).click();
    const width = testInfo.project.name.includes('mobile') ? 390 : 1440;
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `outputs/goals-${theme}-${width}.png`, fullPage: true });
    await page.locator('.goal-forecast-card').screenshot({ path: `outputs/goals-forecast-${theme}-${width}.png` });
  });
}

test('funding, savings strategy, forecast keyboard navigation and linked targets survive reload', async ({ page }) => {
  await page.goto('/goals');
  await expect(page.getByRole('heading', { name: 'Fully funded today' })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await expect(page.locator('.goal-cashflow-message')).toContainText('your goal remains funded');
  await expect(page.locator('.goal-route-card')).toContainText('funded today on either route');
  await expect(page.locator('.goal-route-card')).not.toContainText('Projected completion:');
  await page.getByLabel('Monthly take-home income', { exact: true }).fill('5000');
  await page.getByLabel('Essential monthly expenses', { exact: true }).fill('1000');
  await page.getByRole('button', { name: 'Use affordable amount' }).click();
  const planned = await page.getByLabel('Planned monthly savings', { exact: true }).inputValue();
  expect(Number(planned)).toBeGreaterThan(800);
  await expect(page.getByLabel('Target amount', { exact: true })).toHaveValue('4000');
  const slider = page.getByRole('slider');
  await expect(slider).toHaveAttribute('aria-valuetext', 'Today: RM5,000.00');
  await slider.focus();
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('1');
  await expect(page.locator('.goal-forecast-values')).toContainText('End of period');
  await page.getByRole('button', { name: /Use this route Normal Road/ }).click();
  await expect(page.getByRole('button', { name: /Current plan Normal Road/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Target amount', { exact: true }).fill('4200');
  await expect(page.getByText('Manual target override', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lifecalc.goals')!).targetAmount)).toBe(4200);
  await expect(page.locator('.global-storage-status')).toContainText('Saved locally');
  await page.reload();
  await expect(page.getByLabel('Planned monthly savings', { exact: true })).toHaveValue(planned);
  await expect(page.getByLabel('Already saved', { exact: true })).toHaveValue('5000');
  await expect(page.getByLabel('Target amount', { exact: true })).toHaveValue('4200');
  await page.getByRole('button', { name: 'Use Finance purchase amount' }).click();
  await expect(page.getByLabel('Target amount', { exact: true })).toHaveValue('4000');
  await expect(page.getByText('Matches Finance purchase', { exact: true })).toBeVisible();
  await page.getByLabel('Target date', { exact: true }).fill('2026-10-01');
  await page.getByLabel('Already saved', { exact: true }).fill('500');
  await expect(page.getByRole('heading', { name: 'Target date passed', exact: true })).toBeVisible();
  await expect(page.locator('.goal-outcome-card')).toContainText('Balance today');
});
