import { expect, test } from './football-test';
import { FOOTBALL_COMPETITIONS } from '../../src/data/footballCompetitions';
import type { FootballMatch, FootballSnapshot } from '../../src/types/football';

const now = Date.parse('2026-10-12T07:22Z');
const match = (id: string, competition: string, date: string, home: string, away: string, scores?: [string, string]): FootballMatch => ({
  id: `${competition}:${id}`, competition, date, timeConfirmed: true, verification: 'reported', state: scores ? 'post' : 'pre', status: scores ? 'Full-time' : 'Upcoming',
  home: { id: home, name: home === '83' ? 'Barcelona' : home === '86' ? 'Real Madrid' : 'Liverpool', score: scores?.[0] },
  away: { id: away, name: away === '83' ? 'Barcelona' : away === '86' ? 'Real Madrid' : 'Arsenal', score: scores?.[1] },
});
const matches = [
  match('today-big', 'eng.1', '2026-10-12T12:00Z', '10', '11'),
  match('today-favorite', 'esp.1', '2026-10-12T13:00Z', '83', '12'),
  match('tomorrow', 'uefa.champions', '2026-10-12T19:00Z', '86', '12'),
  match('wed', 'uefa.champions', '2026-10-13T19:00Z', '83', '12'),
  match('won', 'esp.1', '2026-10-12T02:00Z', '83', '12', ['3', '1']),
  match('lost', 'esp.1', '2026-10-11T02:00Z', '10', '86', ['2', '0']),
  match('draw', 'eng.1', '2026-10-10T02:00Z', '10', '11', ['1', '1']),
  match('neutral', 'eng.1', '2026-10-09T02:00Z', '10', '11', ['2', '1']),
];
const payload: FootballSnapshot = { source: 'ESPN', checkedAt: new Date(now).toISOString(), windowStart: '2026-10-04T16:00Z', windowEnd: '2026-11-11T16:00Z', competitions: FOOTBALL_COMPETITIONS.map(item => ({
  id: item.id, edition: '2026-27', stage: 'League Phase', fetchedAt: new Date(now).toISOString(), validation: 'passed', cached: false, stale: false, matches: matches.filter(match => match.competition === item.id),
})) };

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: now });
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  await page.route('**/api/storage/**', route => route.fulfill({ json: { initialized: true, keyCount: 0, found: false, value: null } }));
  await page.route('**/api/football', route => route.fulfill({ json: payload }));
});

