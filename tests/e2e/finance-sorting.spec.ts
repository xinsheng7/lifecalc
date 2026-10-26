import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '../../src/state/defaults';
import type { CashHolding } from '../../src/types/finance';

const base = DEFAULT_FINANCE_STATE.holdings[0];
const holdings: CashHolding[] = [
  { ...base, id: 'cash-a', name: 'Everyday savings', balance: 12500.12 },
  { ...base, id: 'cash-b', name: 'Emergency savings with a long descriptive account name', balance: 8800.5 },
  { ...base, id: 'fd-a', name: 'Maybank deposit', balance: 20000, fixedDepositTenureMonths: 6, placementDate: '2026-01-31' },
  { ...base, id: 'fd-b', name: 'CIMB deposit', balance: 15000, fixedDepositTenureMonths: 12, placementDate: '2026-03-15' },
  { ...base, id: 'stock-a', name: 'ETF portfolio', balance: 6000.45, isStock: true, annualRatePercent: 0 },
  { ...base, id: 'stock-b', name: 'Shares portfolio', balance: 4000.75, isStock: true, annualRatePercent: 0 },
  { ...base, id: 'epf-a', name: 'EPF account A', balance: 50000, isEpf: true },
  { ...base, id: 'epf-b', name: 'EPF account B', balance: 18000, isEpf: true },
];
let entries: Record<string, string | null>;
const saved = () => JSON.parse(entries['lifecalc.finance'] ?? '{}').holdings as CashHolding[];
const ids = (rows: Locator) => rows.evaluateAll(es => es.map(e => e.getAttribute('data-holding-id')));
const visualIds = (rows: Locator) => rows.evaluateAll(es => [...es].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(e => e.getAttribute('data-holding-id')));

test.beforeEach(async ({ page }) => {
  entries = { 'lifecalc.finance': JSON.stringify(normalizeFinanceState({ ...DEFAULT_FINANCE_STATE, holdings })) };
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  await page.route('**/api/storage/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 1 } });
    if (path.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, change] of Object.entries(changes)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
});

async function beginDrag(page: Page, source: Locator, target: Locator) {
  const start = (await source.boundingBox())!, end = (await target.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2, end.y + end.height / 2, { steps: 8 });
}

test('Full Details previews all account categories, preserves fields and saves only on drop', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto('/finance/cash');
  await expect(page.locator('.compact-name-input').first()).toHaveValue('Everyday savings');
  const totals = await page.locator('.portfolio-header-summary strong').textContent();
  await page.getByRole('button', { name: /Full Details/ }).click();
  for (const category of ['flex', 'fd', 'stock', 'epf']) {
    const section = page.locator(`.category-${category}`), root = section.locator('.holding-sort-root'), rows = root.locator('[data-holding-id]');
    await root.scrollIntoViewIfNeeded();
    const before = await ids(rows), records = saved();
    const source = rows.last(), target = rows.first();
    // Variable row heights must preserve all fields and the expanded state.
    if (category === 'fd') await source.locator('.account-expand').click();
    const beforeBox = (await source.boundingBox())!, targetBox = (await target.boundingBox())!;
    const gap = beforeBox.y - targetBox.y - targetBox.height;
    await beginDrag(page, source.locator('.holding-sort-handle'), target.locator('.holding-sort-handle'));
    await expect(root).toHaveAttribute('data-sorting', 'true');
    await expect.poll(() => visualIds(rows)).toEqual([...before].reverse());
    expect((await source.boundingBox())!.width).toBe(beforeBox.width);
    expect((await source.boundingBox())!.height).toBe(beforeBox.height);
    expect((await source.boundingBox())!.y).toBeGreaterThanOrEqual((await root.boundingBox())!.y - 1);
    await expect.poll(async () => Math.abs((await target.boundingBox())!.y - (await root.locator('.holding-sort-slot').boundingBox())!.y - beforeBox.height - gap)).toBeLessThanOrEqual(1);
    expect(saved()).toEqual(records);
    await root.screenshot({ path: info.outputPath(`finance-drag-${category}.png`), scale: 'css' });
    await page.mouse.up();
    await expect.poll(() => ids(rows)).toEqual([...before].reverse());
    await expect.poll(() => saved().filter(h => before.includes(h.id)).map(h => h.id)).toEqual([...before].reverse());
    expect([...saved()].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...records].sort((a, b) => a.id.localeCompare(b.id)));
    if (category === 'fd') {
      await expect(rows.first().getByLabel('Placement date')).toHaveValue('2026-03-15');
      await expect(rows.first().getByRole('spinbutton', { name: 'FD tenure', exact: true })).toHaveValue('12');
    }
  }
  await expect(page.locator('.portfolio-header-summary strong')).toHaveText(totals!);
  const order = saved().map(h => h.id);
  await page.reload();
  await expect(page.locator('.compact-name-input')).toHaveCount(8);
  expect(await ids(page.locator('.compact-row'))).toEqual(order);
  await page.getByRole('button', { name: /Full Details/ }).click();
  await expect(page.locator('.account-fd').first().getByRole('button', { name: 'Actions for CIMB deposit', exact: true })).toBeVisible();
});

