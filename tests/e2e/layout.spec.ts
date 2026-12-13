import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_FINANCE_STATE } from '../../src/state/defaults';

const routes = ['/', '/finance/cash', '/finance/runway', '/finance/subscriptions',
  '/finance/snapshots', '/travel/budget', '/travel/transport', '/goals', '/parking-saman', '/work', '/missing-page'];

test.beforeEach(async ({ page }) => {
  // Isolate layout fixtures from the user's SQLite records and external providers.
  const entries: Record<string, string | null> = {
    'lifecalc.finance': JSON.stringify({ ...DEFAULT_FINANCE_STATE, snapshots: [
      { month: '2026-07', capturedAt: '2026-07-31T12:00:00Z', cash: 45000, fixedDeposits: 20000,
        stocks: 0, epf: 0, liabilities: 1000, netContributions: null, contributionStartMonth: null,
        notes: 'A long baseline note to check wrapping inside the sticky history column.' },
      { month: '2026-08', capturedAt: '2026-08-31T12:00:00Z', cash: 47000, fixedDeposits: 20000,
        stocks: 0, epf: 0, liabilities: 900, netContributions: 1500, contributionStartMonth: '2026-07', notes: '' },
    ] }),
    'lifecalc.workLog': JSON.stringify({ entries: [{ id: 'layout-work', version: 'Release with a longer name and accessibility improvements',
      releaseDate: '2026-08-30', notes: 'LongReferenceWithoutSpaces_abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789' }] }),
    'lifecalc.parkingSaman': JSON.stringify({ records: [{ id: 'layout-parking', occurredAt: '2026-08-26T03:30:00Z',
      createdAt: '2026-08-26T03:30:00Z', amount: 10, note: 'Office parking near the entrance — a longer note to check wrapping.' }],
    workDays: [2, 3, 4], benchmarkDailyRate: 8.4 }),
  };
  await page.route('**/api/storage/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 3 } });
    if (url.pathname.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, change] of Object.entries(changes)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(url.pathname.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.route('**/api/f1/**', route => route.fulfill({ status: 503, json: { error: 'Excluded from layout audit' } }));
});

async function expectContained(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  const internalScrollers = await page.locator('.app-content *').evaluateAll(elements => elements.filter(element => {
    const style = getComputedStyle(element);
    return element.getBoundingClientRect().height > 0 && /auto|scroll/.test(style.overflowY)
      && element.scrollHeight > element.clientHeight + 1 && !element.matches('textarea, select');
  }).map(element => element.className));
  expect(internalScrollers, 'Ordinary page cards should expand instead of scrolling vertically').toEqual([]);
}

test('Home summary cards keep readable widths beside the sidebar', async ({ page }, testInfo) => {
  const widths = testInfo.project.name.includes('mobile') ? [320, 390, 719] : [720, 768, 900, 1025, 1100, 1199, 1200, 1280, 1440, 1920];
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  await page.goto('/');
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expectContained(page);
    const cards = await page.locator('.dashboard-module-card').evaluateAll(elements => elements.map(element => {
      const card = element.getBoundingClientRect();
      const heading = element.querySelector('.module-title-wrap')!.getBoundingClientRect();
      return { width: card.width, headingWidth: heading.width };
    }));
    for (const card of cards) {
      expect(card.width, `Summary card squeezed at ${width}px`).toBeGreaterThanOrEqual(Math.min(320, width - 32));
      expect(card.headingWidth, `Summary heading squeezed at ${width}px`).toBeGreaterThanOrEqual(120);
    }
    const columns = await page.locator('.dashboard-module-grid').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length);
    const availableWidth = await page.locator('.dashboard-module-grid').evaluate(element => element.clientWidth);
    expect(columns, `Unexpected Home columns at ${width}px`).toBe(availableWidth >= 720 ? 2 : 1);
  }
});

