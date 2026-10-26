import { expect, test, type Page } from '@playwright/test';
import type { ParkingSamanState } from '../../src/types/parking';

const key = 'lifecalc.parkingSaman';
const fixture: ParkingSamanState = { workDays: [2, 3, 4], benchmarkDailyRate: 8.4, records: [
  { id: 'known-evening', occurredAt: '2026-08-27T20:29:00+08:00', createdAt: '2026-08-28T09:00:00+08:00', amount: 15, note: 'Bangsar office entrance', incidentTimeStatus: 'known' },
  { id: 'legacy', occurredAt: '2026-08-27T14:20:21.123+08:00', createdAt: '2026-08-29T20:29:00+08:00', amount: 10, note: 'LongReferenceWithoutSpaces_abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789' },
  { id: 'morning', occurredAt: '2026-07-15T10:00:00+08:00', createdAt: '2026-07-15T10:00:00+08:00', amount: 10, note: 'SS15', incidentTimeStatus: 'known' },
  { id: 'old', occurredAt: '2024-09-12T12:00:00+08:00', createdAt: '2024-09-12T12:00:00+08:00', amount: 1000000.99, note: '', incidentTimeStatus: 'unknown' },
] };
async function mockStorage(page: Page) {
  const entries: Record<string, string | null> = { [key]: JSON.stringify(fixture) };
  await page.route('**/api/storage/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 1 } });
    if (url.pathname.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [entryKey, change] of Object.entries(changes)) entries[entryKey] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const entryKey = decodeURIComponent(url.pathname.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[entryKey] != null, value: entries[entryKey] ?? null } });
  });
  await page.route('**/api/f1/**', route => route.fulfill({ status: 503, json: { error: 'Unused in parking tests' } }));
}
async function contained(page: Page, width: number) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: `Page overflow at ${width}px` }).toBeLessThanOrEqual(1);
  const clipped = await page.locator('.parking-data-panel, .parking-record, .parking-history-tools, .parking-header-totals, .parking-editor-form').evaluateAll(elements => elements.filter(el => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1).map(el => el.className));
  expect(clipped, `Parking panels overflow at ${width}px`).toEqual([]);
}

for (const theme of ['dark', 'light']) test(`records, analysis, and editor reflow in ${theme}`, async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await mockStorage(page);
  await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
  await page.goto('/parking-saman');
  await expect(page.locator('.parking-record')).toHaveCount(4);
  const widths = testInfo.project.name.includes('mobile') ? [320, 360, 390, 480] : [768, 900, 1024, 1100, 1280, 1440];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 1000 });
    await page.getByRole('tab', { name: 'Records', exact: true }).click();
    await contained(page, width);
    const actions = page.getByLabel(/^Actions for record on /).first();
    await expect(actions).toHaveText('⋯');
    await expect(actions).toHaveCSS('width', '40px');
    await expect(actions).toHaveCSS('height', '40px');
    await expect(actions).toHaveCSS('border-radius', '50%');
    await actions.click();
    const deleteRecord = page.getByRole('button', { name: 'Delete record', exact: true });
    const destructiveColor = await deleteRecord.evaluate(el => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--coral-deep)';
      el.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    await expect(deleteRecord).toHaveCSS('color', destructiveColor);
    await contained(page, width);
    const menu = await page.locator('.parking-record-popover').first().boundingBox();
    expect(menu).not.toBeNull();
    expect(menu!.x).toBeGreaterThanOrEqual(0);
    expect(menu!.x + menu!.width).toBeLessThanOrEqual(width);
    if (theme === 'dark' && [390, 1440].includes(width)) {
      await page.screenshot({ path: `outputs/parking-actions-${width}.png`, fullPage: true });
    }
    await deleteRecord.press('Escape');
    await expect(actions).toBeFocused();
    await page.getByRole('button', { name: 'Add manually' }).click();
    await contained(page, width);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('tab', { name: 'Analysis', exact: true }).click();
    await page.getByText('Tickets per estimated office day', { exact: true }).click();
    await page.getByText('Historical averages & date assumptions', { exact: true }).click();
    await page.getByLabel('Period', { exact: true }).selectOption('all');
    await page.getByLabel('Measure', { exact: true }).selectOption('totalAmount');
    await contained(page, width);
    // All-history mode grows with the page and never creates a nested scroller.
    const scroll = await page.locator('.parking-month-chart').evaluate(el => ({ height: el.scrollHeight - el.clientHeight, overflow: getComputedStyle(el).overflowY }));
    expect(scroll.height).toBeLessThanOrEqual(1);
    expect(scroll.overflow).not.toBe('scroll');
    await page.getByText('Tickets per estimated office day', { exact: true }).click();
    await page.getByText('Historical averages & date assumptions', { exact: true }).click();
  }
  if (theme === 'dark') {
    const width = testInfo.project.name.includes('mobile') ? 390 : 1440;
    await page.setViewportSize({ width, height: 1000 });
    await page.getByLabel('Period', { exact: true }).selectOption('6');
    await page.getByLabel('Measure', { exact: true }).selectOption('count');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `outputs/parking-analysis-${width}.png`, fullPage: true });
    await page.getByRole('tab', { name: 'Records', exact: true }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `outputs/parking-records-${width}.png`, fullPage: true });
  }
});

