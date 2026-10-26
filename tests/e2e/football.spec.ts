import { expect, test } from './football-test';
import type { Page } from '@playwright/test';
import { FOOTBALL_COMPETITIONS } from '../../src/data/footballCompetitions';
import type { FootballMatch, FootballSnapshot } from '../../src/types/football';

const fixedNow = Date.parse('2026-10-12T10:00:00Z');
const fixture: FootballMatch = { id: 'eng.1:fixture', competition: 'eng.1', date: '2026-10-12T17:30Z', timeConfirmed: true, verification: 'reported',
  home: { name: 'Home team with a very long name for responsive checks' }, away: { name: 'Away Team' }, state: 'pre', status: 'Upcoming', venue: 'Test Stadium' };
function snapshot(matches: FootballMatch[] = [fixture]): FootballSnapshot {
  return { source: 'ESPN', checkedAt: new Date(fixedNow).toISOString(), windowStart: '2026-10-04T16:00Z', windowEnd: '2026-11-11T16:00Z',
    competitions: FOOTBALL_COMPETITIONS.map(competition => ({ id: competition.id, edition: 'Provider season', fetchedAt: new Date(fixedNow).toISOString(), cached: false, stale: false, validation: 'passed', matches: matches.filter(match => match.competition === competition.id) })) };
}
async function contain(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.locator('.football-page *').evaluateAll(elements => elements.filter(element => {
    const css = getComputedStyle(element);
    return /auto|scroll/.test(css.overflowY) && element.scrollHeight > element.clientHeight + 1 && element.getBoundingClientRect().height > 0;
  }).map(element => element.className))).toEqual([]);
}
function leagueCardLayout(elements: Element[]) {
  return elements.map(element => {
    const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
    const star = element.querySelector('.football-star')!.getBoundingClientRect();
    const info = element.querySelector('.football-league-info')!.getBoundingClientRect();
    const name = element.querySelector('.football-competition')!;
    const nameRect = name.getBoundingClientRect();
    const organiser = element.querySelector('.football-league-organiser')!.getBoundingClientRect();
    const group = element.querySelector('.football-competition-copy')!.getBoundingClientRect();
    const logo = element.querySelector('.football-logo')!.getBoundingClientRect();
    const next = element.querySelector('.football-league-next')!.getBoundingClientRect();
    return { top: rect.top, height: rect.height, padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft], starWidth: star.width, starHeight: star.height, starRight: rect.right - star.right, starTop: star.top - rect.top, infoRight: rect.right - info.right, infoCenter: info.top + info.height / 2, nextCenter: next.top + next.height / 2, nextOffset: next.top - rect.top, nameOverflow: name.scrollWidth - name.clientWidth, nameHeight: nameRect.height, nameFont: getComputedStyle(name).fontSize, organiserGap: nameRect.top - organiser.bottom, nextGap: next.top - nameRect.bottom, logoCenter: logo.top + logo.height / 2, groupCenter: group.top + group.height / 2 };
  });
}
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: fixedNow });
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  // Isolate user data; Football needs no calculator or database records.
  await page.route('**/api/storage/**', route => route.fulfill({ json: { initialized: true, keyCount: 0, found: false, value: null } }));
});