for (const theme of ['light', 'dark'] as const) {
  test(`non-F1 pages fit desktop, tablet and phone widths in ${theme} mode`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const widths = testInfo.project.name.includes('mobile') ? [320, 390] : [768, 1024, 1440];
    await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of routes) {
        await test.step(`${width}px ${route}`, async () => {
          await page.goto(route);
          await expect(page.locator('h1')).toBeVisible();
          if (route === '/work') {
            await expect(page.getByRole('tab', { name: /Public Holidays/ })).toHaveAttribute('aria-selected', 'true');
            await expectContained(page);
            await page.getByRole('tab', { name: /Work Log/ }).click();
            await expect(page.getByRole('heading', { name: /Release with a longer name/ })).toBeVisible();
          }
          await expectContained(page);
          if (route === '/parking-saman') {
            await page.getByRole('tab', { name: /Analysis/ }).click();
            await expectContained(page);
          }
        });
      }
    }
  });
}

test('full holding details keep inline balances and earnings apart', async ({ page }, testInfo) => {
  const widths = testInfo.project.name.includes('mobile') ? [320, 390] : [1024, 1150, 1440];
  await page.goto('/finance/cash');
  await page.getByRole('button', { name: /Full Details/ }).click();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expectContained(page);
    const overlaps = await page.locator('.holding-account').evaluateAll(rows => rows.filter(row => {
      const control = row.querySelector('.account-balance')!.getBoundingClientRect();
      const earnings = row.querySelector('.account-yield')!.getBoundingClientRect();
      return Math.min(control.right, earnings.right) - Math.max(control.left, earnings.left) > 1
        && Math.min(control.bottom, earnings.bottom) - Math.max(control.top, earnings.top) > 1;
    }).length);
    expect(overlaps, `Type and earnings overlap at ${width}px`).toBe(0);
  }
});

test('holdings reflow without horizontal scrolling and keep account controls usable', async ({ page }, testInfo) => {
  const widths = testInfo.project.name.includes('mobile') ? [320, 390] : [768, 1024, 1100, 1280, 1355, 1356, 1440];
  await page.goto('/finance/cash');
  const ledger = page.getByRole('region', { name: 'Cash holdings', exact: true });
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expectContained(page);
    const layout = await ledger.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      return {
        overflow: element.scrollWidth - element.clientWidth,
        clippedCells: [...element.querySelectorAll('tbody td')].filter(cell => {
          const cellBounds = cell.getBoundingClientRect();
          return cellBounds.width > 0 && (cellBounds.left < bounds.left - 1 || cellBounds.right > bounds.right + 1);
        }).length,
        width: bounds.width,
        rowHeights: [...element.querySelectorAll('tbody tr')].map(row => row.getBoundingClientRect().height),
      };
    });
    expect(layout.overflow, `Holdings scroll horizontally at ${width}px`).toBeLessThanOrEqual(1);
    expect(layout.clippedCells, `Holding cells clip at ${width}px`).toBe(0);
    for (const height of layout.rowHeights) expect(height, `Compact row too tall at ${width}px`).toBeLessThanOrEqual(layout.width < 540 ? 144 : 84);
  }
  await page.setViewportSize({ width: 390, height: 900 });
  const firstRow = ledger.locator('tbody tr').first();
  const secondName = await ledger.getByRole('textbox', { name: 'Account 2 name', exact: true }).inputValue();
  await ledger.getByRole('button', { name: `Actions for ${secondName}`, exact: true }).click();
  await page.getByRole('menuitem', { name: `Move ${secondName} up`, exact: true }).press('Enter');
  await expect(firstRow.getByRole('textbox')).toHaveValue(secondName);
  const balance = firstRow.getByRole('spinbutton');
  await balance.fill('12345');
  await balance.blur();
  await page.getByRole('button', { name: /Full Details/ }).click();
  await expect(page.locator('.account-flex').first().getByRole('spinbutton', { name: 'Balance', exact: true })).toHaveValue('12345');
  await page.getByRole('button', { name: /Compact Balances/ }).click();
  await expect(firstRow.getByRole('spinbutton')).toHaveValue('12345');
  await firstRow.getByRole('button', { name: `Actions for ${secondName}`, exact: true }).click();
  await page.getByRole('menuitem', { name: `Remove ${secondName}`, exact: true }).click();
  await page.getByRole('button', { name: /Undo/ }).click();
  await expect(firstRow.getByRole('textbox')).toHaveValue(secondName);
});

