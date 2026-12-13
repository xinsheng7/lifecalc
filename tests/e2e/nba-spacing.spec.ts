import { expect, test } from '@playwright/test';
import { installNbaSpacingFixture } from './nba-spacing-fixture';
import { expectVerticallyCentered } from './layout-assertions';

test.beforeEach(async ({ page }) => { await installNbaSpacingFixture(page); });

test('team logos retain their own columns and a consistent gap before the two-line team copy', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/nba');
  await expect(page.locator('.nba-team-filter')).toHaveCount(6);
  for (const theme of ['dark', 'light']) {
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    for (const width of [360, 390, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.mouse.move(0, 0);
      for (const tile of await page.locator('.nba-team-filter').all()) {
        await expectVerticallyCentered(tile, tile.locator(':scope > .football-logo, :scope > .nba-team-copy'), 'team logo and copy');
        const space = await tile.evaluate(element => {
          const logo = element.querySelector('.football-logo')!.getBoundingClientRect(), copy = element.querySelector('.nba-team-copy')!.getBoundingClientRect();
          return { logo: logo.width, slot: parseFloat(getComputedStyle(element).gridTemplateColumns), gap: copy.left - logo.right };
        });
        expect(space.slot).toBeGreaterThanOrEqual(space.logo);
        expect(space.gap).toBe(12);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      if (width === 390 || width === 1280) await page.locator('.nba-team-scroll-shell').screenshot({ path: info.outputPath(`team-spacing-${width}-${theme}.png`) });
    }
  }
  const team = page.getByRole('button', { name: 'Filter Los Angeles Lakers' });
  await team.focus();
  await expectVerticallyCentered(team, team.locator(':scope > .football-logo, :scope > .nba-team-copy'), 'focused team logo and copy');
  await team.click();
  await expect(team).toHaveAttribute('aria-pressed', 'true');
});

test('GP ratios fit and share the same right alignment and column rhythm as the other statistics', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  await page.locator('.nba-players').getByRole('button', { name: 'List', exact: true }).click();
  const table = page.getByRole('table', { name: 'NBA player regular season statistics' });
  await expect(table.locator('tbody tr')).toHaveCount(10);
  await expect(table.locator('tbody tr').nth(1).locator('[data-stat=games]')).toHaveText('82 / 82');
  for (const theme of ['dark', 'light']) {
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    for (const width of [360, 390, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 1200 });
      const measured = await table.evaluate(element => {
        const bounds = (cell: Element) => { const range = document.createRange(); range.selectNodeContents(cell.firstChild!); return range.getBoundingClientRect(); };
        return [...element.querySelectorAll('tbody tr')].flatMap(row => [...row.querySelectorAll<HTMLTableCellElement>('td[data-stat]:not([data-stat=recent])')].filter(cell => getComputedStyle(cell).display !== 'none').map(cell => {
          const style = getComputedStyle(cell), outer = cell.getBoundingClientRect(), text = bounds(cell), value = cell.querySelector('.nba-player-stat-value')!.getBoundingClientRect();
          const header = element.querySelector(`thead th[data-stat="${cell.dataset.stat}"] .nba-player-sort-label`)!.getBoundingClientRect();
          return { stat: cell.dataset.stat, left: text.left - outer.left - parseFloat(style.paddingLeft), right: outer.right - parseFloat(style.paddingRight) - text.right, alignment: header.right - text.right, center: value.y + value.height / 2 - (row.getBoundingClientRect().y + row.getBoundingClientRect().height / 2) };
        }));
      });
      expect(measured.length).toBeGreaterThan(0);
      for (const metric of measured) {
        expect(metric.left, `${width}px ${metric.stat} fits its content area`).toBeGreaterThanOrEqual(-1);
        expect(Math.abs(metric.right), `${width}px ${metric.stat} has a consistent right inset`).toBeLessThanOrEqual(1);
        expect(Math.abs(metric.alignment), `${width}px ${metric.stat} header/value alignment`).toBeLessThanOrEqual(1);
        expect(Math.abs(metric.center), `${width}px ${metric.stat} visible vertical alignment`).toBeLessThanOrEqual(1);
      }
      const rhythm = await table.evaluate(element => {
        const cells = [...element.querySelectorAll<HTMLTableCellElement>('tbody tr:first-child td[data-stat]:not([data-stat=recent])')].filter(cell => getComputedStyle(cell).display !== 'none');
        const range = (cell: Element) => { const r = document.createRange(); r.selectNodeContents(cell.firstChild!); return r.getBoundingClientRect(); };
        return cells.slice(1).map((cell, i) => range(cell).right - range(cells[i]).right);
      });
      if (rhythm.length > 1) expect(Math.max(...rhythm) - Math.min(...rhythm), 'even spacing between statistic anchors').toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      if (width === 390 || width === 1280) await page.locator('.nba-player-list-shell').screenshot({ path: info.outputPath(`stat-spacing-${width}-${theme}.png`) });
    }
  }
  await page.setViewportSize({ width: 1280, height: 1200 });
  const points = table.getByRole('button', { name: 'Sort by Points per game' });
  await points.hover(); await expect(points.locator('.nba-player-sort-arrow')).toHaveCSS('opacity', '1');
  await points.focus(); await expect(points.locator('.nba-player-sort-arrow')).toHaveCSS('opacity', '1');
  await points.click(); await expect(table.locator('tbody tr').first()).toContainText('Tyrese Maxey');
  await page.getByRole('button', { name: 'Restore saved order' }).click();
  await expect(table.locator('tbody tr').first()).toContainText('LeBron James');
});
