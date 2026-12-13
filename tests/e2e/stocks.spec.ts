import { test, expect } from '@playwright/test';
import { expectVerticallyCentered } from './layout-assertions';

test('stocks watchlist persists, filters, removes, links and aligns responsively', async ({ page }) => {
  const entries: Record<string,string|null> = {};
  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({json:{initialized:true,keyCount:0}});
    if (path.endsWith('/batch')) { for (const [key, change] of Object.entries(route.request().postDataJSON().changes as Record<string,{value:string|null}>)) entries[key]=change.value; return route.fulfill({json:{saved:true}}); }
    const key=decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({json:{found:entries[key]!=null,value:entries[key]??null}});
  });
  await page.route('https://s3.tradingview.com/**', route => route.abort());
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme','dark'));
  await page.goto('/stocks');
  await expect(page.getByRole('heading',{name:'Stocks',exact:true})).toBeVisible();
  await expect(page.getByText('Chart unavailable.')).toBeVisible();
  await page.getByRole('button',{name:'Malaysia · MYR',exact:true}).click();
  await page.getByRole('button',{name:'Add to watchlist',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByLabel('Ticker',{exact:true}).fill('MAYBANK');
  await dialog.getByLabel('Display name (optional)').fill('Malayan Banking Berhad — a long watchlist display name');
  await dialog.getByRole('button',{name:'Add to watchlist',exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('link',{name:'View MYX:MAYBANK quote'})).toHaveAttribute('href','https://www.tradingview.com/symbols/MYX-MAYBANK/');
  await page.reload();
  await page.getByRole('button',{name:'Malaysia · MYR',exact:true}).click();
  const pick=page.locator('.stocks-pick');
  await expect(pick).toHaveCount(1); await pick.click();
  for (const width of [360,390,768,1024,1440]) {
    await page.setViewportSize({width,height:950});
    await expectVerticallyCentered(pick,pick.locator('span'),'stock label and ticker');
    const link=page.getByRole('link',{name:'View MYX:MAYBANK quote'});
    await expectVerticallyCentered(link,link.locator('span,svg'),'quote action');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({path:`outputs/stocks-${width}.png`,fullPage:true});
  }
  await page.getByLabel('Filter watchlist').fill('no match');await expect(pick).toHaveCount(0);
  await page.getByLabel('Filter watchlist').fill('');
  await page.getByRole('button',{name:'Add to watchlist',exact:true}).click();
  await dialog.getByLabel('Ticker',{exact:true}).fill('MAYBANK');
  await dialog.getByRole('button',{name:'Add to watchlist',exact:true}).click();
  await expect(dialog).toContainText('already in your watchlist');
  await page.keyboard.press('Escape');
  page.once('dialog', dialog=>dialog.accept());
  await page.getByRole('button',{name:'Actions for MYX:MAYBANK watchlist'}).click();
  await page.getByRole('menuitem',{name:'Remove MYX:MAYBANK'}).click();
  await expect(pick).toHaveCount(0);
  await expect.poll(() => JSON.parse(entries['lifecalc.stocks']!)).toEqual([]);
  await page.locator('a[href="/finance/overview"]').first().click();
  await page.locator('a[href="/stocks"]').first().click();
  await expect(page.getByRole('heading',{name:'Stocks',exact:true})).toBeVisible();
});


test('US TradingView widget loads without credentials', async ({ page }) => {
  await page.route('**/api/storage/**', route => route.fulfill({json:{initialized:true,keyCount:0,found:false,value:null}}));
  await page.goto('/stocks');
  const frame = page.locator('.stocks-chart iframe');
  await expect(frame).toBeVisible({timeout:25000});
  await expect(frame).toHaveAttribute('src', /tradingview/);
  const config=JSON.parse(decodeURIComponent((await frame.getAttribute('src'))!.split('#')[1]));
  expect(config.backgroundColor).toBe(await page.locator('.stocks-detail-panel').evaluate(n=>getComputedStyle(n).getPropertyValue('--paper').trim()));
  expect(config.gridLineColor).toBe(await page.locator('.stocks-detail-panel').evaluate(n=>getComputedStyle(n).getPropertyValue('--line').trim()));
  expect(config.dateRanges).toEqual(['1d|1','1m|30','3m|60','12m|1D','all|1W']);
  await page.waitForTimeout(4000);
  for (const width of [390,1440]) {
    await page.setViewportSize({width,height:950});
    await page.waitForTimeout(2000);
    const box=await frame.boundingBox();expect(box!.height).toBeGreaterThanOrEqual(340);
    await page.screenshot({path:`outputs/stocks-us-live-${width}.png`,fullPage:true});
  }
});
