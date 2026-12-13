import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import seed from '../../src/data/badmintonCalendar.json' with { type: 'json' };
import { expectVerticallyCentered } from './layout-assertions';

const now = Date.parse('2026-11-15T02:00:00Z');
const snapshot = { ...seed, fetchedAt: new Date(now).toISOString(), cached: false };

async function isolateStorage(page: Page) {
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  await page.route('**/api/storage/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path.endsWith('/status') ? { initialized: true, keyCount: 0 } : { found: false, value: null } });
  });
  await page.route('**/api/f1/**', route => route.fulfill({ status: 503, json: { error: 'Isolated test' } }));
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(now);
  await isolateStorage(page);
});

test('navigation, tournament periods, level filters, refresh and official links work', async ({ page, isMobile }) => {
  const calls: string[] = [];
  await page.route('**/api/badminton**', route => { calls.push(route.request().url()); return route.fulfill({ json: snapshot }); });
  await page.goto('/badminton');
  await expect(page.getByRole('heading', { name: 'Badminton', exact: true })).toBeVisible();
  await expect(page.locator('.badminton-freshness')).toContainText('Calendar checked');
  await expect(page.locator('.badminton-tournament')).toHaveCount(1);
  await expect(page.locator('.badminton-tournament')).toContainText('Kumamoto Masters Japan 2026');
  await expect(page.locator('.badminton-status')).toHaveText('Ongoing · by calendar');
  const details = page.getByRole('button', { name: 'Tournament details for Kumamoto Masters Japan 2026', exact: true });
  const source = page.locator('.badminton-tournament .badminton-source-link');
  await expect(source).toBeHidden();
  await details.click();
  await expect(details).toHaveAttribute('aria-expanded', 'true');
  await expect(source).toBeVisible();
  await expect(page.locator('.badminton-tournament-details')).toContainText('Mixed doubles');
  await details.press('Enter');
  await expect(details).toHaveAttribute('aria-expanded', 'false');
  await expect(source).toBeHidden();
  await expect(page.locator('.badminton-event-link').first()).toHaveAttribute('href', 'https://bwfworldtour.bwfbadminton.com/tournament/5216/kumamoto-masters-japan-2026/overview/');
  await page.getByRole('button', { name: /^Upcoming/ }).click();
  await expect(page.locator('.badminton-tournament')).toHaveCount(3);
  await expect(page.locator('.badminton-tournaments')).toContainText('World Tour Finals');
  await expect(page.locator('.badminton-tournaments')).not.toContainText('Super 100 ');
  await page.getByRole('combobox', { name: 'Tournament level' }).selectOption('Super 1000');
  await expect(page.getByRole('heading', { name: 'No upcoming tournaments listed' })).toBeVisible();
  await page.getByRole('button', { name: 'Show all main events' }).click();
  await expect(page.locator('.badminton-tournament')).toHaveCount(3);
  await page.getByRole('button', { name: /^Recent/ }).click();
  await expect(page.locator('.badminton-tournament')).toHaveCount(5);
  await page.getByRole('button', { name: 'Refresh badminton calendar' }).click();
  await expect.poll(() => calls.some(url => url.endsWith('?refresh=1'))).toBe(true);
  await expect(page.getByRole('button', { name: 'Refresh badminton calendar' })).toBeEnabled();
  await page.getByText('Coverage & data sources', { exact: true }).click();
  await expect(page.locator('.badminton-about')).toContainText('does not confirm a match is live');
  await page.reload();
  await expect(page.getByRole('button', { name: /^Ongoing/ })).toHaveAttribute('aria-pressed', 'true');
  if (isMobile) {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await expect(page.locator('.mobile-more-grid a[href="/badminton"]')).toHaveAttribute('aria-current', 'page');
    await page.locator('.mobile-more-grid a[href="/badminton"]').click();
  } else {
    await expect(page.locator('.app-sidebar a[href="/badminton"]')).toHaveAttribute('aria-current', 'page');
    await page.locator('.app-sidebar a[href="/work"]').click();
    await page.goBack();
  }
  await expect(page.getByRole('heading', { name: 'Badminton', exact: true })).toBeVisible();
});

