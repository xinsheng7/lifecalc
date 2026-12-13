import { expect, test, type Locator, type Page } from '@playwright/test';
import seed from '../../src/data/badmintonCalendar.json' with { type: 'json' };
import type { BadmintonMatch, BadmintonResultsSnapshot } from '../../src/types/badmintonResults';
import { expectVerticallyCentered } from './layout-assertions';

const now = Date.parse('2026-11-15T02:00:00Z');
const match: BadmintonMatch = { id: 'sf-men', date: '2026-11-14', court: 'Court 1', discipline: 'MS', round: 'SF', status: 'completed', winner: 1, games: [[12, 21], [21, 15], [11, 21]], sides: [{ names: ['Alwi Farhan'], country: 'INA' }, { names: ['Lakshya Sen'], country: 'IND' }] };
const doubles: BadmintonMatch = { ...match, id: 'sf-mixed', discipline: 'XD', games: [[21, 19], [21, 17]], winner: 0, sides: [{ names: ['Dechapol Puavaranukroh', 'Supissara Paewsampran'], country: 'THA' }, { names: ['Sapsiree Taerattanachai', 'Pakkapon Teeratsakul'], country: 'THA' }] };
const retired: BadmintonMatch = { ...match, id: 'sf-retired', discipline: 'WS', status: 'retired', games: [[18, 21], [21, 8], [11, 4]], winner: 0, sides: [{ names: ['Akane Yamaguchi'], country: 'JPN' }, { names: ['Chen Yufei'], country: 'CHN' }] };
const earlier: BadmintonMatch = { ...match, id: 'qf-men', date: '2026-11-13', round: 'QF' };
const scheduled: BadmintonMatch = { ...match, id: 'future-final', date: '2026-11-15', round: 'Final', status: 'scheduled', winner: undefined, games: [], order: 1, scheduledTime: { local: '11:00', utcOffsetMinutes: 540, kind: 'starts' } };
const estimated: BadmintonMatch = { ...doubles, ...scheduled, id: 'future-mixed', discipline: 'XD', sides: doubles.sides, order: 2, scheduledTime: { local: '11:50', utcOffsetMinutes: 540, kind: 'followed-by' } };
const report: BadmintonResultsSnapshot = { version: 1, tournamentId: '5216', source: 'Badminton World Tour', sourceUrl: 'https://badmintonworldtour.com/kumamoto-japan-masters-2026-daily-schedule-order-of-play-and-results/', sourceUpdatedAt: '2026-11-14T16:26:10Z', fetchedAt: new Date(now).toISOString(), cached: false, matches: [match, doubles, earlier, scheduled] };
async function expectScheduleCentered(container: Locator) {
  await expect(container).toHaveCount(1);
  await expect(container).toBeVisible();
  // Focus and viewport changes can scroll smoothly. Read all bounds in a single frame.
  const measurements = await container.evaluate(element => {
    const outer = element.getBoundingClientRect();
    return [...element.children].map(child => {
      const inner = child.getBoundingClientRect();
      return { width: inner.width, height: inner.height, delta: Math.abs(inner.y + inner.height / 2 - outer.y - outer.height / 2) };
    });
  });
  expect(measurements.length).toBeGreaterThan(0);
  for (const measurement of measurements) {
    expect(measurement.width).toBeGreaterThan(0); expect(measurement.height).toBeGreaterThan(0);
    expect(measurement.delta).toBeLessThanOrEqual(1);
  }
}
async function expectMatchContrast(page: Page) {
  const ratios = await page.locator('.badminton-results').locator('.badminton-player-name, .badminton-game-score, .badminton-games-total, .badminton-player-country, .badminton-winner-label, .badminton-retirement-label, .badminton-match-heading > span, .badminton-match-court, .badminton-results-feedback, .badminton-results-count, .badminton-score-guide > span, .badminton-score-guide-main > span, .badminton-score-example, .badminton-retirement-win').evaluateAll(elements => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const rgba = (color: string) => {
      context.clearRect(0, 0, 1, 1); context.fillStyle = color; context.fillRect(0, 0, 1, 1);
      const value = [...context.getImageData(0, 0, 1, 1).data];
      return [value[0], value[1], value[2], value[3] / 255];
    };
    const blend = (front: number[], back: number[]) => [...front.slice(0, 3).map((value, i) => value * front[3] + back[i] * (1 - front[3])), 1];
    const luminance = (color: number[]) => color.slice(0, 3).map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4).reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
    return elements.map(element => {
      const layers: number[][] = [];
      for (let ancestor: Element | null = element; ancestor; ancestor = ancestor.parentElement) layers.push(rgba(getComputedStyle(ancestor).backgroundColor));
      const background = layers.reverse().reduce((back, front) => blend(front, back), [255, 255, 255, 1]);
      const foreground = blend(rgba(getComputedStyle(element).color), background);
      const [high, low] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      return { label: `${element.className}: ${element.textContent?.trim().slice(0, 35)}`, ratio: (high + 0.05) / (low + 0.05) };
    });
  });
  expect(ratios.length).toBeGreaterThan(0);
  for (const { label, ratio } of ratios) expect(ratio, label).toBeGreaterThanOrEqual(4.5);
  return Math.min(...ratios.map(value => value.ratio));
}
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(now);
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  await page.route('**/api/storage/**', route => route.fulfill({ json: new URL(route.request().url()).pathname.endsWith('/status') ? { initialized: true, keyCount: 0 } : { found: false, value: null } }));
  await page.route('**/api/badminton', route => route.fulfill({ json: { ...seed, fetchedAt: new Date(now).toISOString(), cached: false } }));
});