test('compact ledger handles long names, large balances, accessible actions and unobstructed Quick Add', async ({ page }, testInfo) => {
  const widths = testInfo.project.name.includes('mobile') ? [320, 390, 480] : [768, 1100, 1440];
  await page.goto('/finance/cash');
  const row = page.locator('.compact-row').first();
  const longName = 'Savings account with a very long descriptive name — emergency and everyday expenses';
  await row.getByRole('textbox').fill(longName);
  await row.getByRole('spinbutton').fill('123456789.12');
  await row.getByRole('spinbutton').blur();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await row.scrollIntoViewIfNeeded();
    await expectContained(page);
    await expect(row.getByRole('spinbutton')).toHaveValue('123456789.12');
    const clipping = await row.getByRole('spinbutton').evaluate(element => element.scrollWidth - element.clientWidth);
    expect(clipping, `Large balance clipped at ${width}px`).toBeLessThanOrEqual(1);
    const trigger = row.getByRole('button', { name: `Actions for ${longName}` });
    await trigger.focus();
    await trigger.press('Enter');
    const menu = page.getByRole('menu', { name: `Actions for ${longName}` });
    await expect(menu).toBeVisible();
    await expect(page.getByRole('menuitem', { name: `Move ${longName} down` })).toBeFocused();
    await page.keyboard.press('End');
    await expect(page.getByRole('menuitem', { name: `Remove ${longName}` })).toBeFocused();
    const bounds = await menu.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(900);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(menu).not.toBeVisible();
    await trigger.click();
    await page.keyboard.press('Tab');
    await expect(menu).not.toBeVisible();
    await expect(trigger).not.toBeFocused();
    await trigger.click();
    await row.getByRole('textbox').click();
    await expect(menu).not.toBeVisible();
    const quickAddOverlap = await row.evaluate(element => {
      const row = element.getBoundingClientRect();
      const quick = document.querySelector('.quick-actions-trigger')!.getBoundingClientRect();
      return Math.min(row.right, quick.right) > Math.max(row.left, quick.left) && Math.min(row.bottom, quick.bottom) > Math.max(row.top, quick.top);
    });
    expect(quickAddOverlap).toBe(false);
  }
  await page.getByRole('button', { name: 'Quick actions', exact: true }).click();
  await page.getByRole('menuitem', { name: /Manage subscriptions/ }).click();
  await expect(page).toHaveURL(/\/finance\/subscriptions/);
});

test('compact ledger still supports dragging accounts', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Touch users reorder through the account action menu.');
  await page.goto('/finance/cash');
  const names = page.locator('.compact-name-input');
  const firstName = await names.first().inputValue();
  const secondName = await names.nth(1).inputValue();
  await page.locator('.compact-row').first().hover();
  const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
  await page.locator('.compact-drag-handle').first().dispatchEvent('dragstart', { dataTransfer });
  await page.locator('.compact-row').nth(1).dispatchEvent('dragover', { dataTransfer });
  await page.locator('.compact-row').nth(1).dispatchEvent('drop', { dataTransfer });
  await expect(names.first()).toHaveValue(secondName);
  await expect(names.nth(1)).toHaveValue(firstName);
});

test('snapshot history remains contained and can be scrolled with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/finance/snapshots');
  const history = page.getByRole('region', { name: /Monthly snapshot history table/ });
  await history.focus();
  await history.press('ArrowRight');
  await expect.poll(() => history.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
  await expectContained(page);
});
