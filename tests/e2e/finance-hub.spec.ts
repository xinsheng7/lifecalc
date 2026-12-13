import { expect, test } from '@playwright/test';
import { DEFAULT_FINANCE_STATE } from '../../src/state/defaults';

test.beforeEach(async ({ page }) => {
  const entries: Record<string, string | null> = { 'lifecalc.finance': JSON.stringify({ ...DEFAULT_FINANCE_STATE,
    includeStock: true,
    holdings: [
      { ...DEFAULT_FINANCE_STATE.holdings[0], name: 'Emergency savings with a very long descriptive account name', balance: 123456789.12 },
      DEFAULT_FINANCE_STATE.holdings[1], DEFAULT_FINANCE_STATE.holdings[2],
      { ...DEFAULT_FINANCE_STATE.holdings[1], id: 'shares', name: 'Shares / ETF valuation', isStock: true, annualRatePercent: 0 },
      { ...DEFAULT_FINANCE_STATE.holdings[3], balance: 10000, annualRatePercent: 5 },
    ], purchase: { ...DEFAULT_FINANCE_STATE.purchase, paymentMode: 'installment', price: 17822.4, monthlyPayment: 1485.2, installmentMonths: 12, isActiveCommitment: false },
  }) };
  await page.route('**/api/storage/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 1 } });
    if (url.pathname.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, change] of Object.entries(changes)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(url.pathname.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.route('**/api/f1/**', route => route.fulfill({ status: 503, json: { error: 'Not used in Finance tests' } }));
});


test('four-section navigation preserves data and exposes every planning tool', async ({ page }) => {
  test.setTimeout(180000);
  await page.goto('/finance/overview');
  await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toHaveAttribute('aria-selected','true');
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  await page.reload();
  for (const width of [360,390,768,1024,1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const section of ['Overview','Accounts','Activity','Planning']) {
      await page.getByRole('tab', { name: section, exact: true }).click();
      await expect(page.getByRole('button', {name: '+ Add New', exact: true})).toBeVisible();
      if (section === 'Planning') {
        await expect(page.getByRole('button', { name: /Wishlist & shopping|Bills & installments|Emergency runway|Growth forecast|FD ladder|Savings goals|Payments & linked workflows|Purchase scenarios|Purchase calculator/ })).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'Balance timeline', exact: true })).toBeVisible();
      }
      if (section === 'Overview') {
        await expect(page.getByRole('heading', { name: 'Emergency runway & burn rate', exact: true })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Monthly net cash flow', exact: true })).toBeVisible();
      }
      if (section === 'Activity') {
        await expect(page.getByRole('heading', { name: 'Growth projection', exact: true })).toBeVisible();
        await expect(page.getByRole('heading', { name: '12-Month FD maturity ladder', exact: true })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Transactions', exact: true })).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'Purchase history & legacy records', exact: true })).toHaveCount(0);
      }
      const addButton = await page.getByRole('button', { name: '+ Add New', exact: true }).boundingBox();
      expect(addButton).not.toBeNull();
      expect(addButton!.width).toBeGreaterThanOrEqual(44);
      expect(Math.abs(addButton!.height - 44)).toBeLessThanOrEqual(1);
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({path: 'outputs/finance-hub-'+width+'-'+section+'.png',fullPage:true});
    }
  }
  await page.getByRole('button',{name:'+ Add New',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Add New',exact:true})).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Add New', exact: true }).getByRole('button', { name: /Savings goal/ })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Add New', exact: true }).getByRole('button', { name: /Linked payments & investments/ })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Add New', exact: true }).getByRole('button', { name: /^Planned trip/ })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Add New', exact: true }).getByRole('button', { name: 'Bill or installment' })).toBeVisible();
  const dialogBox = await page.getByRole('dialog',{name:'Add New',exact:true}).boundingBox();
  const viewport = page.viewportSize()!;
  expect(Math.abs(dialogBox!.x + dialogBox!.width/2 - viewport.width/2)).toBeLessThanOrEqual(2);
  expect(Math.abs(dialogBox!.y + dialogBox!.height/2 - viewport.height/2)).toBeLessThanOrEqual(2);
  await page.screenshot({path:'outputs/finance-hub-quick-add.png',fullPage:true});
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'+ Add New',exact:true})).toBeFocused();
  await page.getByRole('button',{name:'+ Add New',exact:true}).click();
  await page.getByRole('button',{name:'Purchase record Record a completed purchase in Purchase History'}).click();
  await expect(page.locator('#purchase-history-form')).toBeVisible();
  await page.getByLabel('Purchased item name').fill('UI verification purchase');
  await page.getByLabel('Purchase price (RM)').fill('800');
  await page.getByRole('button',{name:'Record purchase',exact:true}).click();
  await expect(page.getByText('UI verification purchase',{exact:true})).toBeVisible();
  await page.getByRole('tab',{name:'Accounts',exact:true}).click();
  await expect(page.getByRole('table', {name:'Cash holdings balances'})).toBeVisible();
  await page.getByRole('button',{name:'Edit Emergency savings with a very long descriptive account name balance',exact:true}).click();
  await expect(page.getByRole('dialog').getByLabel('Balance',{exact:true})).toHaveValue('123456789.12');
  await page.keyboard.press('Escape');

});

