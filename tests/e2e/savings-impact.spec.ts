import { expect, test } from '@playwright/test';
import { DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE } from '../../src/state/defaults';

test('planning removes Savings impact and selected purchases update the scenario immediately', async ({ page }) => {
  const entries: Record<string, string | null> = {
    'lifecalc.finance': JSON.stringify({ ...DEFAULT_FINANCE_STATE, activeTab: 'planning', purchase: { ...DEFAULT_FINANCE_STATE.purchase, isActiveCommitment: false } }),
    'lifecalc.goals': JSON.stringify({ ...DEFAULT_GOALS_STATE, monthlyIncome: 5000, installmentItems: [] }),
    'lifecalc.lists': JSON.stringify([
      { id: 'camera', name: 'Camera', kind: 'purchase', price: 1200, done: false },
      { id: 'headphones', name: 'Headphones', kind: 'purchase', price: 600, done: false },
    ]),
  };
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: Object.keys(entries).length } });
    if (path.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes;
      for (const [key, change] of Object.entries(changes) as [string, { value: string | null }][]) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.goto('/finance/planning');
  const plannerTools = page.getByLabel('Planning tools');
  await expect(plannerTools.getByRole('button', { name: /Savings impact/ })).toHaveCount(0);
  await expect(page.locator('.savings-impact')).toHaveCount(0);

  const scenarioButton = plannerTools.getByRole('button', { name: /Purchase scenarios/ });
  await scenarioButton.click();
  await expect(scenarioButton).toHaveAttribute('aria-pressed', 'true');
  const scenario = page.getByRole('region', { name: 'Selected planning tool' });
  await expect(scenario.getByRole('heading', { name: 'Purchase scenarios' })).toBeVisible();
  await expect(scenario.getByRole('heading', { name: 'Purchase scenario', exact: true })).toBeVisible();

  const selectedSummary = scenario.locator('.lists-scenario-controls > div').first();
  const monthlySummary = scenario.locator('.lists-scenario-controls > div').nth(1);
  const remaining = scenario.locator('.lists-scenario-result');
  await expect(selectedSummary).toContainText('Selected · 0 items');
  const beforeRemaining = await remaining.locator('strong').textContent();
  const camera = scenario.locator('.lists-selection label').filter({ hasText: 'Camera' });
  await camera.getByRole('checkbox').check();
  await expect(camera).toHaveAttribute('data-selected', 'true');
  await expect(selectedSummary).toContainText('Selected · 1 item');
  await expect(selectedSummary).toContainText('1,200.00');
  await expect(monthlySummary).toContainText('100.00');
  await expect(remaining.locator('strong')).not.toHaveText(beforeRemaining ?? '');
  await expect(remaining).toContainText('− scenario RM100.00');

  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    const card = await scenarioButton.boundingBox();
    expect(card).not.toBeNull();
    if (width === 390 || width === 1440) await page.screenshot({ path: `outputs/planning-purchase-scenario-${width}.png`, fullPage: true });
  }
});