test('offline data is dated, and an expired calendar never claims nothing is underway', async ({ page }) => {
  await page.route('**/api/badminton**', route => route.abort());
  await page.goto('/badminton');
  await expect(page.locator('.badminton-notice')).toContainText('refresh unavailable');
  await expect(page.locator('.badminton-freshness')).toContainText('Saved calendar');
  await expect(page.locator('.badminton-status')).toHaveText('Scheduled now · saved');
  await expect(page.getByRole('button', { name: 'Refresh badminton calendar' })).toBeDisabled();
  await page.clock.setFixedTime(Date.parse('2027-02-01T02:00:00Z'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Current calendar unavailable' })).toBeVisible();
  await expect(page.locator('.badminton-tournament')).toHaveCount(0);
  await expect(page.locator('.badminton-empty')).not.toContainText('No main tournament');
});

test('an in-window quiet day offers the next tournament without inventing scores', async ({ page }) => {
  await page.clock.setFixedTime(Date.parse('2026-11-16T02:00:00Z'));
  await page.route('**/api/badminton**', route => route.fulfill({ json: snapshot }));
  await page.goto('/badminton');
  await expect(page.getByRole('heading', { name: 'No main tournament scheduled now' })).toBeVisible();
  await expect(page.locator('.badminton-next')).toContainText('Hong Kong');
  await page.getByRole('button', { name: 'View upcoming tournaments', exact: true }).click();
  await expect(page.locator('.badminton-tournament')).toHaveCount(3);
});

test('rendered alignment, gutters and long content hold at all required widths in both themes', async ({ page }, testInfo) => {
  await page.route('**/api/badminton**', route => route.fulfill({ json: snapshot }));
  await page.goto('/badminton');
  await expect(page.getByRole('button', { name: 'Refresh badminton calendar' })).toBeEnabled();
  for (const theme of ['dark', 'light']) {
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      const card = page.locator('.badminton-tournament').first();
      if (width === 1440) expect((await card.boundingBox())!.height, 'tournament summary stays compact above the matches').toBeLessThanOrEqual(170);
      const officialLink = card.locator('.badminton-card-footer .badminton-event-link');
      await expectVerticallyCentered(officialLink, officialLink.locator(':scope > :not(.sr-only)'), 'official link text and icon');
      await expectVerticallyCentered(card.locator('.badminton-status'), card.locator('.badminton-status > span'), 'status');
      await expectVerticallyCentered(card.locator('.badminton-card-top'), card.locator('.badminton-card-top > *'), 'trophy, title and calendar status');
      await expectVerticallyCentered(card.locator('.badminton-trophy-tile'), card.locator('.badminton-trophy-tile > svg'), 'trophy tile');
      await expectVerticallyCentered(card.locator('.badminton-details-toggle'), card.locator('.badminton-details-toggle > svg'), 'details chevron');
      await expectVerticallyCentered(card.locator('.badminton-level'), card.locator('.badminton-level > *'), 'level');
      for (const row of await card.locator('.badminton-metadata p').all()) await expectVerticallyCentered(row, row.locator(':scope > *'), 'date and location');
      const refresh = page.getByRole('button', { name: 'Refresh badminton calendar' });
      await expectVerticallyCentered(refresh, refresh.locator(':scope > *'), 'refresh');
      const header = page.locator('.badminton-page .page-header');
      if (await header.evaluate(element => getComputedStyle(element).flexDirection === 'row')) await expectVerticallyCentered(header, header.locator(':scope > *'), 'page header');
      const titleInset = await header.evaluate(element => element.querySelector('h1')!.getBoundingClientRect().left - element.querySelector('p')!.getBoundingClientRect().left);
      expect(Math.abs(titleInset), 'title and description share the visible left edge').toBeLessThanOrEqual(1);
      for (const button of await page.locator('.badminton-views button').all()) await expectVerticallyCentered(button, button.locator(':scope > *'), 'period button');
      const gutters = await card.evaluate(element => {
        const outer = element.getBoundingClientRect(), inner = element.querySelector('.badminton-card-top')!.getBoundingClientRect();
        return { left: inner.left - outer.left, right: outer.right - inner.right };
      });
      expect(gutters.left).toBeGreaterThanOrEqual(12);
      expect(Math.abs(gutters.left - gutters.right)).toBeLessThanOrEqual(1);
      if (width === 390 || width === 1440) await page.screenshot({ path: `tmp/badminton-${testInfo.project.name}-${width}-${theme}.png`, fullPage: true });
      // The recent list contains the longest actual sponsor/event title.
      await page.getByRole('button', { name: /^Recent/ }).click();
      const longName = page.getByRole('heading', { name: 'Clash Of Clans Arctic Open 2026 Powered By YONEX' });
      await expect(longName).toBeVisible();
      expect(await longName.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await page.getByRole('button', { name: /^Ongoing/ }).click();
    }
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.addStyleTag({ content: 'html { zoom: 2; }' });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});