test('legacy finance destinations stay reachable', async ({page})=> {
  for (const [path, selected] of [['cash','Accounts'],['runway','Overview'],['timeline','Planning'],['subscriptions','Planning'],['lists','Planning'],['snapshots','Overview']]) {
    await page.goto('/finance/'+path);
    await expect(page.getByRole('tab',{name:selected,exact:true})).toHaveAttribute('aria-selected','true');
  }
});

test('Overview quick links scroll directly to the target Planning sections', async ({ page }) => {
  await page.goto('/finance/overview');
  await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('button', { name: 'Open planner →', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Planning', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Planned Purchases', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect.poll(async () => {
    const metrics = await page.locator('.timeline-purchases-workspace').evaluate((el) => ({
      scrollY: window.scrollY,
      top: el.getBoundingClientRect().top,
      height: window.innerHeight,
    }));
    return metrics.scrollY > 150 && metrics.top >= -20 && metrics.top < metrics.height * 0.5;
  }).toBe(true);

  await page.getByRole('tab', { name: 'Overview', exact: true }).click();
  await page.getByRole('button', { name: 'View purchase history →', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Purchase History', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect.poll(async () => {
    const metrics = await page.locator('.timeline-purchases-workspace').evaluate((el) => ({
      scrollY: window.scrollY,
      top: el.getBoundingClientRect().top,
      height: window.innerHeight,
    }));
    return metrics.scrollY > 150 && metrics.top >= -20 && metrics.top < metrics.height * 0.5;
  }).toBe(true);

  await page.getByRole('tab', { name: 'Overview', exact: true }).click();
  await page.getByRole('button', { name: 'Manage payments →', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Balance timeline', exact: true })).toBeVisible();
  const paymentsDisclosure = page.locator('.timeline-payment-disclosure');
  await expect(paymentsDisclosure).toHaveAttribute('open', '');
  await expect.poll(async () => {
    const metrics = await paymentsDisclosure.evaluate((el) => ({
      scrollY: window.scrollY,
      top: el.getBoundingClientRect().top,
      height: window.innerHeight,
    }));
    return metrics.scrollY > 150 && metrics.top >= -20 && metrics.top < metrics.height * 0.5;
  }).toBe(true);
});

test('Monthly breakdown Closing header aligns with values and highlights final row', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/finance/planning');
    const tableWrap = page.locator('.timeline-table-wrap');
    await expect(tableWrap).toBeVisible();
    const metrics = await tableWrap.evaluate((el) => {
      const th = el.querySelector('thead th:last-child')!;
      const r1 = el.querySelector('tbody tr:first-child td.table-closing strong')!;
      const rf = el.querySelector('tbody tr.timeline-final-row td.table-closing strong')!;
      const range = document.createRange();
      range.selectNodeContents(th);
      const thRight = range.getBoundingClientRect().right;
      const r1Right = r1.getBoundingClientRect().right;
      const rfRight = rf.getBoundingClientRect().right;
      return {
        row1Diff: Math.abs(thRight - r1Right),
        finalDiff: Math.abs(thRight - rfRight),
        finalCount: el.querySelectorAll('tbody tr.timeline-final-row').length,
      };
    });
    expect(metrics.finalCount).toBe(1);
    expect(metrics.row1Diff).toBeLessThanOrEqual(2);
    expect(metrics.finalDiff).toBeLessThanOrEqual(2);
    await tableWrap.screenshot({ path: `outputs/closing-col-${width}.png` });
  }
});
