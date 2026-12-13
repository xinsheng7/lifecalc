import { expect, test } from '@playwright/test';
import type { NbaGame, NbaSnapshot } from '../../src/types/nba';

test('scheduled, live, final and next-game cards share a responsive layout', async ({ page }) => {
  const now = Date.parse('2026-10-22T02:00:00Z');
  const home = { id: '13', name: 'Los Angeles Lakers', abbreviation: 'LAL' };
  const away = { id: '9', name: 'Golden State Warriors', abbreviation: 'GSW' };
  const scheduled: NbaGame = { id: '101', date: '2026-10-22T04:00:00Z', timeConfirmed: true, state: 'pre', status: 'Scheduled', statusCode: 'STATUS_SCHEDULED', seasonType: 'regular', home, away };
  const live: NbaGame = { ...scheduled, id: '102', date: '2026-10-22T01:00:00Z', state: 'in', status: '8:12 - 3rd', statusCode: 'STATUS_IN_PROGRESS', home: { ...home, score: 82 }, away: { ...away, score: 76 } };
  const final: NbaGame = { ...scheduled, id: '103', date: '2026-10-22T00:00:00Z', state: 'post', status: 'Final', statusCode: 'STATUS_FINAL', home: { ...home, score: 121, winner: true }, away: { ...away, score: 115, winner: false } };
  const next: NbaGame = { ...scheduled, id: '104', date: '2026-10-24T03:00:00Z', home: { id: '20', name: 'Philadelphia 76ers', abbreviation: 'PHI' } };
  const snapshot: NbaSnapshot = { version: 1, source: 'ESPN', fetchedAt: new Date(now).toISOString(), refreshAt: new Date(now + 60_000).toISOString(), windowStart: '2026-10-14T16:00Z', windowEnd: '2026-11-21T16:00Z', cached: false, coverage: '30', currentPhase: 'regular', games: [scheduled, live, final, next] };
  await page.clock.install({ time: now });
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot }));
  await page.goto('/nba');
  const cards = page.locator('.nba-today .nba-game-grid > *');
  await expect(cards).toHaveCount(3);
  await expect(cards.locator('.nba-result-versus')).toHaveText('VS');
  await expect(cards.locator('.nba-game-meta')).toContainText(['Live', 'Final', 'Scheduled']);
  await expect(cards.locator('.nba-result-score').first()).toHaveText('76–82');
  await expect(cards.locator('.nba-result-score').nth(1)).toHaveText('115–121');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await cards.evaluateAll(elements => elements.map(element => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, overflow: element.scrollWidth > element.clientWidth + 1 };
    }));
    expect(layout.every(card => !card.overflow)).toBeTruthy();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    if (width === 1440) { expect(layout[0].y).toBeCloseTo(layout[2].y, 0); expect(layout[0].width).toBeCloseTo(layout[2].width, 0); expect(layout[0].height).toBeCloseTo(layout[2].height, 0); }
  }
  await page.getByRole('button', { name: 'Filter Philadelphia 76ers' }).click();
  const nextCard = page.locator('.nba-next-preview .nba-game-grid > *');
  await expect(nextCard).toHaveCount(1);
  await expect(nextCard.locator('.nba-result-versus')).toHaveText('VS');
  await expect(nextCard.locator('.nba-game-footer')).toContainText('MYT');
  const size = await nextCard.evaluate(element => ({ card: element.getBoundingClientRect().width, grid: element.parentElement!.getBoundingClientRect().width }));
  expect(size.card).toBeLessThan(size.grid / 2);
});