test('Compact Balances moves whole rows, cancels without saving, and retains keyboard sorting', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1400 });
  await page.goto('/finance/cash');
  await expect(page.locator('.compact-name-input').first()).toHaveValue('Everyday savings');
  const root = page.locator('.compact-ledger-content'), rows = root.locator('[data-holding-id]');
  await root.scrollIntoViewIfNeeded();
  const before = await ids(rows), records = saved(), total = await page.locator('.compact-total-value strong').textContent();
  const handle = root.getByRole('button', { name: 'Reorder EPF account B', exact: true });
  await beginDrag(page, handle, rows.first().locator('.holding-sort-handle'));
  await expect.poll(() => visualIds(rows)).toEqual([before[7], ...before.slice(0, 7)]);
  expect(saved()).toEqual(records);
  await root.screenshot({ path: info.outputPath('finance-compact-drag.png'), scale: 'css' });
  await page.keyboard.press('Escape'); await page.mouse.up();
  expect(await visualIds(rows)).toEqual(before);
  expect(saved()).toEqual(records);
  await handle.focus(); await handle.press('Home');
  await expect.poll(() => ids(rows)).toEqual([before[7], ...before.slice(0, 7)]);
  await expect(handle).toBeFocused();
  await expect(page.locator('.compact-total-value strong')).toHaveText(total!);
  expect([...saved()].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...records].sort((a, b) => a.id.localeCompare(b.id)));
});

test('Finance handles fit at every width and respect reduced motion', async ({ page }, info) => {
  await page.goto('/finance/cash');
  await expect(page.locator('.compact-name-input').first()).toHaveValue('Everyday savings');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const detailed of [false, true]) {
      await page.getByRole('button', { name: detailed ? /Full Details/ : /Compact Balances/ }).click();
      const row = page.locator(detailed ? '.holding-account' : '.compact-row').first();
      await row.scrollIntoViewIfNeeded();
      await expect(row.locator('.holding-sort-handle')).toBeVisible();
      expect(await row.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await row.screenshot({ path: info.outputPath(`finance-sort-${detailed ? 'details' : 'compact'}-${width}.png`), scale: 'css' });
    }
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const root = page.locator('.category-flex .holding-sort-root'), rows = root.locator('[data-holding-id]');
  await root.scrollIntoViewIfNeeded();
  await beginDrag(page, rows.last().locator('.holding-sort-handle'), rows.first().locator('.holding-sort-handle'));
  await expect(root).toHaveAttribute('data-sorting', 'true');
  expect(await rows.first().evaluate(e => parseFloat(getComputedStyle(e).transitionDuration))).toBeLessThanOrEqual(.001);
  await page.keyboard.press('Escape'); await page.mouse.up();
});

test('Finance supports touch preview and restores rows on a cancelled gesture', async ({ page, isMobile }, info) => {
  test.skip(!isMobile, 'Real touch gestures are covered on the mobile browser.');
  await page.goto('/finance/cash');
  await expect(page.locator('.compact-name-input').first()).toHaveValue('Everyday savings');
  await page.getByRole('button', { name: /Full Details/ }).click();
  const root = page.locator('.category-flex .holding-sort-root'), rows = root.locator('[data-holding-id]');
  await root.scrollIntoViewIfNeeded();
  const before = await ids(rows), records = saved();
  const start = (await rows.last().locator('.holding-sort-handle').boundingBox())!, end = (await rows.first().locator('.holding-sort-handle').boundingBox())!;
  const session = await page.context().newCDPSession(page);
  const begin = () => session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x + start.width / 2, y: start.y + start.height / 2 }] });
  const move = () => session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x + start.width / 2, y: end.y + end.height / 2 }] });
  await begin(); await move();
  await expect.poll(() => visualIds(rows)).toEqual([...before].reverse());
  expect(saved()).toEqual(records);
  await root.screenshot({ path: info.outputPath('finance-touch-drag.png'), scale: 'css' });
  await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await expect(root.locator('.holding-sort-slot')).toHaveCount(0);
  expect(await visualIds(rows)).toEqual(before);
  expect(saved()).toEqual(records);
  await begin(); await move();
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => ids(rows)).toEqual([...before].reverse());
  await expect.poll(() => saved().slice(0, 2).map(h => h.id)).toEqual([...before].reverse());
  await session.detach();
});

test('short-screen Finance dragging scrolls to distant accounts without changing balances', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/finance/cash');
  await expect(page.locator('.compact-name-input').first()).toHaveValue('Everyday savings');
  const root = page.locator('.compact-ledger-content'), rows = root.locator('[data-holding-id]');
  const handle = root.getByRole('button', { name: 'Reorder EPF account B', exact: true });
  const before = await ids(rows), records = saved();
  await handle.scrollIntoViewIfNeeded();
  const firstSlot = (await rows.first().boundingBox())!.y - (await root.boundingBox())!.y;
  const start = (await handle.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2, 65, { steps: 6 });
  await expect(root).toHaveAttribute('data-sorting', 'true');
  await expect.poll(() => root.locator('.holding-sort-slot').evaluate(e => parseFloat((e as HTMLElement).style.top)), { timeout: 10_000 }).toBeLessThanOrEqual(firstSlot + 1);
  expect(saved()).toEqual(records);
  await page.mouse.up();
  await expect.poll(() => saved().map(h => h.id)).toEqual([before[7], ...before.slice(0, 7)]);
  expect([...saved()].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...records].sort((a, b) => a.id.localeCompare(b.id)));
});
