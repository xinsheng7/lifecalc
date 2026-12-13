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

test('compact planned purchases share wishlist data and preserve forecast editing', async ({ page }) => {
  await page.goto('/finance/timeline');
  await page.getByRole('button',{name:'Switch to dark mode'}).filter({visible:true}).click();
  const planned=page.getByRole('region',{name:'Future wishlist items'});
  await planned.getByRole('button',{name:'+ Add',exact:true}).click();
  const drawer=page.getByRole('dialog');
  await drawer.getByLabel('Name',{exact:true}).fill('Wireless Headset');
  await drawer.getByLabel('Total price including fees (RM)').fill('800');
  const before=await page.locator('.timeline-controls strong').textContent();
  await drawer.getByRole('button',{name:'Save plan'}).click();
  await expect(drawer).toHaveCount(0);
  await expect(planned.getByText('1 of 1 selected',{exact:false})).toBeVisible();
  await expect(page.locator('.timeline-controls strong')).not.toHaveText(before!);
  await planned.getByRole('button',{name:'Edit Wireless Headset'}).click();
  await drawer.getByRole('button',{name:'Installments',exact:true}).click();
  await drawer.getByRole('button',{name:'3 months',exact:true}).click();
  await drawer.getByRole('button',{name:'Save plan'}).click();
  await expect(planned.getByText(/3 installments/)).toBeVisible();
  for(const width of [360,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const align=await planned.locator('.impact-purchase-heading').evaluate(root=>{const a=root.querySelector('strong')!.getBoundingClientRect(),b=root.querySelector('button')!.getBoundingClientRect();return Math.abs(a.top+a.height/2-b.top-b.height/2);});
    expect(align).toBeLessThanOrEqual(1);
    const rowBox=(await planned.locator('li').boundingBox())!, headBox=(await planned.locator('.impact-purchase-heading').boundingBox())!, labelBox=(await planned.locator('.impact-purchase-heading label').boundingBox())!, metaBox=(await planned.locator('.impact-purchase-meta').boundingBox())!;
    expect(headBox.width).toBeGreaterThan(rowBox.width-30);
    expect(metaBox.y).toBeGreaterThanOrEqual(labelBox.y+labelBox.height-1);
    if(width===1440) expect((await planned.locator('li').boundingBox())!.height).toBeLessThanOrEqual(76);
    if(width===390||width===1440) await planned.screenshot({path:`test-results/planned-purchases-${width}.png`});
    await planned.getByRole('button',{name:'Edit Wireless Headset'}).click();
    expect((await drawer.boundingBox())!.width).toBeLessThanOrEqual(Math.min(440,width));
    if(width===390||width===1440) await drawer.screenshot({path:`test-results/planned-purchase-drawer-${width}.png`});
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
  }
  await planned.getByRole('checkbox',{name:'Wireless Headset',exact:true}).click();
  await expect(planned.getByText('0 of 1 selected',{exact:false})).toBeVisible();
  await expect(page.locator('.timeline-controls strong')).toHaveText(before!);
  await page.reload();
  await expect(planned.getByText(/3 installments/)).toBeVisible();
  await page.goto('/lists');
  await expect(page.getByRole('checkbox',{name:'Mark bought: Wireless Headset',exact:true})).toBeVisible();
  await expect(page.locator('.lists-price')).toHaveText('RM800.00');
});

test('unifies Planned Purchases and Purchase History layout with notes and hero total', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/finance/timeline');
  await page.getByRole('button', { name: 'Switch to dark mode' }).filter({ visible: true }).click();

  const workspace = page.locator('.timeline-purchases-workspace');
  const plannedPanel = page.locator('#purchases-panel-planned');
  const historyPanel = page.locator('#purchases-panel-history');

  await plannedPanel.getByRole('button', { name: '+ Add', exact: true }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('Name', { exact: true }).fill('osmo pocket 4');
  await drawer.getByLabel('Total price including fees (RM)').fill('2500');
  await drawer.getByRole('button', { name: 'Save plan' }).click();
  await expect(drawer).toHaveCount(0);

  await plannedPanel.getByRole('button', { name: '+ Add', exact: true }).click();
  await drawer.getByLabel('Name', { exact: true }).fill('razer soundbar');
  await drawer.getByLabel('Total price including fees (RM)').fill('300');
  await drawer.getByRole('button', { name: 'Save plan' }).click();
  await expect(drawer).toHaveCount(0);

  const historyTab = workspace.getByRole('tab', { name: 'Purchase History', exact: true });
  const plannedTab = workspace.getByRole('tab', { name: 'Planned Purchases', exact: true });
  await historyTab.click();
  await expect(historyPanel).toBeVisible();

  await historyPanel.getByRole('button', { name: '+ Add', exact: true }).click();
  await page.getByLabel('Purchased item name').fill('pc');
  await page.getByLabel('Purchase price (RM)', { exact: true }).fill('3500');
  await page.getByLabel('Payment status', { exact: true }).selectOption('paid');
  await page.getByLabel('Note (optional)').fill('Bought from Shopee, 3-year warranty');
  await page.getByRole('button', { name: 'Record purchase' }).click();
  await expect(drawer).toHaveCount(0);
  await expect(historyPanel.locator('.purchase-history-item-note', { hasText: 'Bought from Shopee, 3-year warranty' })).toBeVisible();

  await historyPanel.getByRole('button', { name: '+ Add', exact: true }).click();
  await page.getByLabel('Purchased item name').fill('s26u');
  await page.getByLabel('Purchase price (RM)', { exact: true }).fill('4399');
  await page.getByLabel('Payment status', { exact: true }).selectOption('paying');
  await page.getByRole('button', { name: 'Record purchase' }).click();
  await expect(drawer).toHaveCount(0);

  await historyPanel.getByRole('button', { name: 'Edit s26u', exact: true }).click();
  await page.getByLabel('Note (optional)').fill('Trade-in bonus applied');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(drawer).toHaveCount(0);
  await expect(historyPanel.locator('.purchase-history-item-note', { hasText: 'Trade-in bonus applied' })).toBeVisible();

  await expect(historyPanel.locator('.purchase-history-hero-value')).toHaveText('RM7,899.00');
  await expect(historyPanel.locator('.purchase-history-hero-count')).toContainText('2 items');

  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });

    await plannedTab.click();
    await expect(plannedPanel).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expectVerticallyCentered(
      plannedPanel.locator('.impact-purchase-heading').first(),
      plannedPanel.locator('.impact-purchase-heading').first().locator('> strong, .planned-purchase-row-actions > button'),
      `Planned heading ${width}`
    );
    const plannedCheck = await plannedPanel.evaluate(card => {
      const box = card.getBoundingClientRect();
      const overflow = [...card.querySelectorAll<HTMLElement>('button, input, select, summary')].some(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.left < box.left + 8 || r.right > box.right - 8);
      });
      const row = card.querySelector('.impact-purchase')!;
      const titleLeft = row.querySelector('.impact-purchase-heading label span')!.getBoundingClientRect().left;
      const meta = row.querySelector<HTMLElement>('.impact-purchase-meta')!;
      const metaTextLeft = meta.getBoundingClientRect().left + parseFloat(getComputedStyle(meta).paddingLeft);
      return { overflow, metaOffset: Math.abs(metaTextLeft - titleLeft) };
    });
    expect(plannedCheck.overflow).toBe(false);
    expect(plannedCheck.metaOffset).toBeLessThanOrEqual(2);
    if (width === 390 || width === 1440) {
      await workspace.screenshot({ path: `test-results/unified-planned-${width}-dark.png` });
    }

    await historyTab.click();
    await expect(historyPanel).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width >= 768) {
      await expectVerticallyCentered(
        historyPanel.locator('.impact-purchase-heading').first(),
        historyPanel.locator('.impact-purchase-heading').first().locator('> strong, .planned-purchase-row-actions > button, .planned-purchase-row-actions > select'),
        `History heading ${width}`
      );
    } else {
      const historyHeading = historyPanel.locator('.impact-purchase-heading').first();
      const row1Align = await historyHeading.evaluate(h => {
        const main = h.querySelector('.impact-purchase-main')!.getBoundingClientRect();
        const price = h.querySelector(':scope > strong')!.getBoundingClientRect();
        return Math.abs(main.top + main.height / 2 - (price.top + price.height / 2));
      });
      expect(row1Align).toBeLessThanOrEqual(1);
      await expectVerticallyCentered(
        historyHeading.locator('.planned-purchase-row-actions'),
        historyHeading.locator('.planned-purchase-row-actions').locator('> button, > select'),
        `History actions row ${width}`
      );
    }
    const historyCheck = await historyPanel.evaluate(card => {
      const box = card.getBoundingClientRect();
      const overflow = [...card.querySelectorAll<HTMLElement>('button, input, select, summary')].some(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.left < box.left + 8 || r.right > box.right - 8);
      });
      const row = card.querySelector('.impact-purchase')!;
      const titleLeft = row.querySelector('.purchase-history-name span')!.getBoundingClientRect().left;
      const meta = row.querySelector<HTMLElement>('.impact-purchase-meta')!;
      const metaTextLeft = meta.getBoundingClientRect().left + parseFloat(getComputedStyle(meta).paddingLeft);
      const heroSize = parseFloat(getComputedStyle(card.querySelector('.purchase-history-hero-value')!).fontSize);
      const rowPriceSize = parseFloat(getComputedStyle(row.querySelector('.impact-purchase-heading > strong')!).fontSize);
      return { overflow, metaOffset: Math.abs(metaTextLeft - titleLeft), heroSize, rowPriceSize };
    });
    expect(historyCheck.overflow).toBe(false);
    expect(historyCheck.metaOffset).toBeLessThanOrEqual(2);
    expect(historyCheck.heroSize).toBeGreaterThan(historyCheck.rowPriceSize);
    if (width === 1440) expect(historyCheck.heroSize).toBeGreaterThanOrEqual(28);
    if (width === 390 || width === 1440) {
      await workspace.screenshot({ path: `test-results/unified-history-${width}-dark.png` });
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Switch to light mode' }).filter({ visible: true }).click();
  await historyTab.click();
  await workspace.screenshot({ path: 'test-results/unified-history-1440-light.png' });
  await plannedTab.click();
  await workspace.screenshot({ path: 'test-results/unified-planned-1440-light.png' });
});

