import { expect, test } from '@playwright/test';
import { POKEMON_GO_ITEM_GROUPS } from '../../src/data/pokemonGoItems';
import { POKEMON_GO_BAG_KEY } from '../../src/state/pokemonGoBag';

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

test('quantities persist and the clipboard contains the entire list', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
  await page.goto('/pokemon-go/bag');
  await expect(page.getByRole('heading', { name: 'Item bag', exact: true })).toBeVisible();
  await expect(page.getByText('Count every incubator, including those holding eggs and your unlimited one. Check Pokémon → Eggs → the incubator button.')).toBeAttached();
  const itemCount = POKEMON_GO_ITEM_GROUPS.reduce((count, group) => count + group.items.length, 0);
  await expect(page.locator('.pokemon-item-icon')).toHaveCount(itemCount);
  await expect.poll(() => page.locator('.pokemon-item-icon').evaluateAll(images => images.filter(image =>
    !(image instanceof HTMLImageElement) || !image.complete || image.naturalWidth === 0).length)).toBe(0);
  const iconPaths = await page.locator('.pokemon-item-icon').evaluateAll(images => images.map(image => image.getAttribute('src')));
  expect(new Set(iconPaths).size).toBe(itemCount);
  const bagSize = page.getByLabel('Bag size', { exact: true });
  await bagSize.fill('2000');
  const pokeBall = page.getByLabel('Poké Ball quantity', { exact: true });
  await pokeBall.fill('125');
  await page.getByLabel('Max Potion quantity', { exact: true }).fill('42');
  await page.getByLabel('Lucky Trinket quantity', { exact: true }).fill('3');
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}')['poke-ball'], POKEMON_GO_BAG_KEY)).toBe(125);
  await page.getByRole('button', { name: 'Copy entire list', exact: true }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Entire list copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Bag size: 2000');
  expect(copied).toContain('Poké Ball: 125');
  expect(copied).toContain('Max Potion: 42');
  expect(copied).toContain('Lucky Trinket: 3');
  expect(copied).toContain('Great Ball: 0');
  for (const group of POKEMON_GO_ITEM_GROUPS) {
    for (const [, name] of group.items) expect(copied.split('\n').some(line => line.startsWith(`${name}: `))).toBe(true);
  }
  await page.reload();
  await expect(bagSize).toHaveValue('2000');
  await expect(pokeBall).toHaveValue('125');
  await expect(page.getByLabel('Lucky Trinket quantity', { exact: true })).toHaveValue('3');
  await pokeBall.fill('');
  await pokeBall.press('Tab');
  await page.getByRole('button', { name: 'Copy entire list', exact: true }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Poké Ball: 0');
  await pokeBall.fill('-5');
  await expect(pokeBall).toHaveValue('');
  await pokeBall.fill('1.5');
  await expect(pokeBall).toHaveValue('');
  await bagSize.fill('');
  await bagSize.fill('-1');
  await expect(bagSize).toHaveValue('');
  await bagSize.fill('0');
  await expect(bagSize).toHaveValue('');
  await bagSize.fill('1.5');
  await expect(bagSize).toHaveValue('');
  await page.getByRole('button', { name: 'Copy entire list', exact: true }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).not.toContain('Bag size:');
  await expect(page.getByLabel('Lucky Trinket quantity', { exact: true })).toHaveValue('3');
});

test('clipboard denial provides the full selectable text and never claims success', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: async () => { throw new Error('Clipboard denied'); } },
  }));
  await page.goto('/pokemon-go/bag');
  await page.getByLabel('Poké Ball quantity', { exact: true }).fill('87');
  await page.getByRole('button', { name: 'Copy entire list', exact: true }).last().click();
  const fallback = page.getByLabel('Automatic copying is unavailable. Copy the selected text below.');
  await expect(fallback).toBeFocused();
  await expect(fallback).toContainText('Poké Ball: 87');
  await expect(fallback).toContainText('Lucky Trinket: 0');
  expect(await fallback.evaluate((element: HTMLTextAreaElement) => element.selectionEnd - element.selectionStart)).toBe((await fallback.inputValue()).length);
  await expect(page.getByRole('button', { name: 'Copied!', exact: true })).toHaveCount(0);
});

