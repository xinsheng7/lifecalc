import { expect, test, type Page } from '@playwright/test';
import { FOOTBALL_COMPETITIONS } from '../../src/data/footballCompetitions';
import type { FootballMatch, FootballSnapshot } from '../../src/types/football';
import type { FootballStanding, FootballStandingsSnapshot } from '../../src/types/footballStandings';

const now = Date.parse('2026-10-12T08:00Z');
const date = '2026-10-12T07:40Z';
const club = (id: string, name: string, league = 'eng.1') => ({ id, name, competitions: [league] });
const fixture = (state: 'pre' | 'post'): FootballMatch => ({ id: `eng.1:${state}`, competition: 'eng.1', date: state === 'pre' ? '2026-10-13T19:00Z' : '2026-10-10T19:00Z', timeConfirmed: true, state, status: state === 'pre' ? 'Upcoming' : 'Full-time', verification: 'reported', home: { id: '382', name: 'Manchester City', score: state === 'post' ? '3' : undefined }, away: { id: '10', name: 'Liverpool', score: state === 'post' ? '0' : undefined } });
const table = (league: string): FootballStandingsSnapshot => ({ source: 'ESPN', competition: league, fetchedAt: date, season: '2026–27', knockoutStarted: false, knockoutMonth: league === 'uefa.champions' ? 'February' : undefined, rounds: [], matches: league === 'eng.1' ? [fixture('pre'), fixture('post')] : [], rows: Array.from({ length: league === 'uefa.champions' ? 36 : 20 }, (_, index): FootballStanding => {
  const position = index + 1;
  const favorite = league === 'eng.1' && position === 15;
  const spanishFavorite = league === 'esp.1' ? (position === 11 ? club('83', 'Barcelona', league) : position === 17 ? club('86', 'Real Madrid', league) : undefined) : undefined;
  const name = favorite ? 'Manchester City' : position === 1 ? 'Newcastle United Football Club' : `Team ${position}`;
  const zone = league === 'uefa.champions' ? position <= 8 ? 'champions' : position <= 24 ? 'playoffs' : 'eliminated' : position <= 4 ? 'champions' : position === 5 ? 'europa' : position >= 18 ? 'relegation' : undefined;
  const zoneLabel = league === 'uefa.champions' ? position <= 8 ? 'Round of 16' : position <= 24 ? 'Playoffs' : 'Eliminated' : position <= 4 ? 'Champions League' : position === 5 ? 'Europa League' : position >= 18 ? 'Relegated' : undefined;
  return { team: spanishFavorite ?? club(favorite ? '382' : String(1000 + position), name, league), shortName: spanishFavorite?.name ?? (favorite ? 'Man City' : position === 1 ? 'Newcastle' : name), position, played: 8, won: 4, drawn: 2, lost: 2, goalDifference: 4, points: 14, form: ['W', 'L', 'D', 'W', 'W'], zone, zoneLabel };
}) });
async function setup(page: Page) {
  await page.clock.install({ time: now });
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  const entries: Record<string, string> = { 'lifecalc.football.favoriteTeams': JSON.stringify([club('382', 'Manchester City'), club('86', 'Real Madrid', 'esp.1'), club('83', 'Barcelona', 'esp.1')]) };
  await page.route('**/api/storage/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/batch')) { for (const [key, change] of Object.entries(route.request().postDataJSON().changes as Record<string, { value: string }>)) entries[key] = change.value; return route.fulfill({ json: { saved: true } }); }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({ json: { initialized: true, keyCount: Object.keys(entries).length, found: entries[key] != null, value: entries[key] ?? null } });
  });
  const snapshot: FootballSnapshot = { source: 'ESPN', checkedAt: date, windowStart: '2026-10-04T16:00Z', windowEnd: '2026-11-11T16:00Z', competitions: FOOTBALL_COMPETITIONS.map(item => ({ id: item.id, fetchedAt: date, validation: 'passed', cached: false, stale: false, matches: [] })) };
  await page.route('**/api/football', route => route.fulfill({ json: snapshot }));
  await page.route('**/api/football/standings**', route => route.fulfill({ json: table(new URL(route.request().url()).searchParams.get('league')!) }));
  return entries;
}