test('capture duplicate guard, Undo, note search, time classification and action keyboard states', async ({ page }) => {
  await mockStorage(page); await page.goto('/parking-saman');
  await expect(page.locator('.parking-record')).toHaveCount(4);
  await page.getByRole('button', { name: /Add now/ }).dblclick();
  await expect(page.locator('.parking-record')).toHaveCount(5);
  await expect(page.locator('.parking-feedback [role=status]')).toContainText('RM10.00 recorded');
  await page.getByRole('button', { name: 'Undo capture' }).click();
  await expect(page.locator('.parking-record')).toHaveCount(4);
  await page.getByLabel('Search locations or notes').fill('bangsar');
  await expect(page.locator('.parking-record')).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  const actions = page.locator('.parking-record-actions summary').first();
  await actions.press('Enter');
  await expect(page.getByRole('button', { name: 'Edit record', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit record', exact: true }).press('Escape');
  await expect(actions).toBeFocused();
  await actions.press('Enter');
  await page.getByRole('button', { name: 'Edit record', exact: true }).click();
  await expect(page.getByLabel('Incident time accuracy')).toHaveValue('known');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(actions).toBeFocused();
  await page.getByRole('tab', { name: 'Records', exact: true }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Analysis', exact: true })).toBeFocused();
  await expect(page.getByTitle(/Evening: 1 of 4/)).toBeVisible();
  await page.getByTitle(/Unknown time: 2 of 4/).click();
  await expect(page.locator('.parking-record')).toHaveCount(2);
  await expect(page.locator('.parking-record')).toContainText([/unverified/, /Unknown incident time/]);
});

test('CRUD persists provenance and original timestamps in isolated SQLite across reloads', async ({ page, request }) => {
  const status = await (await request.get('/api/storage/status')).json();
  // Refuse to write unless the server is using this test's dedicated database.
  expect(status.databasePath.replaceAll('\\', '/')).toMatch(/\/work\/parking-preview\.db$/);
  await request.post('/api/storage/import', { data: { entries: { [key]: JSON.stringify(fixture) } } });
  await page.route('**/api/f1/**', route => route.fulfill({ status: 503, json: { error: 'Unused' } }));
  await page.goto('/parking-saman');
  await expect(page.locator('.parking-record')).toHaveCount(4);
  await page.getByRole('button', { name: 'Add manually' }).click();
  await page.getByLabel('Incident date and time').fill('2026-09-02T20:29');
  await page.getByRole('textbox', { name: 'Location or note optional', exact: true }).fill('SQLite regression ticket');
  await page.getByLabel('Amount (RM)').fill('25');
  await page.getByRole('button', { name: 'Save record', exact: true }).click();
  await expect(page.locator('.parking-feedback [role=status]')).toHaveText('Manual record added.');
  await page.reload();
  await expect(page.locator('.parking-record')).toHaveCount(5);
  const ticket = page.locator('.parking-record').filter({ hasText: 'SQLite regression ticket' });
  await ticket.locator('summary').click();
  await ticket.getByRole('button', { name: 'Edit record' }).click();
  await page.getByLabel('Amount (RM)').fill('35');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('.parking-feedback [role=status]')).toHaveText('Record updated.');
  await page.reload(); await expect(ticket).toContainText(/35\.00/);
  const stored = JSON.parse((await (await request.get(`/api/storage/${key}`)).json()).value) as ParkingSamanState;
  expect(stored.records.find(record => record.id === 'legacy')).toEqual(fixture.records[1]);
  expect(stored.records.find(record => record.note === 'SQLite regression ticket')).toMatchObject({ amount: 35, incidentTimeStatus: 'known' });
  await ticket.locator('summary').click();
  page.once('dialog', dialog => dialog.dismiss());
  await ticket.getByRole('button', { name: 'Delete record' }).click();
  await expect(ticket).toBeVisible();
  await ticket.locator('summary').click();
  page.once('dialog', dialog => dialog.accept());
  await ticket.getByRole('button', { name: 'Delete record' }).click();
  await expect(page.locator('.parking-feedback [role=status]')).toHaveText('Record deleted.');
  await page.reload(); await expect(page.locator('.parking-record')).toHaveCount(4);
});