test('Activity purchase history shares unified layout, header order, and compact spacing', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/finance/activity');
  await page.getByRole('button', { name: 'Switch to dark mode' }).filter({ visible: true }).click();

  const legacyCard = page.locator('.ledger-legacy');
  await expect(legacyCard.getByRole('heading', { name: 'Purchase history & legacy records', exact: true })).toHaveCount(1);

  await legacyCard.getByRole('button', { name: '+ Add', exact: true }).click();
  const drawer = page.getByRole('dialog');
  await page.getByLabel('Purchased item name').fill('pc');
  await page.getByLabel('Purchase price (RM)', { exact: true }).fill('3500');
  await page.getByLabel('Payment status', { exact: true }).selectOption('paid');
  await page.getByLabel('Note (optional)').fill('5y');
  await page.getByRole('button', { name: 'Record purchase' }).click();
  await expect(drawer).toHaveCount(0);

  await legacyCard.getByRole('button', { name: '+ Add', exact: true }).click();
  await page.getByLabel('Purchased item name').fill('s26u');
  await page.getByLabel('Purchase price (RM)', { exact: true }).fill('4399');
  await page.getByLabel('Payment status', { exact: true }).selectOption('paying');
  await page.getByLabel('Note (optional)').fill('3y?');
  await page.getByRole('button', { name: 'Record purchase' }).click();
  await expect(drawer).toHaveCount(0);

  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const metrics = await legacyCard.evaluate(card => {
      const box = card.getBoundingClientRect();
      const header = card.querySelector('.purchase-panel-header')!.getBoundingClientRect();
      const hero = card.querySelector('.purchase-summary-hero')!.getBoundingClientRect();
      const heroSize = parseFloat(getComputedStyle(card.querySelector('.purchase-history-hero-value')!).fontSize);
      const row = card.querySelector('.impact-purchase')!;
      const rowPriceSize = parseFloat(getComputedStyle(row.querySelector('.impact-purchase-heading > strong')!).fontSize);
      const titleLeft = row.querySelector('.purchase-history-name span')!.getBoundingClientRect().left;
      const meta = row.querySelector<HTMLElement>('.impact-purchase-meta')!;
      const metaStyle = getComputedStyle(meta);
      const metaTextLeft = meta.getBoundingClientRect().left + parseFloat(metaStyle.paddingLeft);
      const metaMarginTop = parseFloat(metaStyle.marginTop);
      const overflow = [...card.querySelectorAll<HTMLElement>('button, input, select')].some(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.left < box.left + 8 || r.right > box.right - 8);
      });
      return {
        headerAboveHero: header.y + header.height <= hero.y + 1,
        heroSize,
        rowPriceSize,
        metaOffset: Math.abs(metaTextLeft - titleLeft),
        metaMarginTop,
        overflow,
      };
    });
    expect(metrics.headerAboveHero).toBe(true);
    expect(metrics.heroSize).toBeGreaterThan(metrics.rowPriceSize);
    if (width === 1440) expect(metrics.heroSize).toBeGreaterThanOrEqual(28);
    expect(metrics.metaOffset).toBeLessThanOrEqual(2);
    expect(metrics.metaMarginTop).toBeLessThanOrEqual(4);
    expect(metrics.overflow).toBe(false);

    if (width >= 768) {
      await expectVerticallyCentered(
        legacyCard.locator('.impact-purchase-heading').first(),
        legacyCard.locator('.impact-purchase-heading').first().locator('> strong, .planned-purchase-row-actions > button, .planned-purchase-row-actions > select'),
        `Activity history heading ${width}`
      );
    } else {
      await expectVerticallyCentered(
        legacyCard.locator('.planned-purchase-row-actions').first(),
        legacyCard.locator('.planned-purchase-row-actions').first().locator('> button, > select'),
        `Activity history actions ${width}`
      );
    }

    if (width === 390 || width === 1440) {
      await legacyCard.scrollIntoViewIfNeeded();
      await legacyCard.screenshot({ path: `test-results/activity-purchase-history-${width}-dark.png` });
    }
  }

  // Enable transactions and verify Record payment button fits cleanly at desktop and mobile
  await page.getByRole('button', { name: 'Set up transactions', exact: true }).click();
  await page.getByRole('button', { name: 'Preview opening balances', exact: true }).click();
  await page.getByRole('button', { name: 'Enable transactions', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(legacyCard.getByRole('button', { name: 'Record payment', exact: true }).first()).toBeVisible();

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const recordOverflow = await legacyCard.evaluate(card => {
      const box = card.getBoundingClientRect();
      return [...card.querySelectorAll<HTMLElement>('button, input, select')].some(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.left < box.left + 8 || r.right > box.right - 8);
      });
    });
    expect(recordOverflow).toBe(false);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Switch to light mode' }).filter({ visible: true }).click();
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)));
  await legacyCard.scrollIntoViewIfNeeded();
  await legacyCard.screenshot({ path: 'test-results/activity-purchase-history-1440-light.png' });
});

