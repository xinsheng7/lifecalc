import { expect, test } from './football-test';
import type { Page } from '@playwright/test';
import { LIFECALC_BACKUP_VERSION } from '../../src/utils/backup';
import { readFile } from 'node:fs/promises';
import { FOOTBALL_COMPETITIONS } from '../../src/data/footballCompetitions';
import { DEFAULT_FAVORITE_TEAMS, FOOTBALL_TEAMS_KEY, FOOTBALL_COMPETITIONS_KEY } from '../../src/state/footballFavorites';
import type { FootballMatch, FootballSnapshot } from '../../src/types/football';

const now = Date.parse('2026-10-12T10:00Z');
const match = (id: string, competition: string, home: string, away: string, date: string, state: FootballMatch['state'] = 'pre'): FootballMatch => ({
  id: `${competition}:${id}`, competition, date, state, verification: 'reported', timeConfirmed: true, status: state === 'post' ? 'Full-time' : 'Upcoming',
  home: { id: home, name: home === '86' ? 'Real Madrid' : home === '83' ? 'Barcelona' : 'Other home', ...(state === 'pre' ? {} : { score: '1' }) },
  away: { id: away, name: away === '86' ? 'Real Madrid' : away === '83' ? 'Barcelona' : 'Other away', ...(state === 'pre' ? {} : { score: '0' }) },
});
const fixtures = [
  match('live', 'uefa.europa', '86', '10', '2026-10-12T09:00Z', 'in'),
  match('today', 'esp.1', '83', '10', '2026-10-12T12:00Z'),
  match('clasico', 'esp.1', '86', '83', '2026-10-13T12:00Z'),
  match('ucl', 'uefa.champions', '10', '86', '2026-10-15T12:00Z'),
  match('league', 'eng.1', '10', '11', '2026-10-13T10:00Z'),
  match('other', 'ita.1', '10', '11', '2026-10-13T11:00Z'),
  match('done', 'esp.1', '86', '10', '2026-10-12T01:00Z', 'post'),
];
const payload: FootballSnapshot = { source: 'ESPN', checkedAt: new Date(now).toISOString(), windowStart: '2026-10-04T16:00Z', windowEnd: '2026-11-11T16:00Z', competitions: FOOTBALL_COMPETITIONS.map(competition => ({ id: competition.id, fetchedAt: new Date(now).toISOString(), cached: false, stale: false, validation: 'passed', matches: fixtures.filter(item => item.competition === competition.id) })) };

async function setup(page: Page, entries: Record<string, string | null> = {}, waitForRead?: Promise<void>) {
  const writes: string[] = [];
  await page.clock.install({ time: now });
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  // All storage reads/writes are intercepted: never touch the user's database.
  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: Object.keys(entries).length } });
    if (path.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, value] of Object.entries(changes)) { entries[key] = value.value; writes.push(key); }
      return route.fulfill({ json: { saved: true } });
    }
    if (waitForRead) await waitForRead;
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.route('**/api/football', route => route.fulfill({ json: payload }));
  await page.route('**/api/football/teams', route => route.fulfill({ json: { source: 'ESPN', fetchedAt: new Date(now).toISOString(), stale: false, unavailableCompetitions: [], teams: [...DEFAULT_FAVORITE_TEAMS, { id: '85', name: 'Atlético Madrid', competitions: ['esp.1', 'uefa.champions'] }] } }));
  return writes;
}