test('single-game cards and the teams section stay aligned across selected teams', async ({ page }) => {
  const now = Date.parse('2026-10-22T02:00:00Z');
  const lakers: NbaGame = { id: '201', date: '2026-10-22T00:00:00Z', timeConfirmed: true, state: 'post', status: 'Final', statusCode: 'STATUS_FINAL', seasonType: 'regular', away: { id: '13', name: 'Los Angeles Lakers', abbreviation: 'LAL', score: 102, winner: false }, home: { id: '21', name: 'Phoenix Suns', abbreviation: 'PHX', score: 111, winner: true } };
  const sixers: NbaGame = { ...lakers, id: '202', home: { id: '20', name: 'Philadelphia 76ers', abbreviation: 'PHI', score: 112, winner: true }, away: { id: '14', name: 'Miami Heat', abbreviation: 'MIA', score: 99, winner: false } };
  const thunder: NbaGame = { ...lakers, id: '203', date: '2026-10-24T03:00:00Z', state: 'pre', status: 'Scheduled', statusCode: 'STATUS_SCHEDULED', home: { id: '25', name: 'Oklahoma City Thunder', abbreviation: 'OKC' }, away: { id: '9', name: 'Golden State Warriors', abbreviation: 'GSW' } };
  const snapshot: NbaSnapshot = { version: 1, source: 'ESPN', fetchedAt: new Date(now).toISOString(), refreshAt: new Date(now + 60_000).toISOString(), windowStart: '2026-10-14T16:00Z', windowEnd: '2026-11-21T16:00Z', cached: false, coverage: '30', currentPhase: 'regular', games: [lakers, sixers, thunder] };
  await page.clock.install({ time: now });
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot }));
  await page.goto('/nba');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const measurements = [];
    for (const [team, badge, awayId, homeId] of [['Los Angeles Lakers', 'LOSS', '13', '21'], ['Philadelphia 76ers', 'WIN', '14', '20'], ['Oklahoma City Thunder', '', '9', '25']] as const) {
      await page.getByRole('button', { name: `Filter ${team}` }).click();
      const card = page.locator('.nba-today .nba-today-result');
      await expect(card).toHaveCount(1);
      await expect(card.locator('.nba-result-team-left')).toHaveAttribute('data-team-id', awayId);
      await expect(card.locator('.nba-result-team-right')).toHaveAttribute('data-team-id', homeId);
      if (badge) await expect(card.locator('.nba-game-meta .nba-result-label')).toHaveText(badge);
      else { await expect(card.locator('.nba-result-versus')).toHaveText('VS'); await expect(card.locator('.nba-result-label')).toHaveCount(0); }
      const metrics = await card.evaluate(element => {
        const box = element.getBoundingClientRect();
        const measure = (selector: string) => { const rect = element.querySelector(selector)!.getBoundingClientRect(); return { x: rect.x - box.x, y: rect.y - box.y, width: rect.width, height: rect.height }; };
        const score = measure('.nba-result-score');
        const board = measure('.nba-today-board');
        const badge = element.querySelector('.nba-game-meta .nba-result-label')?.getBoundingClientRect();
        return { top: box.top + window.scrollY, height: box.height, teamsTop: document.querySelector('#nba-teams-title')!.getBoundingClientRect().top + window.scrollY, header: measure('.nba-game-meta'), board, leftLogo: measure('.nba-result-team-left .football-logo'), rightLogo: measure('.nba-result-team-right .football-logo'), leftName: measure('.nba-result-team-left .nba-today-team-name'), rightName: measure('.nba-result-team-right .nba-today-team-name'), leftLocation: measure('.nba-result-team-left small'), rightLocation: measure('.nba-result-team-right small'), badgeX: badge ? badge.x - box.x : undefined, footer: measure('.nba-game-footer'), scoreCenter: score.x + score.width / 2 - box.width / 2, scoreCenterY: score.y + score.height / 2 - (board.y + board.height / 2) };
      });
      expect(metrics.height).toBe(212);
      expect(metrics.header.height).toBe(28);
      expect(metrics.board.height).toBe(112);
      expect(metrics.footer.height).toBe(40);
      expect(Math.abs(metrics.scoreCenter)).toBeLessThan(1);
      expect(Math.abs(metrics.scoreCenterY)).toBeLessThan(1);
      expect(metrics.leftLogo.width).toBe(32);
      expect(metrics.rightLogo.width).toBe(32);
      measurements.push(metrics);
    }
    for (const current of measurements.slice(1)) {
      const first = measurements[0];
      for (const key of ['top', 'teamsTop'] as const) expect(Math.abs(current[key] - first[key])).toBeLessThanOrEqual(1);
      for (const key of ['leftLogo', 'rightLogo', 'leftName', 'rightName', 'leftLocation', 'rightLocation', 'footer'] as const) {
        for (const axis of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(current[key][axis] - first[key][axis])).toBeLessThanOrEqual(1);
      }
    }
    expect(Math.abs(measurements[0].badgeX! - measurements[1].badgeX!)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  }
});