test('plain copy, countdowns, results and league explanations work without duplicate team fixtures', async ({ page }, testInfo) => {
  await page.goto('/football');
  await expect(page.locator('.football-freshness')).toContainText('Last updated 3:22 pm');
  await expect(page.locator('.football-data-details')).not.toHaveAttribute('open');
  await expect(page.locator('.football-today-highlights .football-match').first()).toContainText('Barcelona');
  const names = await page.locator('.football-page .football-match').evaluateAll(elements => elements.map(element => element.getAttribute('data-match-id')));
  expect(new Set(names).size).toBe(names.length);
  await expect(page.locator('.football-my-teams .football-star').first()).toHaveText('★');
  await expect(page.locator('.football-my-leagues .football-star').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.football-my-leagues .football-star').first()).toHaveAttribute('title', /Following/);
  await expect(page.locator('.football-my-leagues')).toContainText('Tap the star to unfollow');
  await expect(page.locator('.football-my-leagues')).not.toContainText('Tap to follow a league');
  await expect(page.locator('.football-my-leagues .football-competition').last()).toHaveText('Champions League');
  await expect(page.locator('.football-my-teams .football-match, .football-my-teams .football-score')).toHaveCount(0);
  await expect(page.locator('.football-my-team .football-team-next').first()).toContainText('Next:');
  const upcoming = page.locator('.football-my-matches .football-match').filter({ has: page.locator('time[aria-label="Tomorrow 3:00 am"]') });
  await expect(upcoming.locator('time')).toHaveText('Tomorrow 3:00 am');
  await expect(upcoming).toContainText('Starts in 11 hours');
  await expect(upcoming.getByRole('img', { name: 'Late night' })).toBeVisible();
  await expect(upcoming.locator('.football-score')).toHaveCount(0);
  await upcoming.click();
  await expect(page.getByRole('dialog').locator('.football-score')).toHaveCount(0);
  await page.getByRole('dialog').press('Escape');
  const results = page.getByRole('region', { name: 'Recent results', exact: true });
  await expect(page.locator('.football-today-highlights [data-result="Won"]')).toHaveText('Won');
  await expect(page.locator('.football-today-highlights [data-result="Won"]')).toHaveAttribute('title', 'Won · Barcelona');
  await expect(results.locator('.football-match').first().locator('.football-team-winner .football-team-name')).toHaveText('Liverpool');
  await expect(results.locator('[data-result="Lost"]')).toHaveText('Lost');
  await expect(results.locator('[data-result="Lost"]')).toHaveAttribute('title', 'Lost · Real Madrid');
  await expect(results.locator('.football-match').nth(1).locator('.football-team-winner, .football-team-loser')).toHaveCount(0);
  await expect(results.locator('[data-result="Draw"]')).toBeVisible();
  await page.getByRole('button', { name: 'View all Recent results', exact: true }).click();
  await expect(page.getByRole('dialog').locator('.football-match').last().locator('[data-result]')).toHaveCount(0);
  await page.getByRole('dialog').press('Escape');
  const info = page.getByRole('button', { name: 'About UEFA Champions League', exact: true });
  await info.focus();
  await expect(page.getByRole('tooltip')).toHaveText("UEFA Champions League. Europe's biggest club tournament.");
  await info.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await info.click();
  await expect(page.getByRole('tooltip')).toBeVisible();
  await expect(page.locator('.football-competition-wrap')).not.toContainText(['2026-27', 'League Phase']);
  for (const width of [360, 390, 620, 768, 1024, 1200, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.locator('.football-match, .football-my-team, .football-competition-wrap').evaluateAll(elements => elements.filter(element => element.scrollWidth > element.clientWidth + 1).length)).toBe(0);
    const leagueCards = await page.locator('.football-my-leagues .football-competition-wrap').evaluateAll(elements => elements.map(element => {
      const bounds = element.getBoundingClientRect();
      return { width: bounds.width, height: bounds.height, top: bounds.top, right: bounds.right };
    }));
    expect(Math.max(...leagueCards.map(card => card.width)) - Math.min(...leagueCards.map(card => card.width))).toBeLessThanOrEqual(1);
    if (leagueCards.every(card => Math.abs(card.top - leagueCards[0].top) < 1)) {
      expect(Math.max(...leagueCards.map(card => card.height)) - Math.min(...leagueCards.map(card => card.height))).toBeLessThanOrEqual(1);
      const grid = (await page.locator('.football-my-leagues .football-competition-grid').boundingBox())!;
      expect(Math.abs(leagueCards.at(-1)!.right - grid.x - grid.width)).toBeLessThanOrEqual(1);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath(`football-beginners-${width}.png`), fullPage: true });
  }
  await info.press('Tab');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  const sidebarLinks = page.locator('.app-sidebar .nav-item');
  for (const link of await sidebarLinks.all()) expect(await link.getAttribute('title')).toBeTruthy();
  await expect(page.locator('.football-page')).not.toContainText('MYT');
  await page.getByText('More leagues', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Favorite Serie A', exact: true })).toHaveText('☆');
  await page.setViewportSize({ width: 844, height: 390 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.evaluate(() => { document.documentElement.style.zoom = '1.25'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('today still shows a major match when none of my teams play', async ({ page }, testInfo) => {
  const withoutFavoritesToday = { ...payload, competitions: payload.competitions.map(item => ({ ...item, matches: item.matches.filter(match => match.id !== 'esp.1:today-favorite' && match.state !== 'post') })) };
  await page.route('**/api/football', route => route.fulfill({ json: withoutFavoritesToday }));
  await page.goto('/football');
  await expect(page.locator('.football-today-summary')).toContainText('No live matches, and none of your teams play today.');
  await expect(page.locator('.football-today-subtitle')).toHaveCount(0);
  await expect(page.locator('.football-today-highlights .football-match')).toHaveCount(1);
  await expect(page.locator('.football-today-highlights')).toContainText('Liverpool');
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.locator('.football-today').screenshot({ path: testInfo.outputPath(`today-summary-${width}.png`), scale: 'css' });
  }
  await page.locator('.football-today-actions').getByRole('button', { name: 'See all 1 match →' }).click();
  await expect(page.getByRole('dialog').locator('.football-match')).toHaveCount(1);
});

test('result headers stay on one line and align scores across long favorite names', async ({ page }, testInfo) => {
  const city = { id: '382', name: 'Manchester City', competitions: ['eng.1'] };
  const finals: FootballMatch[] = [
    { ...match('city', 'eng.1', '2026-10-11T15:30Z', '10', city.id, ['0', '3']), away: { ...city, score: '3' } },
    { ...match('madrid', 'esp.1', '2026-10-10T19:00Z', '86', '11', ['1', '0']), away: { id: '11', name: 'Villarreal', score: '0' } },
    { ...match('barcelona', 'esp.1', '2026-10-10T16:30Z', '83', '12', ['3', '1']), away: { id: '12', name: 'Getafe', score: '1' } },
  ];
  await page.route('**/api/storage/**', route => {
    const teams = [city, { id: '86', name: 'Real Madrid', competitions: ['esp.1'] }, { id: '83', name: 'Barcelona', competitions: ['esp.1'] }];
    const found = decodeURIComponent(new URL(route.request().url()).pathname).endsWith('/lifecalc.football.favoriteTeams');
    return route.fulfill({ json: { initialized: true, keyCount: 1, found, value: found ? JSON.stringify(teams) : null } });
  });
  await page.route('**/api/football', route => route.fulfill({ json: { ...payload, competitions: payload.competitions.map(item => ({ ...item, matches: finals.filter(match => match.competition === item.id) })) } }));
  await page.goto('/football');
  const results = page.getByRole('region', { name: 'Recent results', exact: true });
  await expect(results.locator('.football-result')).toHaveText(['Won', 'Won', 'Won']);
  await expect(results.locator('.football-status')).toHaveCount(0);
  await expect(results.locator('.football-result').first()).toHaveAttribute('title', 'Won · Manchester City');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const positions = await results.locator('.football-match').evaluateAll(cards => cards.map(card => {
      const bounds = card.getBoundingClientRect();
      const children = ['.football-match-meta', '.football-team:nth-of-type(2)', '.football-team:nth-of-type(3)', '.football-match-footer'];
      return { top: bounds.top, offsets: children.map(selector => card.querySelector(selector)!.getBoundingClientRect().top - bounds.top),
        headerHeight: card.querySelector('.football-match-meta')!.getBoundingClientRect().height,
        overflow: card.scrollWidth - card.clientWidth };
    }));
    for (const position of positions) {
      expect(position.headerHeight).toBe(28);
      expect(position.overflow).toBeLessThanOrEqual(1);
      position.offsets.forEach((offset, index) => expect(Math.abs(offset - positions[0].offsets[index])).toBeLessThanOrEqual(1));
    }
    await results.screenshot({ path: testInfo.outputPath(`results-aligned-${width}.png`), scale: 'css' });
  }
  await results.locator('.football-match').first().click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Manchester City won 3–0' })).toBeVisible();
});

test('each dashboard match appears once, and all five today results remain accessible', async ({ page }) => {
  const finals = Array.from({ length: 5 }, (_, index) => match(`today-${index}`, 'esp.1', `2026-10-12T0${index}:00Z`, '10', '11', ['2', '1']));
  const yesterday = match('yesterday', 'esp.1', '2026-10-11T02:00Z', '86', '11', ['1', '0']);
  const data = { ...payload, competitions: payload.competitions.map(item => ({ ...item, cached: true, matches: [...finals, yesterday].filter(match => match.competition === item.id) })) };
  await page.route('**/api/football', route => route.fulfill({ json: data }));
  await page.goto('/football');
  await expect(page.locator('.football-today')).toContainText('Showing 2 of 5');
  await expect(page.locator('.football-freshness')).not.toContainText('Cached');
  await expect(page.locator('.football-data-details .football-data-badge')).not.toBeVisible();
  const results = page.getByRole('region', { name: 'Recent results', exact: true });
  await expect(results.locator('.football-match')).toHaveCount(1);
  await expect(results).toContainText('Yesterday');
  await page.getByRole('button', { name: 'See all 5 matches →' }).click();
  await expect(page.getByRole('dialog').locator('.football-match')).toHaveCount(5);
  await page.getByRole('dialog').press('Escape');
  await page.getByRole('button', { name: 'View all Recent results' }).click();
  await expect(page.getByRole('dialog').locator('.football-match')).toHaveCount(6);
  await page.getByRole('dialog').press('Escape');
  await page.locator('.football-data-details summary').click();
  await expect(page.locator('.football-data-details')).toContainText('Cached · 10 competitions');
});