test('favorites span competitions, deduplicate, prioritize and keep results separate', async ({ page }) => {
  await setup(page); await page.goto('/football');
  const panel = page.locator('.football-my-matches');
  await expect(panel.locator('.football-match')).toHaveCount(2);
  await expect(page.locator('.football-page > section > .football-section-heading h2, .football-page > .football-my-matches h2')).toHaveText(["Today's matches", 'My Teams', 'My Matches', 'My Players', 'Leagues I follow', 'League tables']);
  await expect(panel.getByRole('button', { name: /Open Real Madrid vs Barcelona/ })).toHaveCount(1);
  await expect(page.locator('.football-today-highlights .football-match').first()).toContainText('UEFA Europa League');
  await page.getByRole('button', { name: 'View all My Matches', exact: true }).click();
  await expect(page.getByRole('dialog').locator('.football-match').nth(3)).toContainText('UEFA Champions League');
  await page.getByRole('dialog').press('Escape');
  await page.getByRole('button', { name: 'All Matches', exact: true }).click();
  await expect(page.getByRole('dialog').locator('.football-match')).toHaveCount(7);
  await page.getByRole('dialog').press('Escape');
  await page.getByText('More leagues', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Explore Serie A', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open Real Madrid fixtures', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('UEFA Europa League');
  await expect(page.getByRole('dialog')).toContainText('Recent results');
  await page.getByRole('dialog').press('Escape');
  await expect(page.getByRole('button', { name: 'Open Real Madrid fixtures', exact: true })).toBeFocused();
});

test('team details put recent results first', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await setup(page); await page.goto('/football');
  const opener = page.getByRole('button', { name: 'Open Real Madrid fixtures', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveText(['Recent results', 'Fixtures & status']);
  await expect(dialog.getByRole('region', { name: 'Recent results' }).locator('.football-match')).toHaveCount(1);
  for (const theme of ['dark', 'light']) {
    await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      const geometry = await dialog.evaluate(element => {
        const groups = [...element.querySelectorAll('.football-match-group')];
        return { count: groups.length, tops: groups.map(group => group.getBoundingClientRect().top), offsets: groups.flatMap(group => {
          const header = group.querySelector('.football-section-heading')!;
          const outer = header.getBoundingClientRect();
          return [...header.children].map(child => { const inner = child.getBoundingClientRect(); return Math.abs(inner.top + inner.height / 2 - outer.top - outer.height / 2); });
        }) };
      });
      expect(geometry.count).toBe(2);
      expect(geometry.tops[0]).toBeLessThan(geometry.tops[1]);
      expect(geometry.offsets).toHaveLength(4);
      for (const offset of geometry.offsets) expect(offset).toBeLessThanOrEqual(1);
      expect(await dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
      if (width === 390 || width === 1440) await dialog.screenshot({ path: `tmp/football-team-results-first-${testInfo.project.name}-${width}-${theme}.png` });
    }
  }
  await dialog.press('Escape');
  await expect(opener).toBeFocused();
});

test('search, add, reorder, remove and independently save competitions after reload', async ({ page }) => {
  const entries: Record<string, string | null> = {};
  const writes = await setup(page, entries); await page.goto('/football');
  await expect(page.getByRole('button', { name: 'Edit my teams' })).toBeEnabled();
  expect(writes).toEqual([]); // Initial defaults are never written over saved data.
  await page.getByRole('button', { name: 'Edit my teams' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Close details' })).toBeFocused();
  await dialog.getByLabel('Find a team').fill('Madrid');
  await expect(dialog.locator('.football-search-team')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Favorite Atlético Madrid', exact: true }).click();
  await expect(dialog.locator('.football-managed-team')).toHaveCount(3);
  await dialog.getByRole('button', { name: 'Move FC Barcelona up', exact: true }).click();
  await expect(dialog.locator('.football-managed-team > strong')).toHaveText(['FC Barcelona', 'Real Madrid', 'Atlético Madrid']);
  await dialog.locator('.football-team-management-list').getByRole('button', { name: 'Unfavorite Real Madrid', exact: true }).click();
  await dialog.press('Escape');
  await page.getByRole('button', { name: 'Unfavorite Premier League', exact: true }).click();
  await expect.poll(() => JSON.parse(entries[FOOTBALL_TEAMS_KEY] ?? '[]').map((team: { id: string }) => team.id)).toEqual(['83', '85']);
  await expect.poll(() => JSON.parse(entries[FOOTBALL_COMPETITIONS_KEY] ?? '[]')).toEqual(['esp.1', 'uefa.champions']);
  await page.reload();
  await expect(page.locator('.football-team-identity strong')).toHaveText(['FC Barcelona', 'Atlético Madrid']);
  await page.getByText('More leagues', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Favorite Premier League', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Unfavorite FC Barcelona', exact: true }).click();
  await page.getByRole('button', { name: 'Unfavorite Atlético Madrid', exact: true }).click();
  await expect.poll(() => entries[FOOTBALL_TEAMS_KEY]).toBe('[]');
  await page.reload();
  await expect(page.getByText('No favorite teams yet.', { exact: false })).toBeVisible();
  await expect(page.locator('.football-my-team')).toHaveCount(0);
});

test('delayed existing empty preferences are never replaced by defaults', async ({ page }) => {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const writes = await setup(page, { [FOOTBALL_TEAMS_KEY]: '[]', [FOOTBALL_COMPETITIONS_KEY]: '[]' }, wait);
  await page.goto('/football');
  await expect(page.getByRole('button', { name: 'Edit my teams' })).toBeDisabled();
  release(); await expect(page.getByRole('button', { name: 'Edit my teams' })).toBeEnabled();
  await expect(page.locator('.football-my-team')).toHaveCount(0);
  await expect(page.getByText('No leagues followed yet.', { exact: false })).toBeVisible();
  expect(writes).toEqual([]);
});

test('backup export/import retains favorites and old backups leave them unchanged', async ({ page }) => {
  const entries: Record<string, string | null> = { [FOOTBALL_TEAMS_KEY]: JSON.stringify([DEFAULT_FAVORITE_TEAMS[1]]), [FOOTBALL_COMPETITIONS_KEY]: '[]' };
  await setup(page, entries);
  await page.route('**/api/f1/**', route => route.fulfill({ status: 502, json: { error: 'Unavailable' } }));
  await page.goto('/');
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), FOOTBALL_TEAMS_KEY)).toBe(entries[FOOTBALL_TEAMS_KEY]);
  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export data', exact: true }).click();
  const download = await pendingDownload;
  const backup = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(backup.schemaVersion).toBe(LIFECALC_BACKUP_VERSION);
  expect(backup[FOOTBALL_TEAMS_KEY].map((team: { id: string }) => team.id)).toEqual(['83']);
  expect(backup[FOOTBALL_COMPETITIONS_KEY]).toEqual([]);
  page.on('dialog', dialog => dialog.accept());
  backup[FOOTBALL_TEAMS_KEY] = [];
  await page.locator('input[type="file"]').setInputFiles({ name: 'football.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByText('Imported football.json.', { exact: true })).toBeVisible();
  expect(entries[FOOTBALL_TEAMS_KEY]).toBe('[]');
  backup.schemaVersion = 9; delete backup[FOOTBALL_TEAMS_KEY]; delete backup[FOOTBALL_COMPETITIONS_KEY];
  await page.locator('input[type="file"]').setInputFiles({ name: 'older-football.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByText('Imported older-football.json.', { exact: true })).toBeVisible();
  expect(entries[FOOTBALL_TEAMS_KEY]).toBe('[]'); expect(entries[FOOTBALL_COMPETITIONS_KEY]).toBe('[]');
});

test('management layout, keyboard and unavailable search work at every required width', async ({ page }, testInfo) => {
  await setup(page);
  await page.route('**/api/football/teams', route => route.fulfill({ status: 502, json: { error: 'Offline' } }));
  await page.goto('/football');
  await page.getByRole('button', { name: 'Edit my teams' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Team search could not update.', { exact: false })).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await expect(dialog.getByRole('button', { name: 'Move FC Barcelona up' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`favorites-manager-${width}.png`), fullPage: true });
  }
  await dialog.getByLabel('Find a team').fill('no-matching-team');
  await expect(dialog.getByText('No matching teams', { exact: false })).toBeVisible();
  await dialog.press('Escape');
  await expect(page.getByRole('button', { name: 'Edit my teams' })).toBeFocused();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.locator('.football-my-team, .football-competition-wrap').evaluateAll(elements => elements.filter(element => element.scrollWidth > element.clientWidth + 1).length)).toBe(0);
  }
});

test('13 team fixtures and 124 competition fixtures stay in bounded previews with full access', async ({ page }) => {
  await setup(page);
  const bulk = [...Array.from({ length: 13 }, (_, index) => match(`team-${index}`, 'esp.1', '86', '83', new Date(now + (index + 1) * 86400_000).toISOString())),
    ...Array.from({ length: 124 }, (_, index) => match(`other-${index}`, 'eng.1', '10', '11', new Date(now + (index + 1) * 3600_000).toISOString()))];
  await page.route('**/api/football', route => route.fulfill({ json: { ...payload, competitions: payload.competitions.map(item => ({ ...item, matches: bulk.filter(match => match.competition === item.id) })) } }));
  await page.goto('/football');
  await expect(page.locator('.football-my-matches .football-match')).toHaveCount(3);
  await expect(page.getByRole('region', { name: 'Matches from my leagues', exact: true }).locator('.football-match')).toHaveCount(3);
  expect(await page.locator('.football-explore').getAttribute('open')).toBeNull();
  const competitionY = (await page.getByRole('heading', { name: 'Leagues I follow', exact: true }).boundingBox())!.y;
  expect(competitionY).toBeLessThan((await page.getByRole('heading', { name: 'Matches from my leagues', exact: true }).boundingBox())!.y);
  await page.getByRole('button', { name: 'View all My Matches', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Show all 13 matches', exact: true }).click();
  await expect(dialog.locator('.football-match')).toHaveCount(13);
  await dialog.press('Escape');
  await expect(page.getByRole('button', { name: 'View all My Matches', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'View all Matches from my leagues', exact: true }).click();
  await dialog.getByRole('button', { name: 'Show all 124 matches', exact: true }).click();
  await expect(dialog.locator('.football-match')).toHaveCount(124);
  await dialog.press('Escape');
  await expect(page.locator('.football-my-matches .football-match')).toHaveCount(3);
});

test('passed cached kickoff remains unverified until the provider reports a completed result', async ({ page }) => {
  await setup(page);
  const past = match('past', 'esp.1', '86', '83', '2026-10-12T08:00Z');
  let completed = false;
  await page.route('**/api/football', route => route.fulfill({ json: { ...payload, competitions: payload.competitions.map(item => ({ ...item, cached: !completed, matches: item.id === 'esp.1' ? [{ ...past, state: completed ? 'post' : 'pre', home: { ...past.home, ...(completed ? { score: '2' } : {}) }, away: { ...past.away, ...(completed ? { score: '1' } : {}) }, status: completed ? 'Full-time' : 'Upcoming' }] : [] })) } }));
  await page.goto('/football');
  const preview = page.locator('.football-today-highlights');
  await expect(preview.locator('.football-match')).toContainText('Status unverified');
  await expect(preview.locator('.football-match')).toContainText('Unverified');
  await expect(page.locator('.football-status-live')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Recent results', exact: true }).locator('.football-match')).toHaveCount(0);
  completed = true;
  await page.getByRole('button', { name: '↻ Refresh', exact: true }).click();
  await expect(page.locator('.football-my-matches .football-match')).toHaveCount(0);
  await expect(page.locator('.football-today-highlights .football-match')).toContainText('Won');
  await expect(page.getByRole('region', { name: 'Recent results', exact: true }).locator('.football-match-freshness')).toHaveCount(0);
});

test('final polish clarifies favorite highlights, home-away order, seasons and daily result priority', async ({ page }, testInfo) => {
  await setup(page);
  const polishMatches = [
    match('earlier-overall', 'eng.1', '10', '11', '2026-10-13T12:00Z'),
    match('favorite-next', 'uefa.champions', '10', '86', '2026-10-14T12:00Z'),
    match('favorite-result', 'esp.1', '86', '11', '2026-10-12T01:00Z', 'post'),
    match('other-result', 'eng.1', '10', '11', '2026-10-12T08:00Z', 'post'),
    match('old-favorite', 'esp.1', '83', '11', '2026-10-08T08:00Z', 'post'),
  ];
  await page.route('**/api/football', route => route.fulfill({ json: { ...payload, competitions: payload.competitions.map(item => ({ ...item, cached: true, edition: `2026-27 ${item.id === 'eng.1' ? 'English Premier League' : 'UEFA Champions League'}`, matches: polishMatches.filter(match => match.competition === item.id) })) } }));
  await page.goto('/football');
  await expect(page.locator('.football-today-highlights .football-match').first()).toContainText('Real Madrid');
  await expect(page.locator('.football-today-highlights .football-match')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Open Real Madrid fixtures', exact: true })).not.toContainText('Other home vs Real Madrid');
  await expect(page.locator('.football-match-freshness')).toHaveCount(0); // Fresh caches keep header provenance without repetitive card text.
  await expect(page.locator('.football-competition-wrap')).not.toContainText(['2026-27']);
  await expect(page.getByRole('button', { name: 'Explore Premier League', exact: true })).not.toContainText('2026-27 English Premier League');
  await expect(page.locator('[data-league-id="eng.1"]')).toContainText('Next: Tomorrow 8:00 pm');
  const results = page.getByRole('region', { name: 'Recent results', exact: true });
  await expect(results.locator('.football-match')).toHaveCount(1);
  await expect(results.locator('.football-match')).toContainText('Barcelona');
  await page.locator('.football-today-highlights .football-match').first().click();
  await expect(page.getByRole('dialog')).toContainText('Cached · checked'); // Full provenance remains available on demand.
  await page.getByRole('dialog').press('Escape');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.locator('.football-my-team, .football-competition-wrap, .football-match').evaluateAll(elements => elements.filter(element => element.scrollWidth > element.clientWidth + 1).length)).toBe(0);
    await page.screenshot({ path: testInfo.outputPath(`football-polish-${width}.png`), fullPage: true });
  }
});