test('item totals and remaining space update while typing and changing capacity', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
  await page.goto('/pokemon-go/bag');
  const total = page.getByLabel('Total items', { exact: true });
  const left = page.getByLabel('Bag space left', { exact: true });
  const capacity = page.getByLabel('Bag size', { exact: true });
  const balls = page.getByLabel('Poké Ball quantity', { exact: true });
  const summary = page.getByRole('region', { name: 'Bag summary' });
  await expect(total).toHaveText('0');
  await expect(left).toHaveText('—');
  await expect(summary).toContainText('Enter your bag size');
  await capacity.fill('100');
  await expect(left).toHaveText('100');
  await balls.fill('70');
  await page.getByLabel('Potion quantity', { exact: true }).fill('20');
  await expect(total).toHaveText('90');
  await expect(left).toHaveText('10');
  await page.getByLabel('Gift quantity', { exact: true }).fill('20');
  await expect(total).toHaveText('110');
  await expect(left).toHaveText('10');
  await balls.fill('80');
  await expect(left).toHaveText('0');
  await expect(summary).toContainText('Bag full');
  await balls.fill('85');
  await expect(total).toHaveText('125');
  await expect(left).toHaveText('0');
  await expect(summary).toContainText('5 over capacity');
  await page.getByRole('button', { name: 'Copy entire list', exact: true }).first().click();
  const copiedSummary = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  expect(copiedSummary).toContain('Total items: 125\nBag space used: 105\nBag space left: 0\nOver capacity by: 5');
  await capacity.fill('120');
  await expect(left).toHaveText('15');
  await expect(summary).toContainText('105 of 120 spaces used');
  await page.reload();
  await expect(total).toHaveText('125');
  await expect(left).toHaveText('15');
  await balls.fill('');
  await expect(total).toHaveText('40');
  await expect(left).toHaveText('100');
  await capacity.fill('');
  await expect(left).toHaveText('—');
  await expect(total).toHaveText('40');
  await page.getByText('How bag space is counted', { exact: true }).click();
  await expect(page.getByText(/These items do not use bag space:/)).toBeVisible();
});

test('navigation exposes the new section on desktop and mobile', async ({ page }, testInfo) => {
  await page.goto('/work');
  if (testInfo.project.name.includes('mobile')) {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('dialog', { name: 'More workspaces' }).getByRole('link', { name: /Pokémon GO/ }).click();
    await expect(page.getByRole('button', { name: 'More', exact: true })).toHaveClass(/mobile-bottom-active/);
  } else {
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /Pokémon GO/ }).click();
  }
  await expect(page).toHaveURL('/pokemon-go');
  await expect(page).toHaveTitle('Pokémon GO · Raid & Max timeline — LifeCalc');
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Raid & Max timeline');
});

test('list fits phone, tablet, collapsed sidebar and desktop widths in both themes', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.goto('/pokemon-go/bag');
  await page.getByLabel('Bag size', { exact: true }).fill('2000');
  await page.getByLabel('Daily Adventure Incense quantity', { exact: true }).fill('999999999');
  await page.getByLabel('Poké Ball quantity', { exact: true }).fill('999999999');
  await page.getByLabel('Daily Adventure Incense quantity', { exact: true }).press('Tab');
  for (const theme of ['light', 'dark']) {
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    for (const width of [360, 390, 620, 719, 720, 768, 1024, 1199, 1200, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      const metricLines = await page.locator('.pokemon-bag-metrics output').evaluateAll(outputs => outputs.map(output => output.getClientRects().length));
      expect(metricLines).toEqual([1, 1]);
      const layout = await page.locator('.pokemon-bag-row').evaluateAll(rows => rows.map(row => {
        const label = row.firstElementChild!.getBoundingClientRect();
        const input = row.querySelector('input')!.getBoundingClientRect();
        return { gap: input.left - label.right, height: input.height, width: input.width };
      }));
      for (const row of layout) {
        expect(row.gap).toBeGreaterThanOrEqual(11);
        expect(row.height).toBeGreaterThanOrEqual(44);
        expect(row.width).toBeGreaterThanOrEqual(90);
      }
      const nestedScrollers = await page.locator('.pokemon-go-page *').evaluateAll(elements => elements.filter(element =>
        /auto|scroll/.test(getComputedStyle(element).overflowY) && element.scrollHeight > element.clientHeight + 1).length);
      expect(nestedScrollers).toBe(0);
      if (testInfo.project.name === 'desktop-chrome' && [390, 768, 1440].includes(width)) {
        await page.screenshot({ path: `tmp/pokemon-go-${theme}-${width}.png`, scale: 'css' });
        if (theme === 'dark' && width === 1440) await page.locator('.pokemon-bag-list').screenshot({ path: 'tmp/pokemon-go-all-icons.png', scale: 'css' });
      }
    }
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});