test('compact tables include favourites, links remember tabs, and team details preserve following', async ({ page }) => {
  const entries = await setup(page); await page.goto('/football');
  const panel = page.locator('.football-league-tables');
  await expect(panel.locator('tbody tr')).toHaveCount(9);
  expect(await panel.locator('.football-table-scroll').evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
  await expect(panel.locator('.football-standing-favorite')).toContainText('Man City');
  await expect(panel.getByText('Last updated 3:40 pm · ESPN', { exact: true })).toBeVisible();
  await expect(panel.locator('.football-form').first()).toHaveAttribute('aria-label', 'Last 5 matches, oldest to newest: Won, Lost, Draw, Won, Won');
  await panel.locator('.football-table-team[title="Manchester City"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Next match', exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Last result', exact: true })).toBeVisible();
  await expect(dialog.locator('.football-match')).toHaveCount(2);
  await expect(dialog.getByRole('button', { name: 'Unfollow Manchester City', exact: true })).toContainText('★');
  await dialog.getByRole('button', { name: 'Unfollow Manchester City', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Follow Manchester City', exact: true })).toContainText('☆');
  await dialog.getByRole('button', { name: 'Follow Manchester City', exact: true }).click();
  await dialog.press('Escape');
  await expect(panel.locator('.football-table-team[title="Manchester City"]')).toBeFocused();
  await page.getByRole('tab', { name: 'La Liga', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'La Liga', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(panel.locator('tbody tr')).toHaveCount(12);
  await expect(panel.locator('.football-standing-favorite')).toHaveCount(2);
  expect(await panel.locator('tbody .football-table-position').allTextContents()).toEqual(['1', '2', '3', '4', '5', '6', '10', '11', '12', '16', '17', '18']);
  await expect.poll(() => JSON.parse(entries['lifecalc.football.tableTab'] ?? 'null')).toBe('esp.1');
  await page.reload();
  await expect(page.getByRole('tab', { name: 'La Liga', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'La Liga', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Champions League', exact: true })).toBeFocused();
  await expect(panel.getByText('Knockout stage starts in February', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Knockout', exact: true })).toHaveCount(0);
});

test('table fits every width, full table scrolls under a sticky header, and help works with keyboard', async ({ page }, testInfo) => {
  await setup(page); await page.goto('/football');
  const panel = page.locator('.football-league-tables');
  await expect(panel.locator('tbody tr')).toHaveCount(9);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await panel.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await panel.locator('.football-table-scroll').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    const heights = await panel.locator('tbody tr').evaluateAll(rows => rows.map(row => row.getBoundingClientRect().height));
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath(`league-table-${width}.png`), fullPage: true, animations: 'disabled' });
    await panel.screenshot({ path: testInfo.outputPath(`league-table-panel-${width}.png`), animations: 'disabled' });
    for (const label of ['P: Played', 'Form: Last 5 matches. W = Won, D = Draw, L = Lost. Newest on the right.']) {
      const icon = panel.getByRole('button', { name: label, exact: true });
      await icon.hover();
      const tooltip = page.getByRole('tooltip');
      await expect(tooltip).toBeVisible();
      await expect.poll(async () => {
        const anchor = (await icon.boundingBox())!, box = (await tooltip.boundingBox())!;
        return Math.min(Math.abs(box.y - anchor.y - anchor.height), Math.abs(anchor.y - box.y - box.height));
      }).toBeLessThanOrEqual(9);
      const box = (await tooltip.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(11);
      expect(box.x + box.width).toBeLessThanOrEqual(width - 11);
      if (label === 'P: Played') await page.screenshot({ path: testInfo.outputPath(`hover-tooltip-${width}.png`), animations: 'disabled' });
      await page.mouse.move(0, 0);
      await expect(tooltip).toHaveCount(0);
    }
  }
  await expect(panel.getByRole('button', { name: 'More stats', exact: true })).toBeHidden();
  await expect(panel.locator('thead .football-stat-extra').first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(panel.locator('thead .football-stat-extra').first()).toBeHidden();
  await panel.getByRole('button', { name: 'More stats', exact: true }).click();
  await expect(panel.locator('thead .football-stat-extra').first()).toBeVisible();
  await panel.getByRole('button', { name: 'Fewer stats', exact: true }).click();
  const playedHelp = panel.getByRole('button', { name: 'P: Played', exact: true });
  await playedHelp.focus();
  await expect(page.getByRole('tooltip').filter({ hasText: /^Played$/ })).toBeVisible();
  await expect.poll(async () => {
    const tipBox = await page.getByRole('tooltip').filter({ hasText: /^Played$/ }).boundingBox();
    const iconBox = await playedHelp.boundingBox();
    return Math.min(Math.abs(tipBox!.y - iconBox!.y - iconBox!.height), Math.abs(iconBox!.y - tipBox!.y - tipBox!.height));
  }).toBeLessThanOrEqual(9);
  await page.screenshot({ path: testInfo.outputPath('anchored-tooltip.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Show full table (20 teams)', exact: true }).click();
  await expect(panel.locator('tbody tr')).toHaveCount(20);
  const sticky = await panel.locator('.football-table-scroll').evaluate(element => { element.scrollTop = 300; return { header: element.querySelector('thead th')!.getBoundingClientRect().top, region: element.getBoundingClientRect().top }; });
  expect(Math.abs(sticky.header - sticky.region)).toBeLessThanOrEqual(2);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await panel.locator('*').evaluateAll(elements => elements.filter(element => getComputedStyle(element).animationName !== 'none').length)).toBe(0);
});

test('loading, empty, error and retry states are readable and do not block other sections', async ({ page }) => {
  await setup(page);
  let mode = 'loading', release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/football/standings**', async route => {
    if (mode === 'loading') await wait;
    if (mode === 'empty') return route.fulfill({ json: { ...table('eng.1'), rows: [] } });
    if (mode === 'error') return route.fulfill({ status: 502, json: { error: 'Offline' } });
    return route.fulfill({ json: table('eng.1') });
  });
  await page.goto('/football');
  const panel = page.locator('.football-league-tables');
  await expect(panel.getByRole('status', { name: 'Loading league table' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit my teams', exact: true })).toBeEnabled();
  mode = 'error'; release();
  await expect(panel.getByText("Couldn't load the table. Try again", { exact: true })).toBeVisible();
  mode = 'empty'; await panel.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(panel.getByText('Table not available yet', { exact: true })).toBeVisible();
  await expect(panel.getByText(/between seasons/)).toBeVisible();
  mode = 'ready'; await panel.getByRole('button', { name: 'Refresh table', exact: false }).click();
  await expect(panel.locator('tbody tr')).toHaveCount(9);
});

test('knockout bracket snaps to the current round and opens team details', async ({ page }, testInfo) => {
  await setup(page);
  const knockout = table('uefa.champions');
  knockout.knockoutStarted = true; knockout.currentRound = 'quarter';
  knockout.rounds = ['Playoffs', 'Round of 16', 'Quarter-finals', 'Semi-finals', 'Final'].map((name, index) => ({ id: ['playoffs', 'round16', 'quarter', 'semi', 'final'][index], name, ties: Array.from({ length: [8, 8, 4, 2, 1][index] }, (_, tie) => ({ id: `${index}:${tie}`, label: index < 2 ? 'Total over both legs' : 'Match not set yet', teams: tie === 0 && index < 3 ? [{ team: club('382', 'Manchester City', 'uefa.champions'), shortName: 'Man City', score: index < 2 ? '3' : undefined }, { team: club('83', 'Barcelona', 'uefa.champions'), shortName: 'Barcelona', score: index < 2 ? '1' : undefined }] : [{ shortName: 'TBD' }, { shortName: 'TBD' }] })) }));
  await page.route('**/api/football/standings?league=uefa.champions', route => route.fulfill({ json: knockout }));
  await page.goto('/football');
  const panel = page.locator('.football-league-tables');
  await page.getByRole('tab', { name: 'Champions League', exact: true }).click();
  await panel.getByRole('button', { name: 'Knockout', exact: true }).click();
  const current = panel.locator('[data-round="quarter"]');
  await expect(current.getByText('Current round', { exact: true })).toBeVisible();
  const offset = await panel.locator('.football-bracket-scroll').evaluate(element => element.querySelector('[data-round="quarter"]')!.getBoundingClientRect().left - element.getBoundingClientRect().left);
  if (testInfo.project.name === 'mobile-chrome') expect(Math.abs(offset)).toBeLessThanOrEqual(2);
  else expect(offset).toBeGreaterThanOrEqual(0);
  await current.getByRole('button', { name: /Man City/ }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Manchester City', exact: true })).toBeVisible();
  await page.getByRole('dialog').press('Escape');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath('knockout-bracket.png'), fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Unfavorite UEFA Champions League', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Premier League', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByRole('button', { name: 'More stats', exact: true })).toBeVisible();
});

test('refresh moves rows with a temporary direction indicator and keeps the old table on error', async ({ page }) => {
  await setup(page);
  let refreshed = false, fail = false;
  await page.route('**/api/football/standings**', route => {
    if (fail) return route.fulfill({ status: 502, json: { error: 'Offline' } });
    const payload = table('eng.1');
    if (refreshed) { [payload.rows[0], payload.rows[1]] = [payload.rows[1], payload.rows[0]]; payload.rows.forEach((row, index) => { row.position = index + 1; }); payload.fetchedAt = '2026-10-12T08:00Z'; }
    return route.fulfill({ json: payload });
  });
  await page.goto('/football'); const panel = page.locator('.football-league-tables');
  await expect(panel.locator('tbody tr').first()).toContainText('Newcastle');
  refreshed = true; await panel.getByRole('button', { name: 'Refresh table', exact: false }).click();
  await expect(panel.locator('tbody tr').first()).toContainText('Team 2');
  await expect(panel.locator('tbody tr').first().locator('.football-position-change')).toHaveText('▲');
  await expect(panel.locator('tbody tr').nth(1).locator('.football-position-change')).toHaveText('▼');
  await page.clock.runFor(4600);
  await expect(panel.locator('.football-position-change').first()).toHaveText('');
  fail = true; await panel.getByRole('button', { name: 'Refresh table', exact: false }).click();
  await expect(panel.getByText("Couldn't update the table. Showing the last saved table.", { exact: true })).toBeVisible();
  await expect(panel.locator('tbody tr')).toHaveCount(9);
});

test('global refresh animates concurrent requests and saving, then stops after completion or failure', async ({ page }) => {
  await setup(page); await page.goto('/football');
  const panel = page.locator('.football-league-tables');
  await expect(panel.locator('tbody tr')).toHaveCount(9);
  const progress = page.getByRole('progressbar', { name: 'Loading data' });
  await expect(progress).toHaveCount(0);
  let releaseMatches!: () => void, releaseTable!: () => void;
  const matchesWait = new Promise<void>(resolve => { releaseMatches = resolve; });
  const tableWait = new Promise<void>(resolve => { releaseTable = resolve; });
  await page.route('**/api/football', async route => { await matchesWait; await route.fallback(); });
  await page.route('**/api/football/standings**', async route => { await tableWait; await route.abort('failed'); });
  await page.getByRole('button', { name: '↻ Refresh', exact: true }).click();
  await expect(progress).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Refresh table', exact: true })).toHaveAttribute('aria-busy', 'true');
  expect(await progress.locator('span').evaluate(element => getComputedStyle(element).animationName)).toBe('loading-progress');
  expect(await panel.locator('.loading-spinner').evaluate(element => getComputedStyle(element).animationName)).toBe('loading-spin');
  releaseMatches();
  await expect(page.getByRole('button', { name: '↻ Refresh', exact: true })).toBeEnabled();
  await expect(progress).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await progress.locator('span').evaluate(element => getComputedStyle(element).animationName)).toBe('none');
  releaseTable();
  await expect(progress).toHaveCount(0);
  await expect(panel.getByText("Couldn't update the table. Showing the last saved table.", { exact: true })).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let releaseSave!: () => void;
  const saveWait = new Promise<void>(resolve => { releaseSave = resolve; });
  await page.route('**/api/storage/batch', async route => { await saveWait; await route.fallback(); });
  await page.getByRole('button', { name: 'Unfavorite Manchester City', exact: true }).click();
  await expect(page.locator('.global-storage-status')).toContainText('Saving…');
  await expect(page.locator('.global-storage-status .loading-spinner')).toBeVisible();
  await expect(progress).toBeVisible();
  releaseSave();
  await expect(page.locator('.global-storage-status')).toContainText('Saved locally');
  await expect(page.locator('.global-storage-status .loading-spinner')).toHaveCount(0);
  await expect(progress).toHaveCount(0);
});

test('shared loading feedback also works on F1 and the home dashboard', async ({ page }) => {
  await setup(page);
  for (const path of ['/f1/drivers', '/']) {
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/f1/**', async route => {
      await waiting;
      const calendar = new URL(route.request().url()).pathname.endsWith('/calendar');
      await route.fulfill({ json: { MRData: calendar ? { RaceTable: { season: '2026', Races: [] } } : { StandingsTable: { season: '2026', StandingsLists: [] } } }, headers: { 'X-F1-Fetched-At': date } });
    });
    await page.goto(path);
    const progress = page.getByRole('progressbar', { name: 'Loading data' });
    await expect(progress).toBeVisible();
    const loading = page.locator(path === '/' ? '.dashboard-f1-status .loading-spinner' : '.f1-page .loading-spinner').first();
    await expect(loading).toBeVisible();
    expect(await loading.evaluate(element => getComputedStyle(element).animationName)).toBe('loading-spin');
    expect(await loading.evaluate(element => ({ width: (element as HTMLElement).offsetWidth, height: (element as HTMLElement).offsetHeight }))).toEqual({ width: 14, height: 14 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await loading.evaluate(element => getComputedStyle(element).animationName)).toBe('none');
    release();
    await expect(progress).toHaveCount(0);
    await expect(loading).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
});