test('Football fits all required widths, guides and match details work with keyboard', async ({ page }, testInfo) => {
  const payload = snapshot([fixture, { ...fixture, id: 'eng.1:live', state: 'in', status: 'Half-time', date: '2026-10-12T09:00Z', home: { name: 'Home Team', score: '2' }, away: { name: 'Away Team', score: '1' } }, { ...fixture, id: 'eng.1:result', date: '2026-10-11T08:00Z', state: 'post', status: 'Full-time', home: { name: 'Home Team', score: '0' }, away: { name: 'Away Team', score: '0' } },
    ...['ita.1', 'ger.1', 'fra.1', 'uefa.europa'].map(competition => ({ ...fixture, competition, id: `${competition}:next` })),
  ]);
  await page.route('**/api/football', route => route.fulfill({ json: payload }));
  await page.goto('/football');
  await expect(page.getByRole('heading', { name: 'Football now' })).toBeVisible();
  await expect(page.getByRole('heading', { name: "Today's matches" })).toBeVisible();
  await expect(page.getByText('1 match live right now.', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toHaveCount(0); // 17:30 UTC is tomorrow in MYT.
  await expect(page.getByLabel('Tomorrow 1:30 am', { exact: true }).first()).toBeVisible();
  await page.getByText('More leagues', { exact: true }).click();
  for (const width of [360, 390, 620, 768, 880, 1024, 1100, 1200, 1360, 1440]) {
    await page.setViewportSize({ width, height: 900 }); await contain(page);
    const sections = await page.locator('.football-today, .football-my-teams, .football-my-matches, .football-my-leagues, .football-league-tables').evaluateAll(elements => elements.map(element => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
    }));
    for (let index = 1; index < sections.length; index++) {
      expect(sections[index].top - sections[index - 1].bottom).toBe(40);
      expect(sections[index].left).toBe(sections[0].left);
      expect(sections[index].right).toBe(sections[0].right);
    }
    const grids = page.locator('.football-explore .football-competition-grid');
    await expect(grids).toHaveCount(1);
    await expect(grids.first().locator('.football-competition-wrap')).toHaveCount(7);
    const cards = await grids.first().locator('.football-competition-wrap').evaluateAll(leagueCardLayout);
    const followed = await page.locator('.football-my-leagues .football-competition-wrap').evaluateAll(leagueCardLayout);
    for (const card of [...cards, ...followed]) {
      expect(card.padding).toEqual(['16px', '20px', '16px', '20px']);
      expect(card.starWidth).toBe(36); expect(card.starHeight).toBe(36); expect(card.starRight).toBe(21);
      expect(card.starTop).toBe(17);
      expect(card.infoRight).toBe(21); expect(Math.abs(card.infoCenter - card.nextCenter)).toBeLessThanOrEqual(.5);
      expect(card.nameOverflow).toBeLessThanOrEqual(1); expect(card.nameFont).toBe('14px');
      expect(card.nameHeight).toBeGreaterThanOrEqual(21); expect(card.nameHeight).toBeLessThanOrEqual(42);
      expect(card.organiserGap).toBe(4);
      expect(card.nextGap).toBeGreaterThanOrEqual(8); expect(card.nextGap).toBeLessThanOrEqual(10);
      expect(Math.abs(card.logoCenter - card.groupCenter)).toBeLessThanOrEqual(.5);
    }
    expect(Math.max(...cards.map(card => card.height)) - Math.min(...cards.map(card => card.height))).toBeLessThanOrEqual(1);
    expect(Math.max(...cards.map(card => card.nextOffset)) - Math.min(...cards.map(card => card.nextOffset))).toBeLessThanOrEqual(1);
    expect(cards[0].height).toBeLessThanOrEqual(120);
    for (const top of new Set(followed.map(card => card.top))) {
      const row = followed.filter(card => card.top === top);
      expect(Math.max(...row.map(card => card.height)) - Math.min(...row.map(card => card.height))).toBeLessThanOrEqual(1);
      expect(Math.max(...row.map(card => card.nextOffset)) - Math.min(...row.map(card => card.nextOffset))).toBeLessThanOrEqual(1);
    }
    await expect(grids.locator('.football-league-actions')).toHaveCount(0);
    const columns = width >= 1360 ? 4 : width >= 768 ? 2 : 1;
    expect(cards.filter(card => card.top === cards[0].top)).toHaveLength(columns);
    expect(await grids.first().evaluate(element => ({ row: getComputedStyle(element).rowGap, column: getComputedStyle(element).columnGap }))).toEqual({ row: '16px', column: '16px' });
    await expect(page.locator('.football-secondary-title')).toHaveCount(0);
    const names = grids.locator('.football-competition');
    await expect(names).toHaveText(['Serie A', 'Bundesliga', 'Ligue 1', 'Europa League', 'Nations League', 'EURO', 'World Cup']);
    await expect(grids.locator('.football-league-organiser')).toHaveText(['Italy', 'Germany', 'France', 'UEFA', 'UEFA', 'UEFA', 'FIFA']);
    await expect(page.locator('.football-my-leagues .football-league-organiser')).toHaveText(['England', 'Spain', 'UEFA']);
    await expect(grids.locator('.football-night')).toHaveCount(4);
    for (const name of await names.all()) {
      expect(await name.evaluate(element => getComputedStyle(element).whiteSpace)).toBe('normal');
      expect(await name.evaluate(element => getComputedStyle(element).textOverflow)).not.toBe('ellipsis');
      expect(await name.getAttribute('title')).toBeTruthy();
    }
    await page.screenshot({ path: testInfo.outputPath(`football-${width}.png`), fullPage: true });
    await page.locator('.football-explore').screenshot({ path: testInfo.outputPath(`other-leagues-${width}.png`), animations: 'disabled' });
    await page.locator('.football-my-leagues').screenshot({ path: testInfo.outputPath(`followed-leagues-${width}.png`), animations: 'disabled' });
  }
  await page.getByRole('button', { name: 'About UEFA Europa League', exact: true }).focus();
  await expect(page.getByRole('tooltip')).toContainText('UEFA Europa League.');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'About FIFA World Cup', exact: true }).focus();
  await expect(page.getByRole('tooltip')).toContainText('FIFA World Cup.');
  await page.keyboard.press('Escape');
  const followedCards = page.locator('.football-my-leagues .football-competition-wrap');
  const before = await followedCards.evaluateAll(elements => elements.map(element => ({ width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height })));
  await page.getByRole('tab', { name: 'La Liga', exact: true }).click();
  expect(await followedCards.evaluateAll(elements => elements.map(element => ({ width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height })))).toEqual(before);
  await expect(page.locator('[data-league-id="fifa.world"]')).toHaveAttribute('data-inactive', 'true');
  await expect(page.locator('[data-league-id="fifa.world"]')).toContainText('No match listed');
  expect(await page.locator('[data-league-id="fifa.world"]').evaluate(element => getComputedStyle(element).opacity)).toBe('0.9');
  await page.getByRole('button', { name: 'Explore UEFA Champions League', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Unlike the Premier League');
  await expect(dialog.getByRole('button', { name: 'Close details' })).toBeFocused();
  await dialog.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Explore UEFA Champions League', exact: true })).toBeFocused();
  const backgroundY = await page.evaluate(() => window.scrollY);
  await page.getByRole('button', { name: 'Explore Premier League', exact: true }).press('Enter');
  await dialog.getByRole('button', { name: /Open Home team with a very long/ }).click();
  await expect(dialog).toContainText('Match overview'); await expect(dialog).toContainText('Test Stadium');
  await dialog.getByRole('button', { name: /What is Premier League/ }).click();
  await expect(dialog).toContainText('England’s top club league');
  await dialog.getByRole('button', { name: 'Close details' }).click();
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - backgroundY)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('link', { name: 'Football What’s happening now' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/football$/); await contain(page);
});

test('loading, empty and error states remain useful and refresh recovers', async ({ page }) => {
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  let mode: 'loading' | 'error' | 'success' = 'loading';
  await page.route('**/api/football', async route => {
    if (mode === 'loading') await waiting;
    if (mode === 'error') return route.fulfill({ status: 502, json: { error: 'Unavailable' } });
    return route.fulfill({ json: snapshot([]) });
  });
  await page.goto('/football');
  await expect(page.getByText('Loading real fixtures and results', { exact: false })).toBeVisible();
  mode = 'error'; release();
  await expect(page.getByRole('alert')).toContainText('Could not update');
  await page.getByText('More leagues', { exact: true }).click();
  await page.getByRole('button', { name: 'Explore FIFA World Cup', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('National teams from around the world');
  await page.getByRole('button', { name: 'Close details' }).click();
  mode = 'success'; await page.getByRole('button', { name: '↻ Refresh', exact: true }).click();
  await expect(page.getByText('No fixtures returned', { exact: false })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('offline cached scores are labelled previous, partial and stale data are explicit', async ({ page }) => {
  const cached = snapshot([{ ...fixture, state: 'in', status: 'Live', home: { ...fixture.home, score: '1' }, away: { ...fixture.away, score: '0' } }]);
  cached.competitions[0].fetchedAt = '2026-10-11T10:00:00Z';
  await page.addInitScript(data => localStorage.setItem('lifecalc.football.v1', JSON.stringify(data)), cached);
  let mode: 'error' | 'partial' = 'error';
  await page.route('**/api/football', route => {
    if (mode === 'error') return route.fulfill({ status: 502, json: { error: 'Offline' } });
    const partial = snapshot(); partial.competitions[1].fetchedAt = undefined; partial.competitions[1].validation = 'failed'; partial.competitions[1].error = 'Schedule unavailable from ESPN.';
    return route.fulfill({ json: partial });
  });
  await page.goto('/football');
  await expect(page.getByRole('alert')).toContainText('Showing the last available snapshot');
  await expect(page.locator('.football-match').first()).toContainText('Previously live');
  await expect(page.locator('.football-status-live')).toHaveCount(0);
  mode = 'partial'; await page.getByRole('button', { name: '↻ Refresh', exact: true }).click();
  await expect(page.getByText('Some competitions could not be updated.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Explore La Liga', exact: true })).not.toContainText('Unavailable');
  await page.getByText('Details', { exact: true }).click();
  await expect(page.locator('.football-data-details')).toContainText('La Liga · Cached');
});
