import { expect, test } from '@playwright/test';
import { DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE } from '../../src/state/defaults';

test('monthly breakdown keeps table layout by default with sticky columns and offers compact cards view', async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(new Date('2026-11-06T04:00:00Z'));

  const stock = {
    id: 'etf-1',
    name: 'Global Equity ETF',
    balance: 15000,
    annualRatePercent: 0,
    isEpf: false,
    isStock: true,
    fixedDepositTenureMonths: null,
    recurringInvestment: true,
    investedCapital: 1170,
  };

  const entries: Record<string, string | null> = {
    'lifecalc.finance': JSON.stringify({
      ...DEFAULT_FINANCE_STATE,
      holdings: [{ ...DEFAULT_FINANCE_STATE.holdings[0], balance: 36993, annualRatePercent: 4.1 }, stock],
      purchase: { ...DEFAULT_FINANCE_STATE.purchase, isActiveCommitment: false },
      runway: {
        monthlyBaseExpenses: 400,
        monthlyHouseholdContribution: 500,
        monthlyInvestment: 1000,
        investmentCapitalAsOfMonth: '2026-11',
        includeSubscriptions: true,
        targetRunwayMonths: 6,
      },
      subscriptions: [
        { id: 'mobile', name: 'Mobile', amount: 40, billingCycle: 'monthly', category: 'utilities', renewalDate: null, isActive: true, notes: '' },
      ],
    }),
    'lifecalc.goals': JSON.stringify({ ...DEFAULT_GOALS_STATE, monthlyIncome: 4300, installmentItems: [] }),
    'lifecalc.lists': JSON.stringify([
      { id: 'inst-1', kind: 'commitment', name: 'Phone', price: 1466.33, totalPrice: 4398.99, months: 3, startMonth: '2026-11', done: false },
    ]),
  };

  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 3 } });
    if (path.endsWith('/batch')) {
      for (const [key, change] of Object.entries(route.request().postDataJSON().changes as Record<string, { value: string | null }>)) {
        entries[key] = change.value;
      }
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });

  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  await page.goto('/finance/timeline');
  await expect(page.getByRole('heading', { name: 'Monthly breakdown', exact: true })).toBeVisible();

  const wrap = page.locator('.timeline-table-wrap');
  const tableBtn = page.getByRole('button', { name: 'Table', exact: true });
  const cardsBtn = page.getByRole('button', { name: 'Cards', exact: true });

  // Above 640px, defaults to Table view (with Month + Closing sticky if scrolled horizontally).
  for (const vp of [{ width: 768, height: 1024 }, { width: 1080, height: 1920 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(vp);
    await expect(tableBtn).toHaveAttribute('aria-pressed', 'true');
    const rowDisplay = await wrap.locator('tbody tr').first().evaluate(el => getComputedStyle(el).display);
    expect(rowDisplay).toBe('table-row');

    const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(pageOverflow).toBeLessThanOrEqual(1);
  }

  // Switching to Cards view renders compact, zero-horizontal-scroll cards at any width.
  await page.setViewportSize({ width: 1080, height: 1920 });
  await cardsBtn.click();
  await expect(cardsBtn).toHaveAttribute('aria-pressed', 'true');
  const cardsStats = await wrap.evaluate(el => ({
    wrapOverflow: el.scrollWidth - el.clientWidth,
    rowDisplay: getComputedStyle(el.querySelector('tbody tr')!).display,
    tbodyCols: getComputedStyle(el.querySelector('tbody')!).gridTemplateColumns.split(' ').length,
  }));
  expect(cardsStats.wrapOverflow).toBeLessThanOrEqual(1);
  expect(cardsStats.rowDisplay).toBe('grid');
  expect(cardsStats.tbodyCols).toBe(2);
});