test('inline results show scores, winners, retirement, dates, discipline filters and refresh', async ({ page }) => {
  const calls: string[] = [];
  await page.route('**/api/badminton/results?**', route => { calls.push(route.request().url()); return route.fulfill({ json: report }); });
  await page.goto('/badminton');
  await expect(page.getByRole('heading', { name: 'Match results', exact: true })).toBeVisible();
  await expect(page.locator('.badminton-match')).toHaveCount(2);
  await expect(page.getByRole('img', { name: 'Indonesia flag', exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'India flag', exact: true })).toBeVisible();
  await expect(page.locator('.badminton-match').first()).toContainText('Lakshya Sen');
  await expect(page.locator('.badminton-match-winner').first()).toContainText('Lakshya Sen');
  await expect(page.locator('.badminton-match').first().locator('.badminton-game-score')).toHaveText(['21', '15', '21', '12', '21', '11']);
  await expect(page.locator('.badminton-match').first().locator('.badminton-games-total')).toHaveText(['2', '1']);
  await expect(page.locator('.badminton-match').first().locator('.badminton-match-side').first()).toContainText('Lakshya Sen');
  await expect(page.locator('.badminton-match').first().locator('.badminton-match-side').nth(1)).toContainText('Alwi Farhan');
  await expect(page.locator('.badminton-match').nth(1).locator('.badminton-games-total')).toHaveText(['2', '0']);
  await expect(page.locator('.badminton-match-heading > span:last-child')).toHaveText(['Completed', 'Completed']);
  await expect(page.locator('.badminton-match-winner').first().getByText('Winner', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Match day' })).toHaveValue('2026-11-14');
  await page.getByRole('combobox', { name: 'Badminton event' }).selectOption('XD');
  await expect(page.locator('.badminton-match')).toHaveCount(1);
  await expect(page.locator('.badminton-match')).toContainText('Supissara Paewsampran');
  await page.getByRole('combobox', { name: 'Badminton event' }).selectOption('all');
  await page.getByRole('combobox', { name: 'Match day' }).selectOption('2026-11-15');
  await expect(page.locator('.badminton-results')).toContainText('No completed results published');
  await expect(page.locator('.badminton-match')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Match day' }).selectOption('2026-11-13');
  await expect(page.locator('.badminton-match')).toHaveCount(1);
  await page.getByRole('button', { name: 'Refresh badminton matches' }).click();
  await expect.poll(() => calls.some(value => value.includes('refresh=1'))).toBe(true);
  await expect(page.locator('.badminton-results-provenance')).toContainText('Independent coverage');
  await page.getByRole('button', { name: 'Hide matches', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Match results', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'View matches', exact: true }).click();
  await expect(page.locator('.badminton-match')).toHaveCount(2);
});

test('a result outage preserves the dated report and identifies unavailable results', async ({ page }) => {
  let failure = false;
  await page.route('**/api/badminton/results?**', route => failure ? route.abort() : route.fulfill({ json: report }));
  await page.goto('/badminton');
  await expect(page.locator('.badminton-match')).toHaveCount(2);
  failure = true;
  await page.getByRole('button', { name: 'Refresh badminton matches' }).click();
  await expect(page.locator('.badminton-results-feedback')).toContainText('Saved report');
  await expect(page.locator('.badminton-results-feedback')).toContainText('Showing the last verified report');
  await expect(page.locator('.badminton-match')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('.badminton-match')).toHaveCount(2);
  await expect(page.locator('.badminton-results-feedback')).toContainText('Publisher updated');
});

test('long doubles names and game scores align at all widths in both themes', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.route('**/api/badminton/results?**', route => route.fulfill({ json: { ...report, matches: [...report.matches, retired] } }));
  await page.goto('/badminton');
  await expect(page.locator('.badminton-match')).toHaveCount(3);
  for (const theme of ['dark', 'light']) {
    await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      for (const side of await page.locator('.badminton-match-side').all()) await expectScheduleCentered(side);
      for (const badge of await page.locator('.badminton-winner-label').all()) await expectScheduleCentered(badge);
      for (const nationality of await page.locator('.badminton-nationality').all()) {
        const flag = nationality.locator('img');
        await nationality.scrollIntoViewIfNeeded();
        await expect.poll(() => flag.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
        await expectScheduleCentered(nationality);
      }
      for (const country of await page.locator('.badminton-player-country').all()) await expectScheduleCentered(country);
      for (const card of await page.locator('.badminton-result-match').all()) {
        const columns = await card.evaluate(element => {
          const rows = [...element.querySelectorAll('.badminton-match-side')];
          const headers = [...rows[0].children];
          return { count: headers.length, offsets: rows.flatMap(row => [...row.children].map((cell, i) => {
            const header = headers[i].getBoundingClientRect(), content = cell.getBoundingClientRect();
            return Math.max(Math.abs(header.left - content.left), Math.abs(header.right - content.right));
          })) };
        });
        expect(columns.count).toBe(5); expect(columns.offsets).toHaveLength(10);
        for (const offset of columns.offsets) expect(offset).toBeLessThanOrEqual(1);
      }
      await expect(page.locator('.badminton-score-guide')).toHaveCount(1);
      await expect(page.locator('.badminton-score-example')).toBeVisible();
      await expectScheduleCentered(page.locator('.badminton-score-guide-total'));
      await expectScheduleCentered(page.locator('.badminton-score-guide-main'));
      for (const total of await page.locator('.badminton-games-total').all()) {
        expect((await total.boundingBox())!.height).toBe(36);
        await expect(total.locator('.badminton-retirement-win')).toHaveCount(0);
      }
      if (width === 360 || width === 390) {
        const legend = await page.locator('.badminton-score-guide').evaluate(element => {
          const first = element.querySelector('.badminton-score-guide-main')!.getBoundingClientRect();
          const second = element.querySelector('.badminton-score-guide-status')!;
          const box = second.getBoundingClientRect();
          return { gap: box.top - first.bottom, height: box.height, line: parseFloat(getComputedStyle(second).lineHeight) };
        });
        expect(legend.gap).toBeGreaterThanOrEqual(8);
        expect(legend.height).toBeLessThanOrEqual(legend.line + 1);
      }
      for (const score of await page.locator('.badminton-game-won').all()) {
        await expect(score).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(score).toHaveCSS('font-weight', '750');
      }
      await expect(page.locator('.badminton-results')).not.toContainText('†');
      for (const card of await page.locator('.badminton-result-match').all()) await expect(card.locator('.badminton-match-side').first()).toHaveClass(/badminton-match-winner/);
      await expect(page.locator('.badminton-result-match .badminton-score-heading')).toHaveCount(0);
      const normalHeight = (await page.locator('.badminton-result-match').first().boundingBox())!.height;
      const retiredHeight = (await page.locator('.badminton-result-match').nth(2).boundingBox())!.height;
      expect(retiredHeight - normalHeight).toBeGreaterThanOrEqual(0);
      expect(retiredHeight - normalHeight).toBeLessThanOrEqual(32);
      await expectScheduleCentered(page.locator('.badminton-retirement-winner'));
      for (const player of await page.locator('.badminton-player-name').all()) expect(await player.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      const refresh = page.getByRole('button', { name: 'Refresh badminton matches' });
      await expectVerticallyCentered(refresh, refresh.locator(':scope > *'), 'result refresh');
      if (width === 390 || width === 1440) await page.screenshot({ path: `tmp/badminton-results-${testInfo.project.name}-${width}-${theme}.png`, fullPage: true });
    }
    console.log(`${testInfo.project.name} ${theme} minimum badminton text contrast: ${(await expectMatchContrast(page)).toFixed(2)}:1`);
  }
});

test('retirement identifies the player, marks partial scores and keeps awarded wins separate from games won', async ({ page }) => {
  const unknown: BadmintonMatch = { ...retired, id: 'unknown-retirement', winner: undefined, games: [[6, 11]], sides: match.sides };
  const walkover: BadmintonMatch = { ...doubles, id: 'walkover', status: 'walkover', games: [] };
  const reversed: BadmintonMatch = { ...retired, id: 'retired-second-side-winner', winner: 1, sides: [retired.sides[1], retired.sides[0]], games: retired.games.map(([a, b]) => [b, a]) };
  await page.route('**/api/badminton/results?**', route => route.fulfill({ json: { ...report, matches: [retired, unknown, walkover, reversed] } }));
  await page.goto('/badminton');
  const card = page.getByRole('article', { name: 'Akane Yamaguchi versus Chen Yufei', exact: true });
  await expect(card.locator('.badminton-games-total')).toHaveText(['1', '1']);
  await expect(card.locator('.badminton-games-total').first()).toHaveAttribute('aria-label', 'Completed games won: 1; won by retirement');
  await expect(card.locator('.badminton-game-unfinished')).toHaveText(['11', '4']);
  await expect(card.locator('.badminton-game-unfinished').first()).toHaveAttribute('aria-label', 'Game 3: 11, unfinished');
  await expect(card.locator('.badminton-match-court')).toContainText('G3 unfinished');
  await expect(card.getByText('Retired', { exact: true })).toHaveCount(0);
  await expect(card.locator('.badminton-match-heading')).not.toContainText('Retired');
  await expect(page.locator('.badminton-score-guide')).toContainText('Unfinished games excluded');
  await expect(page.locator('.badminton-retirement-label, .badminton-retirement-win')).toHaveCount(0);
  await expect(card.locator('.badminton-match-winner')).toContainText('Akane Yamaguchi');
  await expect(card.locator('.badminton-winner-label')).toHaveText('Winner (opponent retired)');
  // The winner lost game 1; only the other side's score gets the game-win highlight.
  await expect(card.locator('.badminton-game-won')).toHaveText(['21', '21']);
  await expect(card.locator('.badminton-match-side').first().locator('.badminton-game-score').first()).not.toHaveClass(/badminton-game-won/);
  const unknownCard = page.locator('.badminton-result-match').nth(1);
  await expect(unknownCard.locator('.badminton-match-court')).toContainText('Retiring side unconfirmed');
  await expect(unknownCard.locator('.badminton-winner-label, .badminton-retirement-label')).toHaveCount(0);
  await expect(unknownCard.locator('.badminton-games-total')).toHaveText(['0', '0']);
  await expect(page.locator('.badminton-result-match').nth(2).locator('.badminton-games-total')).toHaveText(['–', '–']);
  const reordered = page.getByRole('article', { name: 'Chen Yufei versus Akane Yamaguchi', exact: true });
  await expect(reordered.locator('.badminton-match-side').first()).toContainText('Akane Yamaguchi');
  await expect(reordered.locator('.badminton-game-score')).toHaveText(['18', '21', '11', '21', '8', '4']);
  await expect(reordered.locator('.badminton-games-total')).toHaveText(['1', '1']);
  await expect(reordered.locator('.badminton-match-side').nth(1)).toContainText('Chen Yufei');
  await expect(reordered.locator('.badminton-winner-label')).toHaveText('Winner (opponent retired)');
});

test('schedule opens the next published day with MYT times, court order and honest missing times', async ({ page }) => {
  const unknown: BadmintonMatch = { ...scheduled, id: 'unknown-time', order: 3, scheduledTime: undefined };
  const old: BadmintonMatch = { ...scheduled, id: 'old-schedule', date: '2026-11-13', scheduledTime: { local: '09:00', kind: 'not-before' } };
  await page.route('**/api/badminton/results?**', route => route.fulfill({ json: { ...report, matches: [...report.matches, estimated, unknown, old] } }));
  await page.goto('/badminton');
  const navigation = page.getByRole('group', { name: 'Match view', exact: true });
  await expect(page.locator('.badminton-schedule-next')).toContainText('15 Nov');
  await navigation.getByRole('button', { name: /^Schedule/ }).click();
  await expect(navigation.getByRole('button', { name: /^Schedule/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Match schedule', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Match day' })).toHaveValue('2026-11-15');
  await expect(page.getByRole('combobox', { name: 'Match day' }).locator('option:checked')).toHaveText('Sunday, 15 Nov 2026');
  await expect(page.locator('.badminton-results-count')).toContainText('Sunday, 15 Nov 2026');
  await expect(page.locator('.badminton-match')).toHaveCount(3);
  await expect(page.locator('.badminton-match-time strong')).toHaveText(['10:00 MYT', '10:50 MYT', 'Time TBC']);
  await expect(page.locator('.badminton-match-time').nth(1)).toContainText('Estimated · Followed by');
  await expect(page.locator('.badminton-match-court')).toHaveText(['Court 1 · Match 1', 'Court 1 · Match 2', 'Court 1 · Match 3']);
  await expect(page.locator('.badminton-game-score, .badminton-match-winner')).toHaveCount(0);
  await expect(page.locator('.badminton-match').first().getByRole('img', { name: 'Indonesia flag' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Badminton event' }).selectOption('XD');
  await expect(page.locator('.badminton-match')).toHaveCount(1);
  await expect(page.locator('.badminton-match')).toContainText('Supissara Paewsampran');
  await page.getByRole('combobox', { name: 'Badminton event' }).selectOption('all');
  await page.getByRole('combobox', { name: 'Match day' }).selectOption('2026-11-13');
  await expect(page.locator('.badminton-match')).toHaveCount(1);
  await expect(page.locator('.badminton-match-time')).toContainText('09:00 local time');
  await expect(page.locator('.badminton-match-time')).toContainText('Not before · Time zone unconfirmed');
  await navigation.getByRole('button', { name: 'Results', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Match day' })).toHaveValue('2026-11-14');
  await expect(page.locator('.badminton-match')).toHaveCount(2);
  await navigation.getByRole('button', { name: /^Schedule/ }).click();
  await expect(page.getByRole('combobox', { name: 'Match day' })).toHaveValue('2026-11-13');
  // Passing the published time cannot invent scores or confirm that a match is live.
  await page.clock.setFixedTime(now + 8 * 60 * 60_000);
  await page.getByRole('button', { name: 'Refresh badminton matches' }).click();
  await expect(page.locator('.badminton-game-score, .badminton-match-winner')).toHaveCount(0);
  await expect(page.locator('.badminton-match')).toContainText('Scheduled');
});

test('schedule explains when no fixtures have been published', async ({ page }) => {
  await page.route('**/api/badminton/results?**', route => route.fulfill({ json: { ...report, matches: [match] } }));
  await page.goto('/badminton');
  await page.getByRole('group', { name: 'Match view' }).getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.locator('.badminton-results-empty')).toContainText('No upcoming schedule published yet');
  await expect(page.getByRole('combobox', { name: 'Match day' })).toBeDisabled();
  await expect(page.locator('.badminton-match')).toHaveCount(0);
  await page.getByRole('group', { name: 'Match view' }).getByRole('button', { name: 'Results', exact: true }).click();
  await expect(page.locator('.badminton-match')).toHaveCount(1);
});

test('schedule controls, clock and flags align across widths and themes', async ({ page }, testInfo) => {
  await page.route('**/api/badminton/results?**', route => route.fulfill({ json: { ...report, matches: [...report.matches, estimated] } }));
  await page.goto('/badminton');
  const navigation = page.getByRole('group', { name: 'Match view' });
  await navigation.getByRole('button', { name: /^Schedule/ }).click();
  await expect(page.locator('.badminton-scheduled-match')).toHaveCount(2);
  for (const theme of ['dark', 'light']) {
    await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      for (const row of await page.locator('.badminton-match-time').all()) await expectScheduleCentered(row);
      for (const button of await navigation.locator('button').all()) {
        await expectScheduleCentered(button);
        await button.focus(); await expect(button).toBeFocused();
        await button.hover();
        await expectScheduleCentered(button);
      }
      for (const nationality of await page.locator('.badminton-nationality').all()) {
        await expect.poll(() => nationality.locator('img').evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
        await expectScheduleCentered(nationality);
      }
      for (const card of await page.locator('.badminton-scheduled-match').all()) {
        const gutters = await card.evaluate(element => {
          const outer = element.getBoundingClientRect(), content = element.querySelector('.badminton-match-heading')!.getBoundingClientRect();
          return [content.left - outer.left, outer.right - content.right];
        });
        expect(gutters[0]).toBeGreaterThanOrEqual(16); expect(Math.abs(gutters[0] - gutters[1])).toBeLessThanOrEqual(1);
      }
      for (const name of await page.locator('.badminton-player-name').all()) expect(await name.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      if (width === 390 || width === 1440) {
        await page.locator('.badminton-results').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `tmp/badminton-schedule-${testInfo.project.name}-${width}-${theme}.png`, fullPage: true });
      }
    }
  }
});

test('sporting country codes use the correct local flags and preserve a text fallback', async ({ page }) => {
  const matches = [['taipei-malaysia', 'TPE', 'MAS'], ['england-hong-kong', 'ENG', 'HKG'], ['unknown-broken', 'ZZZ', 'INA']].map(([id, a, b]) => ({ ...match, id, sides: [{ ...match.sides[0], country: a }, { ...match.sides[1], country: b }] as BadmintonMatch['sides'] }));
  await page.route('**/api/badminton/results?**', route => route.fulfill({ json: { ...report, matches } }));
  await page.route('**/badminton/flags/id.png', route => route.abort());
  await page.goto('/badminton');
  const taipei = page.getByRole('img', { name: 'Chinese Taipei flag', exact: true });
  await taipei.scrollIntoViewIfNeeded();
  await expect(taipei).toHaveAttribute('src', '/badminton/flags/tpe.svg');
  await expect(page.getByRole('img', { name: 'Malaysia flag', exact: true })).toHaveAttribute('src', '/f1/flags/my.png');
  await expect(page.getByRole('img', { name: 'England flag', exact: true })).toHaveAttribute('src', '/badminton/flags/gb-eng.png');
  for (const name of ['Chinese Taipei flag', 'Malaysia flag', 'England flag', 'Hong Kong, China flag']) {
    const flag = page.getByRole('img', { name, exact: true });
    await flag.scrollIntoViewIfNeeded();
    await expect.poll(() => flag.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
  }
  const unknown = page.locator('.badminton-nationality').filter({ hasText: 'ZZZ' });
  await expect(unknown).toBeVisible(); await expect(unknown.locator('img')).toHaveCount(0);
  const failed = page.locator('.badminton-nationality').filter({ hasText: 'INA' });
  await failed.scrollIntoViewIfNeeded();
  await expect(failed.locator('img')).toHaveCount(0);
  await expect(failed).toContainText('Indonesia');
  await expect(page.locator('.badminton-match')).toHaveCount(3);
});
