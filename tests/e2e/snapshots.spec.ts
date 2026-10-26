import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LIFECALC_BACKUP_VERSION } from '../../src/utils/backup';

test.beforeEach(async ({ page, request }) => {
  const status = await (await request.get('/api/storage/status')).json();
  // This suite requires its dedicated config and must never reset the user's DB.
  expect(status.databasePath).toBe(resolve('work/snapshots-e2e.db'));
  if (!status.initialized) {
    expect((await request.post('/api/storage/import', { data: { entries: {} } })).ok()).toBe(true);
  }
  const changes: Record<string, { value: null; expected: string }> = {};
  for (const suffix of ['finance', 'commute', 'travel', 'goals', 'workLog', 'parkingSaman', 'commuteScenarios', 'travelScenarios']) {
    const key = `lifecalc.${suffix}`;
    const entry = await (await request.get(`/api/storage/${key}`)).json();
    if (entry.found) changes[key] = { value: null, expected: entry.value };
  }
  if (Object.keys(changes).length > 0) expect((await request.post('/api/storage/batch', { data: { changes } })).ok()).toBe(true);
  await page.addInitScript(() => window.localStorage.clear());
});

async function baseline(page: Page) {
  await page.goto('/finance/snapshots');
  await expect(page.getByRole('heading', { name: 'Monthly financial snapshots' })).toBeVisible();
  await page.getByLabel('Snapshot month', { exact: true }).fill('2026-07');
  for (const [label, value] of [['Cash', '10000'], ['Fixed deposits', '5000'], ['Stocks / shares', '2000'], ['EPF', '3000'], ['Outstanding liabilities', '4000']]) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByLabel('Snapshot notes').fill('My baseline');
  await page.getByRole('button', { name: 'Save snapshot', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Jul 2026 snapshot saved.' })).toBeVisible();
}

async function secondMonth(page: Page) {
  await page.getByRole('button', { name: 'New snapshot', exact: true }).click();
  await page.getByLabel('Snapshot month', { exact: true }).fill('2026-08');
  for (const [label, value] of [['Cash', '11100'], ['Fixed deposits', '5000'], ['Stocks / shares', '2200'], ['EPF', '3300'], ['Outstanding liabilities', '3500']]) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByLabel('Net added since previous snapshot').fill('1200');
  await page.getByRole('button', { name: 'Save snapshot', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Aug 2026 snapshot saved.' })).toBeVisible();
}

test('snapshots persist in SQLite, freeze live balances, and support mobile/dark layouts', async ({ page, request }, info) => {
  await baseline(page);
  await secondMonth(page);
  const summary = page.locator('.snapshot-summary');
  await expect(summary).toContainText('18,100.00');
  await expect(summary).toContainText('+RM2,100.00');
  await expect(summary).toContainText('+RM400.00');
  const stored = await (await request.get('/api/storage/lifecalc.finance')).json();
  expect(JSON.parse(stored.value).snapshots).toHaveLength(2);

  await page.reload();
  await expect(page.getByRole('rowheader', { name: /Jul 2026/ })).toBeVisible();
  await expect(summary).toContainText('18,100.00');
  await page.getByRole('tab', { name: 'Cash & Yield' }).click();
  await page.locator('.compact-balance-input').first().fill('99999');
  await expect.poll(async () => JSON.parse((await (await request.get('/api/storage/lifecalc.finance')).json()).value).holdings[0].balance).toBe(99999);
  await page.getByRole('tab', { name: 'Monthly Snapshots' }).click();
  await expect(summary).toContainText('18,100.00');
  await page.getByRole('button', { name: 'Use current holdings' }).click();
  await expect(page.getByLabel('Cash', { exact: true })).toHaveValue('114999');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: `work/snapshots-${info.project.name}.png`, fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'Switch to dark mode' }).filter({ visible: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: `work/snapshots-${info.project.name}-dark.png`, fullPage: true, animations: 'disabled' });
});

test('duplicate prevention, edits, deletion and undo keep contribution periods correct', async ({ page }) => {
  await baseline(page);
  await secondMonth(page);
  await page.getByRole('button', { name: 'New snapshot', exact: true }).click();
  await page.getByLabel('Snapshot month', { exact: true }).fill('2026-08');
  await page.getByRole('button', { name: 'Save snapshot', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('already has a snapshot');
  await page.getByRole('button', { name: 'Edit Aug 2026 snapshot' }).click();
  await expect(page.getByLabel('Snapshot month', { exact: true })).toBeDisabled();
  await page.getByLabel('Net added since previous snapshot').fill('0');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('.snapshot-summary')).toContainText('+RM1,600.00');
  await page.getByRole('button', { name: 'Delete Jul 2026 snapshot' }).click();
  await expect(page.getByRole('rowheader', { name: /Jul 2026/ })).toHaveCount(0);
  await expect(page.locator('.snapshot-summary')).toContainText('First snapshot is your baseline');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('rowheader', { name: /Jul 2026/ })).toBeVisible();
  await expect(page.locator('.snapshot-summary')).toContainText('+RM1,600.00');

  await page.getByRole('button', { name: 'Edit Aug 2026 snapshot' }).click();
  await page.getByLabel('Net added since previous snapshot').fill('');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('.snapshot-summary')).toContainText('Unknown; edit to confirm this period');
});

test('backup round-trip includes history and older backups preserve it', async ({ page }) => {
  await baseline(page);
  await secondMonth(page);
  await page.goto('/');
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export data', exact: true }).click();
  const download = await downloadEvent;
  const path = await download.path();
  const backup = JSON.parse(await readFile(path!, 'utf8'));
  expect(backup.schemaVersion).toBe(LIFECALC_BACKUP_VERSION);
  expect(backup['lifecalc.finance'].snapshots).toHaveLength(2);
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/finance/snapshots');
  await page.getByRole('button', { name: 'Delete Jul 2026 snapshot' }).click();
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({ name: 'snapshot-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByText('Imported snapshot-backup.json.', { exact: true })).toBeVisible();
  await page.goto('/finance/snapshots');
  await expect(page.getByRole('rowheader', { name: /Jul 2026/ })).toBeVisible();
  await expect(page.locator('.snapshot-summary')).toContainText('+RM400.00');

  const legacy = structuredClone(backup);
  legacy.schemaVersion = 8;
  delete legacy['lifecalc.finance'].snapshots;
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({ name: 'older-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)) });
  await expect(page.getByText('Imported older-backup.json.', { exact: true })).toBeVisible();
  await page.goto('/finance/snapshots');
  await expect(page.getByRole('rowheader', { name: /Jul 2026/ })).toBeVisible();
  await expect(page.locator('.snapshot-summary')).toContainText('+RM400.00');
});