test('Planned Trips counts into the monthly breakdown and stays vertically centered', async ({ page }) => {
  await page.goto('/finance/timeline');
  const tripRegion = page.getByRole('region', { name: 'Planned Trips' });
  await expect(tripRegion).toBeVisible();
  await tripRegion.getByRole('button', { name: '+ Add trip', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Add trip', exact: true });
  await drawer.getByLabel('Trip name', { exact: true }).fill('Japan trip');
  await drawer.getByLabel('Total amount (RM)', { exact: true }).fill('5000');
  await drawer.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(drawer).toHaveCount(0);
  await expect(tripRegion.getByText('Japan trip', { exact: true })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Projected cash flow by month' }).getByRole('button', { name: /Purchases details/ }).first()).toHaveText('RM5,000.00');
  await tripRegion.getByRole('button', { name: 'Edit Japan trip', exact: true }).click();
  const editDrawer = page.getByRole('dialog', { name: 'Edit trip', exact: true });
  await editDrawer.getByLabel('Total amount (RM)', { exact: true }).fill('6200');
  await editDrawer.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(editDrawer).toHaveCount(0);
  await expect(tripRegion.getByText('RM6,200.00')).toBeVisible();
  await page.reload();
  await expect(tripRegion.getByRole('checkbox', { name: 'Japan trip', exact: true })).toBeChecked();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expectVerticallyCentered(
      tripRegion.locator('.planned-trip-item .impact-purchase-heading').first(),
      tripRegion.locator('.planned-trip-item .impact-purchase-heading').first().locator('> strong, .planned-purchase-row-actions > button'),
      `Planned trip row ${width}`
    );
  }
});