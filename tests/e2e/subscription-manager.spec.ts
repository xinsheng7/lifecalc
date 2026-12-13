import { expect, test } from '@playwright/test';
import { expectVerticallyCentered } from './layout-assertions';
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

test('subscriptions use compact hub lists and saved drawer edits', async ({ page }) => {
  await page.goto('/finance/subscriptions');
  await page.getByRole('button',{name:'Switch to dark mode'}).filter({visible:true}).click();
  const manager=page.locator('.subscription-manager');
  await expect(manager.getByRole('heading',{name:'Subscriptions & bills',exact:true})).toHaveCount(1);
  await expect(page.getByText(/Manage subscriptions & bills/)).toHaveCount(0);
  await expect(manager.getByText(/Included in Expenses/)).toBeVisible();
  await expect(manager.locator('.sub-presets-bar')).toHaveCount(0);
  const initial=await manager.locator('.subscription-kpis strong').first().textContent();
  await manager.getByRole('button',{name:'+ Add',exact:true}).click();
  let drawer=page.getByRole('dialog',{name:'Add subscription',exact:true});
  await drawer.getByText('Start from a preset',{exact:true}).click();
  await drawer.getByRole('button',{name:/Netflix Premium/}).click();
  await expect(drawer.getByLabel('Subscription / Bill Name')).toHaveValue('Netflix Premium (4K)');
  await expect(manager.locator('.subscription-kpis strong').first()).toHaveText(initial!);
  await drawer.getByLabel('Subscription / Bill Name').fill('Test annual service');
  await drawer.getByRole('button',{name:'Annual / Yearly',exact:true}).click();
  await drawer.getByLabel('Annual Amount',{exact:true}).fill('120');
  await drawer.getByLabel('Next Renewal Date',{exact:true}).fill('2027-01-31');
  await drawer.getByRole('button',{name:'Save subscription',exact:true}).click();
  const row=manager.locator('li').filter({hasText:'Test annual service'});
  await expect(row).toContainText('RM120.00');
  await expect(row).toContainText('RM10.00/mo');
  await expect(row).toContainText('31 Jan 2027');
  await row.getByRole('button',{name:'Edit Test annual service',exact:true}).click();
  drawer=page.getByRole('dialog',{name:'Edit subscription',exact:true});
  for(const width of [360,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    expect((await drawer.boundingBox())!.width).toBeLessThanOrEqual(Math.min(width,440));
    if(width===390||width===1440) await drawer.screenshot({path:`test-results/subscription-drawer-${width}.png`});
  }
  await drawer.getByLabel('Annual Amount',{exact:true}).fill('999');
  await drawer.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(row).toContainText('RM120.00');
  for(const width of [360,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const alignment=await row.evaluate(root=>{const a=root.querySelector('.installment-actions')!.getBoundingClientRect(),b=root.querySelector('.installment-amount')!.getBoundingClientRect();return Math.abs(a.top+a.height/2-b.top-b.height/2);});
    expect(alignment).toBeLessThanOrEqual(1);
    if(width>=768) { const values=await manager.locator('.subscription-kpis > div > strong').evaluateAll(elements=>elements.map(element=>element.getBoundingClientRect().top)); expect(Math.max(...values)-Math.min(...values)).toBeLessThanOrEqual(1); }
    if(width===390||width===1440) { await page.mouse.move(0,0); await page.evaluate(()=>window.scrollTo(0,0)); await page.screenshot({path:`test-results/subscription-list-${width}.png`,fullPage:true}); }
  }
  await row.getByLabel('Actions for Test annual service',{exact:true}).click();
  await row.getByRole('button',{name:'Pause subscription',exact:true}).click();
  await expect(row).toContainText('Paused');
  await expect(manager.locator('.subscription-kpis strong').first()).toHaveText(initial!);
  await row.getByRole('button',{name:'Remove subscription',exact:true}).click();
  await expect(row).toHaveCount(0);
  await manager.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(row).toContainText('Paused');
  await page.reload();
  await expect(row).toContainText('Paused');
  await expect(row).toContainText('31 Jan 2027');
  await manager.getByRole('group',{name:'Filter subscriptions by category'}).getByRole('button',{name:/Utilities/}).click();
  await expect(row).toHaveCount(0);
  await expect(manager.locator('li')).toHaveCount(2);
});

test('shows green indicator for active subscriptions and orange indicator for scheduled ones', async ({ page }) => {
  await page.goto('/finance/timeline');
  await page.getByRole('button', { name: 'Switch to dark mode' }).filter({ visible: true }).click();
  await page.getByText('Manage bills & installments', { exact: true }).click();
  await page.getByRole('tab', { name: 'Subscriptions & bills', exact: true }).click();

  const manager = page.locator('.subscription-manager');
  await manager.getByRole('button', { name: '+ Add', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Add subscription', exact: true });
  await drawer.getByLabel('Subscription / Bill Name').fill('Future Insurance');
  await drawer.getByLabel('Monthly Amount', { exact: true }).fill('300');
  await drawer.getByLabel('Start date (optional)').fill('2099-02-01');
  await drawer.getByRole('button', { name: 'Save subscription', exact: true }).click();
  await expect(drawer).toHaveCount(0);

  const activeRow = manager.locator('li[data-subscription-status="active"]').first();
  const scheduledRow = manager.locator('li[data-subscription-status="scheduled"]').filter({ hasText: 'Future Insurance' });
  await expect(activeRow.locator('.subscription-status-badge.is-active')).toHaveText('Active');
  await expect(scheduledRow.locator('.subscription-status-badge.is-scheduled')).toHaveText('Scheduled');
  await expect(scheduledRow).toContainText('Starts 1 Feb 2099');

  const colors = await manager.evaluate(() => {
    const activeDot = getComputedStyle(document.querySelector('.subscription-status-badge.is-active .subscription-status-dot')!).backgroundColor;
    const scheduledDot = getComputedStyle(document.querySelector('.subscription-status-badge.is-scheduled .subscription-status-dot')!).backgroundColor;
    const activeTile = getComputedStyle(document.querySelector('li[data-subscription-status="active"] .impact-icon-tile')!).color;
    const scheduledTile = getComputedStyle(document.querySelector('li[data-subscription-status="scheduled"] .impact-icon-tile')!).color;
    return { activeDot, scheduledDot, activeTile, scheduledTile };
  });
  expect(colors.activeDot).not.toBe(colors.scheduledDot);
  expect(colors.activeTile).not.toBe(colors.scheduledTile);

  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expectVerticallyCentered(
      scheduledRow.locator('.subscription-status-badge'),
      scheduledRow.locator('.subscription-status-dot'),
      `Scheduled badge ${width}`
    );
    const align = await scheduledRow.evaluate(root => {
      const a = root.querySelector('.installment-actions')!.getBoundingClientRect();
      const b = root.querySelector('.installment-amount')!.getBoundingClientRect();
      return Math.abs(a.top + a.height / 2 - (b.top + b.height / 2));
    });
    expect(align).toBeLessThanOrEqual(1);
    if (width === 390 || width === 1440) {
      await manager.scrollIntoViewIfNeeded();
      await manager.screenshot({ path: `test-results/subscription-indicators-${width}-dark.png` });
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Switch to light mode' }).filter({ visible: true }).click();
  await manager.scrollIntoViewIfNeeded();
  await manager.screenshot({ path: 'test-results/subscription-indicators-1440-light.png' });
});