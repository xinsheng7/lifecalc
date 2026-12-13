import { expect, test } from '@playwright/test';
import type { NbaGame, NbaSnapshot } from '../../src/types/nba';
import type { NbaStandingsSnapshot, NbaStandingsView } from '../../src/types/nbaStandings';

const now = Date.parse('2026-10-22T02:00:00Z');
const game: NbaGame = { id: 'nba-next', date: '2026-10-22T17:30:00Z', timeConfirmed: true, home: { id: '13', name: 'Los Angeles Lakers', abbreviation: 'LAL' }, away: { id: '25', name: 'Oklahoma City Thunder', abbreviation: 'OKC' }, state: 'pre', status: 'Scheduled', statusCode: 'STATUS_SCHEDULED', venue: 'Test arena', url: 'https://www.espn.com/nba/game/_/gameId/1' };
const live: NbaGame = { ...game, id: 'nba-live', date: '2026-10-22T01:00:00Z', state: 'in', status: '8:12 - 3rd', statusCode: 'STATUS_IN_PROGRESS', home: { ...game.home, score: 82 }, away: { ...game.away, score: 76 } };
const final: NbaGame = { ...game, id: 'nba-final', date: '2026-10-21T01:00:00Z', state: 'post', status: 'Final', statusCode: 'STATUS_FINAL', home: { id: '20', name: 'Philadelphia 76ers', abbreviation: 'PHI', score: 121, winner: true, leaders: { points: [{ id: 'home-points', name: 'Home Points Leader with a Long Full Name', value: 36 }], rebounds: [{ id: 'home-rebounds', name: 'Home Rebounds Leader', value: 14 }], assists: [] } }, away: { id: '16', name: 'Minnesota Timberwolves', abbreviation: 'MIN', score: 115, leaders: { points: [{ id: 'away-points', name: 'Away Points Leader', value: 33 }], rebounds: [{ id: 'away-rebounds', name: 'Away Rebounds Leader', value: 12 }], assists: [{ id: 'away-assists-1', name: 'First Assist Leader', value: 9 }, { id: 'away-assists-2', name: 'Second Assist Leader', value: 9 }] } } };
const spurs: NbaGame = { ...game, id: 'nba-spurs', date: '2026-10-24T02:00:00Z', home: { id: '24', name: 'San Antonio Spurs', abbreviation: 'SA' }, away: { id: '16', name: 'Minnesota Timberwolves', abbreviation: 'MIN' } };
function snapshot(games = [game, live, final, spurs]): NbaSnapshot { return { version: 1, source: 'ESPN', fetchedAt: new Date(now).toISOString(), refreshAt: new Date(now + 60_000).toISOString(), windowStart: '2026-10-14T16:00Z', windowEnd: '2026-11-21T16:00Z', cached: false, games }; }

function standingsFixture(view: NbaStandingsView): NbaStandingsSnapshot {
  const rows = Array.from({ length: 30 }, (_, index) => {
    const id = String(index + 1), isFavorite = id === '20';
    return { team: { id, name: isFavorite ? 'Philadelphia 76ers' : id === '25' ? 'Oklahoma City Thunder' : id === '16' ? 'Minnesota Timberwolves' : `Team ${id}`, abbreviation: isFavorite ? 'PHI' : id === '25' ? 'OKC' : id === '16' ? 'MIN' : `T${id}` }, stats: { wins: view === 'cup' ? '0' : '3', losses: view === 'cup' ? '0' : '1', winpercent: '.750', gamesbehind: '0.5', home: '2-1', road: '1-0', vsdiv: '1-0', vsconf: '3-1', avgpointsfor: '110.0', avgpointsagainst: '107.0', differential: '+3.0', streak: 'L1', lasttengames: '3-1', pointsfor: '440', pointsagainst: '428', pointdifferential: '+12' } };
  });
  const groups = view === 'league' ? [{ name: 'League', rows }] : view === 'conference' ? [{ name: 'Eastern Conference', rows: rows.slice(0, 15) }, { name: 'Western Conference', rows: rows.slice(15) }] : Array.from({ length: 6 }, (_, index) => ({ name: `Group ${index % 3 + 1}`, conference: index < 3 ? 'East' : 'West', rows: rows.slice(index * 5, (index + 1) * 5) }));
  return { version: 1, source: 'ESPN', view, season: '2026-27', seasonYear: 2027, fetchedAt: new Date(now).toISOString(), refreshAt: new Date(now + 300_000).toISOString(), groups, cached: false };
}

test('NBA header refresh uses the compact football style and keeps its loading state', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let calls = 0;
  await page.route('**/api/nba', async route => {
    calls++;
    if (calls > 1) await gate;
    await route.fulfill({ json: snapshot() });
  });
  await page.goto('/nba');
  const refresh = page.getByRole('button', { name: 'Refresh NBA data' });
  await expect(refresh).toBeEnabled();
  await expect(refresh).toHaveText('↻ Refresh');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await refresh.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await refresh.click();
  const loading = page.getByRole('button', { name: 'Refreshing NBA data' });
  await expect(loading).toBeDisabled();
  await expect(loading).toContainText('Refreshing…');
  release();
  await expect(refresh).toBeEnabled();
});

test('schedule and standings tabs preserve selections and work at every width', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot() }));
  await page.route('**/api/nba/standings?*', route => { calls++; return route.fulfill({ json: standingsFixture(new URL(route.request().url()).searchParams.get('view') as NbaStandingsView) }); });
  await page.goto('/nba');
  const schedule = page.getByRole('tab', { name: 'Team schedules' });
  const standings = page.getByRole('tab', { name: 'NBA standings' });
  await expect(schedule).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Team schedules' })).toBeVisible();
  expect(calls).toBe(0);
  await page.getByRole('button', { name: /^Results/ }).click();
  await page.getByRole('combobox', { name: 'Time range' }).selectOption('30');
  await schedule.focus();
  await schedule.press('ArrowRight');
  await expect(standings).toBeFocused();
  await expect(standings).toHaveAttribute('aria-selected', 'true');
  const panel = page.locator('#nba-standings-panel');
  await expect(panel.getByRole('table')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'Team schedules' })).toBeHidden();
  await panel.getByRole('button', { name: 'Division', exact: true }).click();
  await expect(panel.getByRole('table')).toHaveCount(6);
  await standings.focus();
  await standings.press('Home');
  await expect(schedule).toBeFocused();
  await expect(page.getByRole('combobox', { name: 'Time range' })).toHaveValue('30');
  await expect(page.getByRole('button', { name: /^Results/ })).toHaveAttribute('aria-pressed', 'true');
  await standings.click();
  await expect(panel.getByRole('button', { name: 'Division', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.getByRole('table')).toHaveCount(6);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const bounds = await Promise.all([schedule.boundingBox(), standings.boundingBox()]);
    expect(bounds[0]!.x + bounds[0]!.width).toBeLessThanOrEqual(bounds[1]!.x);
    expect(Math.abs(bounds[0]!.y - bounds[1]!.y)).toBeLessThan(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await schedule.click();
    await expect(page.getByRole('combobox', { name: 'Time range' })).toHaveValue('30');
    await standings.click();
    await expect(panel.getByRole('table')).toHaveCount(6);
  }
});

test('current standings offer all four views and keep team names visible at every width', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot() }));
  await page.route('**/api/nba/standings?*', route => { calls++; return route.fulfill({ json: standingsFixture(new URL(route.request().url()).searchParams.get('view') as NbaStandingsView) }); });
  await page.goto('/nba');
  expect(calls).toBe(0);
  await page.getByRole('tab', { name: 'NBA standings' }).click();
  const panel = page.locator('#nba-standings-panel');
  await expect(panel.getByRole('table')).toHaveCount(2);
  await expect(panel.locator('tbody tr')).toHaveCount(30);
  await expect(panel.getByRole('columnheader', { name: 'L10' }).first()).toBeVisible();
  await expect(panel.getByLabel('Favorite team')).toHaveCount(1);
  for (const [label, count] of [['League', 1], ['Division', 6], ['NBA Cup', 6], ['Conference', 2]] as const) {
    await panel.getByRole('button', { name: label, exact: true }).click();
    await expect(panel.getByRole('table')).toHaveCount(count);
    await expect(panel.locator('tbody tr')).toHaveCount(30);
    if (label === 'NBA Cup') {
      await expect(panel).toContainText('No group games reported yet.');
      await expect(panel.getByRole('button', { name: 'Sort by Cup group points scored' }).first()).toBeVisible();
      await expect(panel.locator('.nba-standing-position').first()).toHaveText('—');
    }
  }
  expect(calls).toBe(4);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    if (width < 1024) {
      const region = panel.getByRole('region', { name: 'Eastern Conference standings columns' });
      await region.evaluate(element => { element.scrollLeft = 400; });
      const positions = await region.evaluate(element => ({ scrolled: element.scrollLeft, region: element.getBoundingClientRect().left, team: element.querySelector('tbody th')!.getBoundingClientRect().left }));
      expect(positions.scrolled).toBeGreaterThan(0);
      expect(Math.abs(positions.region - positions.team)).toBeLessThan(3);
    }
  }
  await panel.getByText('Statistics glossary').click();
  await expect(panel).toContainText('Record in last 10 games');
  await page.getByRole('tab', { name: 'Team schedules' }).click();
  await expect(page.getByRole('heading', { name: 'Team schedules' })).toBeVisible();
});

test('standings switch between full names and accessible abbreviations based on available space', async ({ page }) => {
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot() }));
  await page.route('**/api/nba/standings?*', route => route.fulfill({ json: standingsFixture(new URL(route.request().url()).searchParams.get('view') as NbaStandingsView) }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'NBA standings' }).click();
  const panel = page.locator('#nba-standings-panel');
  const thunder = panel.getByRole('rowheader', { name: /Oklahoma City Thunder/ });
  await expect(thunder.locator('.nba-standing-full-name')).toBeVisible();
  await expect(thunder.locator('.nba-standing-abbreviation')).toBeHidden();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const abbreviated = await thunder.locator('.nba-standing-abbreviation').isVisible();
    expect(abbreviated).toBe(width !== 1440);
    if (abbreviated) {
      await expect(thunder.locator('.nba-standing-abbreviation')).toHaveText('OKC');
      await expect(thunder.locator('.nba-standing-abbreviation')).toHaveAttribute('aria-label', 'Oklahoma City Thunder');
      await expect(panel.getByRole('rowheader', { name: /Philadelphia 76ers/ }).locator('.nba-standing-abbreviation')).toHaveText('PHI');
    }
    expect(await panel.locator('tbody th').evaluateAll(cells => cells.every(cell => {
      const team = cell.querySelector('.nba-standing-team')!, name = cell.querySelector('.nba-standing-name')!;
      return name.getBoundingClientRect().right <= cell.getBoundingClientRect().right + 1 && name.getBoundingClientRect().height <= parseFloat(getComputedStyle(team).lineHeight) + 1;
    }))).toBe(true);
  }
  // A narrower content area at the same viewport (for example, an expanded sidebar)
  // must also use abbreviations.
  await page.locator('.nba-page').evaluate(element => { (element as HTMLElement).style.width = '850px'; });
  await expect(thunder.locator('.nba-standing-abbreviation')).toBeVisible();
  await expect(thunder.locator('.nba-standing-full-name')).toBeHidden();
});

test('standings sorting retains conference ranks and the sticky header tracks horizontal scrolling', async ({ page }) => {
  const data = standingsFixture('conference');
  data.groups[0].rows[0].stats.wins = '1';
  data.groups[0].rows[1].stats.wins = '4';
  data.groups[0].rows[2].stats.wins = '2';
  data.groups[0].rows[0].stats.streak = 'W4';
  data.groups[0].rows[0].stats.differential = '0.0';
  data.groups[0].rows[1].stats.streak = 'L3';
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot() }));
  await page.route('**/api/nba/standings?*', route => route.fulfill({ json: data }));
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'NBA standings' }).click();
  const panel = page.locator('#nba-standings-panel'), groups = panel.locator('.nba-standings-group');
  const east = groups.first(), region = east.locator('.nba-standings-scroll'), table = region.getByRole('table');
  await expect(groups).toHaveCount(2);
  await expect(east.locator('.nba-standings-group-heading')).toContainText('15 teams');
  await expect(panel).toContainText('Lines mark current positions 6 and 10, not qualification.');
  await expect(east.locator('tbody tr.nba-standing-boundary')).toHaveCount(2);
  await expect(east.locator('tbody tr.nba-standing-boundary').nth(0).locator('.nba-standing-position')).toHaveText('6');
  await expect(east.locator('tbody tr.nba-standing-boundary').nth(1).locator('.nba-standing-position')).toHaveText('10');
  await expect(table.locator('tbody tr').nth(0).getByText('W4')).toHaveClass('nba-standing-positive');
  await expect(table.locator('tbody tr').nth(1).getByText('L3')).toHaveClass('nba-standing-negative');
  await expect(table.locator('tbody tr').nth(0).getByText('0.0', { exact: true })).not.toHaveClass(/nba-standing-(positive|negative)/);
  await table.getByRole('button', { name: 'Sort by Wins' }).click();
  await expect(east.locator('tbody tr.nba-standing-boundary')).toHaveCount(0);
  await expect(table.getByRole('columnheader', { name: /Sort by Wins/ })).toHaveAttribute('aria-sort', 'descending');
  await expect(table.locator('tbody tr').first()).toContainText('Team 2');
  await expect(table.locator('tbody tr').first().locator('.nba-standing-position')).toHaveText('2');
  await region.evaluate(element => { element.scrollLeft = 0; });
  await page.evaluate(() => { const head = document.querySelector('.nba-standings-scroll thead')!; window.scrollTo({ top: window.scrollY + head.getBoundingClientRect().top + 220, behavior: 'instant' }); });
  const stickyHeader = east.locator('.nba-standings-mirror');
  await expect(stickyHeader).toBeVisible();
  await stickyHeader.getByRole('button', { name: 'Sort by Wins, descending' }).click();
  await expect(table.getByRole('columnheader', { name: /Sort by Wins/ })).toHaveAttribute('aria-sort', 'ascending');
  await expect(table.locator('tbody tr').first()).toContainText('Team 1');
  await stickyHeader.getByRole('button', { name: 'Sort by Wins, ascending' }).click();
  await expect(table.locator('tbody tr').first()).toContainText('Team 1');
  await expect(east.locator('tbody tr.nba-standing-boundary')).toHaveCount(2);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const sizes = await groups.locator('.nba-standings-scroll thead').evaluateAll(heads => heads.map(head => Array.from(head.querySelectorAll('th'), cell => cell.getBoundingClientRect().width)));
    expect(sizes[0].every((value, index) => Math.abs(value - sizes[1][index]) < 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await region.evaluate(element => { element.scrollLeft = 250; });
    await page.evaluate(() => { const head = document.querySelector('.nba-standings-scroll thead')!; window.scrollTo({ top: window.scrollY + head.getBoundingClientRect().top + 220, behavior: 'instant' }); });
    const mirror = east.locator('.nba-standings-mirror');
    await expect(mirror).toBeVisible();
    await expect.poll(async () => Math.abs(await mirror.evaluate(element => element.scrollLeft) - await region.evaluate(element => element.scrollLeft))).toBeLessThan(2);
    await mirror.evaluate(element => { element.scrollLeft = element.scrollWidth; });
    await expect.poll(async () => Math.abs(await mirror.evaluate(element => element.scrollLeft) - await region.evaluate(element => element.scrollLeft))).toBeLessThan(2);
    expect(await table.locator('tbody tr').first().locator('td').last().evaluate(cell => { const range = document.createRange(); range.selectNodeContents(cell); const box = cell.getBoundingClientRect(), content = range.getBoundingClientRect(); return Math.abs((content.left - box.left) - (box.right - content.right)); })).toBeLessThan(2);
    const coords = await mirror.evaluate(element => ({ top: element.getBoundingClientRect().top, mobileBottom: getComputedStyle(document.querySelector('.mobile-header')!).display !== 'none' ? document.querySelector('.mobile-header')!.getBoundingClientRect().bottom : 0 }));
    expect(coords.top).toBeGreaterThanOrEqual(coords.mobileBottom - 1);
  }
});

test('desktop standings remain compact, aligned and fully visible through L10', async ({ page }) => {
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot() }));
  await page.route('**/api/nba/standings?*', route => route.fulfill({ json: standingsFixture(new URL(route.request().url()).searchParams.get('view') as NbaStandingsView) }));
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'NBA standings' }).click();
  const panel = page.locator('#nba-standings-panel'), groups = panel.locator('.nba-standings-group');
  await expect(groups).toHaveCount(2);
  await expect(panel.locator('.nba-standings-legend')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Reset order' })).toHaveCount(0);
  for (const width of [901, 1024, 1199, 1200, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const group of await groups.all()) {
      const region = group.locator('.nba-standings-scroll');
      await expect(region).toBeVisible();
      expect(await region.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
      await expect(group.getByRole('button', { name: /More columns/ })).toHaveCount(0);
      const metrics = await region.evaluate(element => {
        const table = element.querySelector('table')!, bounds = element.getBoundingClientRect();
        const cellFits = (cell: Element) => {
          const target = cell.querySelector('abbr') ?? cell;
          const range = document.createRange(); range.selectNodeContents(target);
          const text = range.getBoundingClientRect(), box = cell.getBoundingClientRect();
          return text.left >= box.left - 1 && text.right <= box.right + 1;
        };
        const headers = Array.from(table.querySelectorAll('thead th'));
        const cells = Array.from(table.querySelectorAll('tbody td'));
        const teamCells = Array.from(table.querySelectorAll('tbody th'));
        return { headersFit: headers.slice(1).every(cellFits), valuesFit: cells.every(cellFits), teamsFit: teamCells.every(cell => cell.querySelector('.nba-standing-team')!.getBoundingClientRect().right <= cell.getBoundingClientRect().right + 1), lastRight: headers.at(-1)!.getBoundingClientRect().right, regionRight: bounds.right, rowHeight: table.querySelector('tbody tr')!.getBoundingClientRect().height };
      });
      expect(metrics.headersFit).toBe(true);
      expect(metrics.valuesFit).toBe(true);
      expect(metrics.teamsFit).toBe(true);
      expect(metrics.lastRight).toBeLessThanOrEqual(metrics.regionRight);
      expect(metrics.rowHeight).toBeLessThanOrEqual(42);
    }
    const sizes = await groups.locator('.nba-standings-scroll thead').evaluateAll(heads => heads.map(head => Array.from(head.querySelectorAll('th'), cell => cell.getBoundingClientRect().width)));
    expect(sizes[0].every((value, index) => Math.abs(value - sizes[1][index]) < 1)).toBe(true);
  }
  const first = groups.first(), button = first.locator('.nba-standings-scroll').getByRole('button', { name: 'Sort by Wins' });
  await page.mouse.move(0, 0);
  await expect(button.locator('span')).toHaveCSS('opacity', '0');
  await button.hover();
  await expect(button.locator('span')).toHaveCSS('opacity', '1');
  await button.click();
  await page.mouse.move(0, 0);
  await expect(first.locator('.nba-standings-scroll').getByRole('button', { name: 'Sort by Wins, descending' }).locator('span')).toHaveCSS('opacity', '1');
});

test('a failed refresh preserves the last validated standings and timestamp', async ({ page }) => {
  const saved = { ...standingsFixture('conference'), fetchedAt: new Date(now - 600_000).toISOString(), refreshAt: new Date(now - 300_000).toISOString() };
  await page.addInitScript(value => localStorage.setItem('lifecalc.nba.standings.v1.conference', JSON.stringify(value)), saved);
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot() }));
  await page.route('**/api/nba/standings?*', route => route.fulfill({ status: 502, headers: { 'retry-after': '60' }, json: { error: 'Unavailable' } }));
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'NBA standings' }).click();
  const panel = page.locator('#nba-standings-panel');
  await expect(panel.getByRole('table')).toHaveCount(2);
  await expect(panel).toContainText('Showing the last validated table with its original timestamp.');
  await expect(panel).toContainText('Saved standings');
  await expect(panel.getByRole('button', { name: 'Refresh standings' })).toBeDisabled();
});

test('competition follows the current API phase, preserves manual choices and can return to automatic', async ({ page }, testInfo) => {
  let currentPhase: NbaSnapshot['currentPhase'] = 'regular';
  const fixtures = (['preseason', 'regular', 'playoffs'] as const).flatMap(seasonType => [
    { ...game, id: `${seasonType}-next`, seasonType },
    { ...final, id: `${seasonType}-final`, seasonType },
  ]);
  // A fresh legacy cache must refresh to acquire the new phase metadata.
  await page.addInitScript(value => localStorage.setItem('lifecalc.nba.v1', JSON.stringify(value)), { ...snapshot(fixtures), coverage: '30' });
  await page.route('**/api/nba', route => route.fulfill({ json: { ...snapshot(fixtures), coverage: '30', currentPhase } }));
  await page.route('**/api/nba?range=season', route => route.fulfill({ json: { ...snapshot(fixtures), coverage: 'season', currentPhase } }));
  await page.goto('/nba');
  const competition = page.getByRole('combobox', { name: 'Competition' });
  const schedule = page.locator('section[aria-labelledby="nba-schedule-title"]');
  await expect(competition).toHaveValue('current');
  await expect(competition.locator('option:checked')).toHaveText('Regular season');
  await expect(schedule.locator('.nba-schedule-row')).toHaveCount(1);
  await expect(competition.locator('option:checked')).toHaveText('Regular season');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await competition.evaluate(element => {
      const select = element as HTMLSelectElement, css = getComputedStyle(select), context = document.createElement('canvas').getContext('2d')!;
      context.font = css.font;
      return context.measureText(select.selectedOptions[0].text).width <= select.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 20;
    })).toBe(true);
    await schedule.screenshot({ path: testInfo.outputPath(`nba-current-phase-${width}.png`) });
  }
  await page.getByRole('combobox', { name: 'Time range' }).selectOption('season');
  await expect(competition.locator('option:checked')).toHaveText('Regular season');
  await page.getByRole('button', { name: 'Filter Philadelphia 76ers' }).click();
  await page.getByRole('button', { name: /^Results/ }).click();
  await expect(schedule.locator('.nba-result-card')).toHaveCount(1);
  await expect(schedule.locator('.nba-results-group-heading')).toContainText('Regular season');
  currentPhase = 'playoffs';
  await page.getByRole('button', { name: 'Refresh NBA data' }).click();
  await expect(competition.locator('option:checked')).toHaveText('Playoffs');
  await expect(schedule.locator('.nba-results-group-heading')).toContainText('Playoffs');
  await competition.selectOption('regular');
  currentPhase = 'preseason';
  await page.getByRole('button', { name: 'Refresh NBA data' }).click();
  await expect(competition).toHaveValue('regular');
  await expect(schedule.locator('.nba-results-group-heading')).toContainText('Regular season');
  await competition.selectOption('current');
  await expect(competition.locator('option:checked')).toHaveText('Preseason');
  await expect(schedule.locator('.nba-results-group-heading')).toContainText('Preseason');
  await competition.selectOption('all');
  currentPhase = 'regular';
  await page.getByRole('button', { name: 'Refresh NBA data' }).click();
  await expect(competition).toHaveValue('all');
  await expect(schedule.locator('.nba-result-card')).toHaveCount(3);
  await competition.selectOption('current');
  await expect(schedule.locator('.nba-result-card')).toHaveCount(1);
  await expect(schedule.locator('.nba-results-group-heading')).toContainText('Regular season');
  currentPhase = 'unknown';
  await page.getByRole('button', { name: 'Refresh NBA data' }).click();
  await expect(competition.locator('option:checked')).toHaveText('Phase unknown');
  await expect(schedule.locator('.nba-result-card')).toHaveCount(3);
});

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: now });
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  await page.route('**/api/storage/**', route => route.fulfill({ json: { initialized: true, keyCount: 0, found: false, value: null } }));
});

test('NBA motion keeps filters, refreshed scores, expanded leaders and dialog focus stable', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const native = Element.prototype.animate, history: Animation[] = [];
    Object.assign(window, { nbaScheduleAnimations: history });
    Element.prototype.animate = function (frames, options) {
      const animation = native.call(this, frames, options);
      if (this.classList.contains('nba-schedule-content')) history.push(animation);
      return animation;
    };
  });
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot() }));
  await page.goto('/nba');
  await expect(page.locator('.nba-today')).toContainText('82');
  expect(await page.locator('.nba-live-label').evaluate(element => getComputedStyle(element, '::before').animationName)).toBe('nba-live-breathe');
  const favorite = page.getByRole('button', { name: 'Filter Philadelphia 76ers' });
  await favorite.click();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^Results/ }).click();
  const card = page.locator('.nba-result-card');
  const expand = card.getByRole('button', { name: 'Team leaders' });
  await expand.press('Enter');
  await expect(expand).toHaveAttribute('aria-expanded', 'true');
  await expect(card.locator('[data-label="High points"]')).toContainText('36');
  const originalCard = await card.elementHandle();
  const originalPanel = await page.locator('.nba-schedule-content').elementHandle();
  const changes = () => page.evaluate(() => (window as unknown as { nbaScheduleAnimations: Animation[] }).nbaScheduleAnimations.length);
  const beforeRefresh = await changes();
  await page.getByRole('button', { name: 'Refresh NBA data' }).click();
  await expect(page.getByRole('button', { name: 'Refresh NBA data' })).toBeEnabled();
  expect(await changes()).toBe(beforeRefresh);
  expect(await originalCard!.evaluate(element => element.isConnected)).toBe(true);
  expect(await originalPanel!.evaluate(element => element.isConnected)).toBe(true);
  await expect(expand).toHaveAttribute('aria-expanded', 'true');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await card.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  }
  const open = card.locator('.nba-result-open');
  await open.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close details' })).toBeFocused();
  expect(await dialog.evaluate(element => getComputedStyle(element).animationName)).toBe('nba-dialog-enter');
  await dialog.getByText('Team statistics', { exact: true }).click();
  await expect(dialog.getByRole('table', { name: 'Team statistics' })).toBeVisible();
  await dialog.screenshot({ path: testInfo.outputPath('nba-motion-overview.png'), animations: 'disabled' });
  await dialog.getByText('Team statistics', { exact: true }).click();
  await expect(dialog.getByRole('table', { name: 'Team statistics' })).not.toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await page.getByRole('button', { name: 'Switch to light mode', exact: true }).click();
  await card.screenshot({ path: testInfo.outputPath('nba-motion-light.png'), animations: 'disabled' });
  await favorite.click();
  await page.getByRole('button', { name: /^Upcoming/ }).click();
  expect(await changes()).toBeGreaterThan(beforeRefresh);
});

test('NBA reduced motion disables effects and cancels an in-flight view transition', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const native = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = native.call(this, frames, options);
      if (this.classList.contains('nba-schedule-content')) {
        animation.pause();
        Object.assign(window, { nbaPausedTransition: animation });
      }
      return animation;
    };
  });
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot() }));
  await page.goto('/nba');
  await expect(page.locator('.nba-today')).toContainText('82');
  const styles = () => page.locator('.nba-page, .nba-page *, .nba-dialog, .nba-dialog *').evaluateAll(elements => elements.flatMap(element => [null, '::before', '::after'].map(pseudo => getComputedStyle(element, pseudo))).filter(style => style.animationName !== 'none' || style.transitionDuration.split(',').some(duration => parseFloat(duration) > 0)).length);
  expect(await styles()).toBe(0);
  await page.getByRole('button', { name: 'Filter Philadelphia 76ers' }).click();
  await page.getByRole('button', { name: /^Results/ }).click();
  await page.getByRole('button', { name: 'Team leaders' }).press('Enter');
  await expect(page.locator('.nba-result-leaders')).toContainText('Home Points Leader');
  await page.locator('.nba-result-open').press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await styles()).toBe(0);
  await page.getByRole('dialog').getByText('Team statistics', { exact: true }).click();
  await expect(page.getByRole('table', { name: 'Team statistics' })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => 'nbaPausedTransition' in window)).toBe(false);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: /^Upcoming/ }).click();
  const state = () => page.evaluate(() => (window as unknown as { nbaPausedTransition: Animation }).nbaPausedTransition?.playState);
  await expect.poll(state).toBe('paused');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(state).toBe('idle');
  expect(await styles()).toBe(0);
  expect(await page.locator('.nba-schedule-content').evaluate(element => ({ opacity: getComputedStyle(element).opacity, transform: getComputedStyle(element).transform }))).toEqual({ opacity: '1', transform: 'none' });
});

test('NBA filters, results, MYT rollover, game details and responsive layouts work', async ({ page }, testInfo) => {
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot() }));
  await page.goto('/nba');
  await expect(page.getByRole('heading', { name: 'NBA now' })).toBeVisible();
  await expect(page).toHaveTitle('NBA — LifeCalc');
  await expect(page.locator('.nba-team-filter')).toHaveCount(7);
  await expect(page.locator('.nba-today')).toContainText('Live · 8:12 - 3rd');
  await expect(page.locator('.nba-schedule-day-heading h3').first()).toContainText('Fri, 23 Oct 2026');
  await expect(page.locator('.nba-schedule-row').first()).toContainText(/1:30\s?am/i);
  await expect(page.locator('.nba-schedule-row').first().locator('.nba-schedule-score')).toHaveCount(0);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  for (const width of [360, 390, 620, 768, 1024, 1200, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.locator('.nba-page *').evaluateAll(elements => elements.filter(element => {
      const css = getComputedStyle(element); return /auto|scroll/.test(css.overflowY) && element.scrollHeight > element.clientHeight + 1 && element.getBoundingClientRect().height > 0;
    }).map(element => element.className))).toEqual([]);
    const clipped = await page.locator('.nba-team-filter, .nba-today-result, .nba-page .football-button').evaluateAll(elements => elements.filter(element => element.scrollWidth > element.clientWidth + 1).map(element => element.textContent));
    expect(clipped).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`nba-${width}.png`), fullPage: true });
  }
  await page.getByRole('button', { name: 'Filter San Antonio Spurs' }).click();
  const espnSchedules = page.getByRole('navigation', { name: 'ESPN team schedules' });
  await expect(espnSchedules.getByRole('link', { name: /San Antonio Spurs schedule on ESPN/ })).toHaveAttribute('href', 'https://www.espn.com/nba/team/schedule/_/name/sa');
  await expect(espnSchedules.getByRole('link')).toHaveCount(1);
  await expect(page.locator('.nba-schedule-row')).toHaveCount(1);
  await expect(page.locator('.nba-schedule-row')).toContainText('Minnesota Timberwolves');
  await expect(page.getByRole('button', { name: 'Filter San Antonio Spurs' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'All teams' }).click();
  await expect(espnSchedules.getByRole('link')).toHaveCount(1);
  await expect(espnSchedules.getByRole('link', { name: /NBA schedule on ESPN/ })).toHaveAttribute('href', 'https://www.espn.com/nba/schedule');
  await page.getByRole('button', { name: /^Results/ }).click();
  await expect(page.locator('.nba-result-card')).toHaveCount(1);
  await expect(page.locator('.nba-result-card')).toContainText('121');
  await expect(page.locator('.nba-result-card')).toContainText('Final');
  const trigger = page.locator('.nba-result-card .nba-result-open');
  await trigger.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Game overview');
  await expect(page.getByRole('button', { name: 'Close details' })).toBeFocused();
  await expect(page.getByRole('dialog')).toContainText('Test arena');
  const leaders = page.getByRole('dialog').getByRole('region', { name: 'Team leaders', exact: true });
  await expect(leaders.getByRole('region', { name: 'Philadelphia 76ers player leaders' })).toContainText('Home Points Leader with a Long Full Name');
  await expect(leaders.getByRole('region', { name: 'Philadelphia 76ers player leaders' })).toContainText('36');
  await expect(leaders.getByRole('region', { name: 'Philadelphia 76ers player leaders' })).toContainText('Not reported');
  await expect(leaders.getByRole('region', { name: 'Minnesota Timberwolves player leaders' })).toContainText('Assists · tied');
  await expect(leaders.getByRole('region', { name: 'Minnesota Timberwolves player leaders' })).toContainText('Second Assist Leader');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.getByRole('dialog').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.locator('.nba-leader-team, .nba-leader-player').evaluateAll(elements => elements.filter(element => element.scrollWidth > element.clientWidth + 1).map(element => element.textContent))).toEqual([]);
    const alignment = await page.locator('.nba-leader-team').evaluateAll(teams => {
      const cards = teams.map(team => ({ box: team.getBoundingClientRect(), rows: [...team.querySelectorAll('.nba-leader-category')].map(row => row.getBoundingClientRect()) }));
      return { sideBySide: Math.abs(cards[0].box.top - cards[1].box.top) < 1, differences: cards[0].rows.map((row, index) => Math.abs(row.top - cards[1].rows[index].top)) };
    });
    if (alignment.sideBySide) expect(Math.max(...alignment.differences)).toBeLessThanOrEqual(1);
    await page.getByRole('dialog').screenshot({ path: testInfo.outputPath(`nba-leaders-${width}.png`) });
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'More workspaces' }).getByRole('link', { name: /NBA/ })).toBeVisible();
  await page.getByRole('dialog', { name: 'More workspaces' }).getByRole('link', { name: /NBA/ }).click();
  await expect(page.getByRole('heading', { name: 'NBA now' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('upcoming games omit final leaders and older saved results refresh to include them', async ({ page }) => {
  const legacy = snapshot([{ ...final, home: { ...final.home, leaders: undefined }, away: { ...final.away, leaders: undefined } }, game]);
  await page.addInitScript(value => localStorage.setItem('lifecalc.nba.v1', JSON.stringify(value)), legacy);
  let requests = 0;
  await page.route('**/api/nba', route => { requests++; return route.fulfill({ json: snapshot() }); });
  await page.goto('/nba');
  await expect.poll(() => requests).toBe(1);
  await page.locator('.nba-schedule-open').first().click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Team leaders' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Results/ }).click();
  await page.locator('.nba-result-open').first().click();
  await expect(page.getByRole('dialog')).toContainText('Home Points Leader with a Long Full Name');
});

test('offline failures retain the original scores, timestamp and stale live labels after reload', async ({ page }) => {
  let fail = false;
  await page.route('**/api/nba', route => fail ? route.fulfill({ status: 502, json: { error: 'Offline' }, headers: { 'Retry-After': '120' } }) : route.fulfill({ json: snapshot() }));
  await page.goto('/nba'); await expect(page.locator('.nba-today')).toContainText('82');
  fail = true; await page.clock.fastForward(61_000);
  // The visible-page polling triggers the failed refresh automatically.
  await expect(page.locator('.nba-page').getByRole('status')).toContainText('last validated');
  await expect(page.locator('.nba-today')).toContainText('Previously live');
  await expect(page.locator('.nba-today')).toContainText('82');
  const original = await page.locator('.nba-freshness').textContent();
  await page.reload();
  await expect(page.locator('.nba-freshness')).toHaveText(original!);
  await expect(page.locator('.nba-today')).toContainText('Previously live');
});

test('empty and unavailable feeds are explicit and do not invent games', async ({ page }) => {
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot([]) }));
  await page.goto('/nba');
  await expect(page.getByText('No games today. No next game was returned in this coverage window.')).toBeVisible();
  await expect(page.locator('.nba-today-result')).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem('lifecalc.nba.v1'));
  await page.route('**/api/nba', route => route.fulfill({ status: 502, json: { error: 'Offline' } }));
  await page.reload();
  await expect(page.locator('.nba-page').getByRole('status')).toContainText('No scores or fixtures');
  await expect(page.locator('.nba-today-result')).toHaveCount(0);
});

test('Sport groups the sports links, 76ers games have their accent, and only losing final scores are muted', async ({ page }, testInfo) => {
  const sixers = { id: '20', name: 'Philadelphia 76ers', abbreviation: 'PHI' };
  const homeNext = { ...game, id: 'sixers-home', home: sixers };
  const awayNext = { ...spurs, id: 'sixers-away', away: sixers };
  const liveSixers = { ...live, home: { ...sixers, score: 70 }, away: { ...live.away, score: 82 } };
  const awayWin: NbaGame = { ...final, id: 'sixers-away-win', home: { ...final.away, score: 113, winner: false }, away: { ...final.home, score: 118, winner: true } };
  const tied: NbaGame = { ...final, id: 'tied-final', home: { ...final.home, score: 94, winner: false }, away: { ...final.away, score: 94, winner: false } };
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot([liveSixers, game, homeNext, awayNext, final, awayWin, tied]) }));
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.goto('/nba');
  const sport = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('group', { name: 'Sport', exact: true });
  await expect(sport.getByRole('link')).toHaveCount(3);
  expect(await sport.getByRole('link').evaluateAll(elements => elements.map(element => element.getAttribute('href')))).toEqual(['/f1/drivers', '/nba', '/football']);
  await expect(sport.locator('a[href="/nba"]')).toHaveAttribute('aria-current', 'page');
  const favorite = page.getByRole('button', { name: 'Filter Philadelphia 76ers' });
  await expect(page.locator('.nba-team-filter').first()).toHaveAccessibleName('Filter Philadelphia 76ers');
  await expect(favorite.getByRole('img', { name: 'Top favorite' })).toBeVisible();
  await expect(favorite).toHaveAccessibleDescription("Top favorite. Filters today's games and the team schedule.");
  await expect(favorite).not.toContainText('Selected');
  expect(await favorite.evaluate(element => getComputedStyle(element, '::before').content)).toBe('none');
  const teamHeights = await page.locator('.nba-team-filter').evaluateAll(elements => elements.map(element => element.getBoundingClientRect().height));
  expect(Math.max(...teamHeights) - Math.min(...teamHeights)).toBeLessThanOrEqual(1);
  const schedule = page.locator('section[aria-labelledby="nba-schedule-title"]');
  const favoriteCards = schedule.locator('.nba-schedule-row-favorite');
  await expect(favoriteCards).toHaveCount(2);
  await expect(schedule.locator('.nba-schedule-row:not(.nba-schedule-row-favorite)')).toHaveCount(1);
  for (const card of await favoriteCards.all()) {
    await expect(card).not.toContainText('★');
    const stripe = await card.evaluate(element => getComputedStyle(element.querySelector('td')!, '::before').backgroundImage);
    expect(stripe).toContain('rgb(227, 24, 55)'); expect(stripe).toContain('rgb(29, 66, 138)');
  }
  const liveColors = await page.locator('.nba-today .nba-game-live .nba-result-score strong').evaluateAll(elements => elements.map(element => getComputedStyle(element).color));
  expect(new Set(liveColors).size).toBe(1);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1050 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await favoriteCards.evaluateAll(elements => elements.some(element => element.scrollWidth > element.clientWidth + 1))).toBe(false);
    await favoriteCards.first().screenshot({ path: testInfo.outputPath(`nba-sixers-${width}.png`) });
  }
  await page.getByRole('button', { name: /^Results/ }).click();
  const resultCards = schedule.locator('.nba-result-card');
  await expect(resultCards).toHaveCount(3);
  for (const card of (await resultCards.all()).slice(0, 2)) {
    await expect(card.locator('.nba-score-loser')).toHaveCount(1);
    const colors = await card.locator('.nba-result-score strong').evaluateAll(elements => elements.map(element => getComputedStyle(element).color));
    expect(new Set(colors).size).toBe(2);
  }
  await expect(resultCards.last().locator('.nba-score-loser')).toHaveCount(0);
  await resultCards.first().locator('.nba-result-open').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.nba-score-loser')).toHaveText('115');
  const scoreColors = await dialog.locator('.nba-score').evaluateAll(elements => elements.map(element => getComputedStyle(element).color));
  expect(new Set(scoreColors).size).toBe(2);
  await dialog.screenshot({ path: testInfo.outputPath('nba-final-muted.png') });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Switch to light mode', exact: true }).click();
  const lightColors = await resultCards.first().locator('.nba-result-score strong').evaluateAll(elements => elements.map(element => getComputedStyle(element).color));
  expect(new Set(lightColors).size).toBe(2);
  await favorite.click();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^Upcoming/ }).click();
  await expect(schedule.locator('.nba-schedule-row')).toHaveCount(2);
});

test('schedule tables and score-centered results fill the available width beside both sidebar layouts', async ({ page }, testInfo) => {
  const upcoming: NbaGame[] = Array.from({ length: 14 }, (_, index) => ({ ...game, id: `responsive-next-${index}`, date: new Date(now + (index + 1) * 86_400_000).toISOString(), home: { ...final.home, score: undefined, winner: undefined, leaders: undefined }, away: { ...game.away, name: 'Oklahoma City Thunder with a long provider display name' } }));
  const completed: NbaGame[] = Array.from({ length: 4 }, (_, index) => ({ ...final, id: `responsive-result-${index}`, date: new Date(now - (index + 1) * 86_400_000).toISOString() }));
  const spursResult: NbaGame = { ...final, id: 'responsive-single-result', home: { id: '24', name: 'San Antonio Spurs', abbreviation: 'SA', score: 100 }, away: { id: '13', name: 'Los Angeles Lakers', abbreviation: 'LAL', score: 107, winner: true } };
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot([...upcoming, ...completed, spursResult]) }));
  await page.goto('/nba');
  const schedule = page.locator('section[aria-labelledby="nba-schedule-title"]');
  await expect(schedule.locator('.nba-schedule-row')).toHaveCount(7);
  await page.getByRole('combobox', { name: 'Time range' }).selectOption('30');
  await expect(schedule.locator('.nba-schedule-row')).toHaveCount(12);
  for (const mode of ['Upcoming', 'Results']) {
    await page.getByRole('button', { name: new RegExp(`^${mode}`) }).click();
    for (const width of [360, 390, 620, 768, 844, 1024, 1100, 1199, 1200, 1440, 1920, 2270]) {
      await page.setViewportSize({ width, height: 900 });
      const layout = await schedule.locator(mode === 'Upcoming' ? '.nba-schedule-days' : '.nba-results-list').evaluate(element => {
        const bounds = element.getBoundingClientRect();
        const entries = [...element.querySelectorAll('.nba-schedule-row, .nba-result-card')].map(entry => {
          const box = entry.getBoundingClientRect();
          const score = entry.querySelector('.nba-result-score')?.getBoundingClientRect();
          return { right: box.right, left: box.left, clipped: [...entry.querySelectorAll('td, .nba-result-open, .nba-result-team, .nba-result-score')].some(cell => cell.scrollWidth > cell.clientWidth + 1), centered: !score || Math.abs((score.left + score.right - box.left - box.right) / 2) < 1 };
        });
        return { left: bounds.left, width: bounds.width, right: bounds.right, shell: element.parentElement!.clientWidth, entries };
      });
      expect(Math.abs(layout.width - layout.shell), `${mode} should fill the table at ${width}px`).toBeLessThanOrEqual(1);
      expect(layout.entries.every(entry => Math.abs(entry.left - layout.left) <= 1 && Math.abs(entry.right - layout.right) <= 1)).toBe(true);
      expect(layout.entries.some(entry => entry.clipped)).toBe(false);
      expect(layout.entries.every(entry => entry.centered)).toBe(true);
      if (mode === 'Results') {
        expect(await schedule.locator('.nba-result-score strong').evaluateAll(elements => elements.every(element => parseFloat(getComputedStyle(element).fontSize) >= 22))).toBe(true);
        await expect(schedule.locator('.nba-result-label')).toHaveCount(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await schedule.screenshot({ path: testInfo.outputPath(`nba-responsive-${mode.toLowerCase()}-${width}.png`) });
    }
  }
  await page.getByRole('button', { name: /^Upcoming/ }).click();
  await schedule.getByRole('button', { name: 'Show all 14 games' }).click();
  await expect(schedule.locator('.nba-schedule-row')).toHaveCount(14);
  await expect(schedule.locator('.nba-schedule-day-heading h3').first()).toHaveText('Fri, 23 Oct 2026');
  await expect(schedule.locator('.nba-schedule-day-heading h3').last()).toHaveText('Thu, 5 Nov 2026');
  await page.getByRole('button', { name: 'Filter Philadelphia 76ers' }).click();
  await expect(schedule.locator('.nba-schedule-row-favorite')).toHaveCount(12);
  await page.getByRole('button', { name: 'Filter San Antonio Spurs' }).click();
  await page.getByRole('button', { name: /^Results/ }).click();
  await expect(schedule.locator('.nba-result-card')).toHaveCount(1);
  const single = await schedule.locator('.nba-results-list').evaluate(element => ({ list: element.getBoundingClientRect().width, card: element.querySelector('.nba-result-card')!.getBoundingClientRect().width }));
  expect(Math.abs(single.list - single.card)).toBeLessThanOrEqual(1);
  await schedule.locator('.nba-result-open').press('Enter');
  await expect(page.getByRole('dialog')).toContainText('San Antonio Spurs');
  await page.keyboard.press('Escape');
  await expect(schedule.locator('.nba-result-open')).toBeFocused();
});

test('selected-team result cards keep leaders collapsible and preserve records, ties and keyboard details', async ({ page }, testInfo) => {
  const sixers = { id: '20', name: 'Philadelphia 76ers', abbreviation: 'PHI' };
  const homeNext: NbaGame = { ...game, id: 'table-home', home: sixers, season: '2026-27' };
  const awayNext: NbaGame = { ...spurs, id: 'table-away', away: sixers, season: '2026-27' };
  const result: NbaGame = { ...final, season: '2026-27', home: { ...final.home, record: '1-0' } };
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot([homeNext, awayNext, result]) }));
  await page.goto('/nba');
  await page.getByRole('button', { name: 'Filter Philadelphia 76ers' }).click();
  const schedule = page.locator('section[aria-labelledby="nba-schedule-title"]');
  const table = schedule.getByRole('table');
  await expect(schedule.getByRole('heading', { level: 2 })).toContainText('Philadelphia 76ers schedule');
  await expect(schedule.getByRole('heading', { level: 2 })).toContainText('2026-27');
  await expect(table.first().getByRole('columnheader')).toHaveText(['Time (MYT)', 'Opponent', '76ers countdown']);
  await expect(table.locator('.nba-schedule-row').first()).toContainText('vs');
  await expect(table.locator('.nba-schedule-row').last()).toContainText('@');
  await expect(table.locator('.nba-schedule-row').last()).toContainText('San Antonio Spurs');
  await expect(table.getByRole('columnheader', { name: /TV|Tickets|ESPN|ABC/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Results/ }).click();
  await expect(table).toHaveCount(0);
  const card = schedule.locator('.nba-result-card');
  await expect(card.locator('.nba-result-record')).toContainText('1-0');
  await expect(card.locator('.nba-result-label')).toHaveText('WIN');
  await expect(card.locator('.nba-result-leaders')).toHaveCount(0);
  await expect(card.locator('.nba-result-expand')).toHaveAttribute('aria-expanded', 'false');
  await card.locator('.nba-result-expand').press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card.locator('.nba-result-expand')).toHaveAttribute('aria-expanded', 'true');
  await expect(card.locator('[data-label="High points"]')).toContainText('Home Points Leader with a Long Full Name');
  await expect(card.locator('[data-label="High points"]')).toContainText('36');
  await expect(card.locator('[data-label="High assists"]')).toContainText('Not reported');
  for (const width of [360, 390, 620, 768, 1024, 1440, 1920, 2270]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await card.locator('.nba-result-stat, .nba-result-open, .nba-result-score').evaluateAll(cells => cells.some(cell => cell.scrollWidth > cell.clientWidth + 1))).toBe(false);
    await schedule.screenshot({ path: testInfo.outputPath(`nba-team-results-card-${width}.png`) });
  }
  await card.locator('.nba-result-expand').press('Space');
  await expect(card.locator('.nba-result-leaders')).toHaveCount(0);
  await expect(card.locator('.nba-result-expand')).toBeFocused();
  await card.locator('.nba-result-open').press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Team leaders');
  await page.keyboard.press('Escape');
  await expect(card.locator('.nba-result-open')).toBeFocused();
  await page.getByRole('button', { name: 'Filter Minnesota Timberwolves' }).click();
  await expect(card.locator('.nba-result-label')).toHaveText('LOSS');
  await expect(card.locator('.nba-result-score .nba-score-loser')).toHaveText('115');
  await expect(card.locator('.nba-result-expand')).toHaveAttribute('aria-expanded', 'false');
  await card.locator('.nba-result-expand').click();
  await expect(card.locator('[data-label="High assists"]')).toContainText('First Assist Leader');
  await expect(card.locator('[data-label="High assists"]')).toContainText('Second Assist Leader');
  await expect(card.locator('.nba-result-record')).toContainText('—');
});

test('next-game previews, competition records, seven-day defaults and full-season loading stay consistent', async ({ page }) => {
  const sixers = { id: '20', name: 'Philadelphia 76ers', abbreviation: 'PHI' };
  const next: NbaGame = { ...game, id: 'next-seven', home: sixers, seasonType: 'regular' };
  const later: NbaGame = { ...next, id: 'next-thirty', date: new Date(now + 12 * 86_400_000).toISOString() };
  const seasonOnly: NbaGame = { ...next, id: 'next-season', date: new Date(now + 60 * 86_400_000).toISOString(), seasonType: 'playoffs' };
  const regular: NbaGame = { ...final, id: 'regular-record', seasonType: 'regular', home: { ...final.home, record: '1-0' } };
  const preseason: NbaGame = { ...final, id: 'preseason-record', date: '2026-10-16T23:00Z', seasonType: 'preseason', home: { ...final.home, record: '1-3' } };
  const fixtures = [next, later, regular, preseason];
  await page.route('**/api/nba', route => route.fulfill({ json: { ...snapshot(fixtures), coverage: '30' } }));
  let seasonRequests = 0;
  await page.route('**/api/nba?range=season', route => { seasonRequests++; return route.fulfill({ json: { ...snapshot([...fixtures, seasonOnly]), coverage: 'season', windowEnd: '2027-06-27T00:00Z' } }); });
  await page.goto('/nba');
  await page.getByRole('button', { name: 'Filter Philadelphia 76ers' }).click();
  const schedule = page.locator('section[aria-labelledby="nba-schedule-title"]');
  await expect(page.locator('.nba-today')).toContainText('No games today · Next game below.');
  await expect(page.locator('.nba-next-preview h3')).toHaveCount(0);
  await expect(page.locator('.nba-next-preview time')).toContainText(/1:30\s?am MYT/);
  await expect(schedule.locator('.nba-schedule-row')).toHaveCount(1);
  await expect(page.getByRole('combobox', { name: 'Time range' })).toHaveValue('7');
  await page.getByRole('combobox', { name: 'Time range' }).selectOption('30');
  await expect(schedule.locator('.nba-schedule-row')).toHaveCount(2);
  await page.getByRole('combobox', { name: 'Time range' }).selectOption('season');
  await expect(schedule.locator('.nba-schedule-row')).toHaveCount(3);
  expect(seasonRequests).toBe(1);
  await page.getByRole('combobox', { name: 'Competition' }).selectOption('playoffs');
  await expect(schedule.locator('.nba-schedule-row')).toHaveCount(1);
  await expect(schedule.getByRole('combobox',{name:'Competition'})).toHaveValue('playoffs');
  await page.getByRole('combobox', { name: 'Competition' }).selectOption('all');
  await page.getByRole('button', { name: /^Results/ }).click();
  await expect(schedule.locator('.nba-result-record')).toHaveText(['1-0W–L', '1-3W–L']);
  await expect(schedule.locator('.nba-result-record').first()).toHaveAttribute('aria-label', 'Regular season record at this game: 1-0');
  await expect(schedule.locator('.nba-result-record').last()).toHaveAttribute('aria-label', 'Preseason record at this game: 1-3');
  await page.getByRole('combobox', { name: 'Competition' }).selectOption('regular');
  await expect(schedule.locator('.nba-result-record')).toHaveText('1-0W–L');
  await expect(schedule.locator('.nba-result-open')).not.toContainText('★');
  await expect(page.getByRole('button', { name: 'Filter Philadelphia 76ers' })).not.toContainText('Selected');
  await expect(page.getByRole('button', { name: 'Filter Philadelphia 76ers' })).toHaveAttribute('aria-pressed', 'true');
  await page.setViewportSize({ width: 390, height: 844 });
  const strip = page.getByRole('region', { name: 'Followed teams', exact: true });
  expect(await strip.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
  await page.getByRole('button', { name: 'Filter Minnesota Timberwolves' }).focus();
  expect(await strip.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
});

test('the overview loads matched box scores, overtime and expandable team statistics', async ({ page }) => {
  const finished: NbaGame = { ...final, id: '401909089', seasonType: 'regular' };
  const detailed: NbaGame = { ...finished, home: { ...finished.home, periods: [25, 25, 25, 25, 21].map((score, index) => ({ period: index + 1, score })), statistics: { fieldGoalPct: 47.5, threePointPct: 36.2, rebounds: 48, turnovers: 12 } }, away: { ...finished.away, periods: [25, 25, 25, 25, 15].map((score, index) => ({ period: index + 1, score })), statistics: { fieldGoalPct: 43.5, threePointPct: 33.3, rebounds: 42, turnovers: 16 } } };
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot([finished]) }));
  let detailRequests = 0;
  await page.route('**/api/nba/game?id=*', route => { detailRequests++; return route.fulfill({ json: snapshot([detailed]) }); });
  await page.goto('/nba');
  await page.getByRole('button', { name: /^Results/ }).click();
  await page.locator('.nba-result-open').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('region', { name: 'Quarter-by-quarter score', exact: true })).toContainText('OT');
  await expect(dialog.locator('.nba-periods tbody tr').first()).toContainText('115');
  await dialog.getByText('Team statistics', { exact: true }).click();
  const stats = dialog.getByRole('table', { name: 'Team statistics', exact: true });
  await expect(stats).toContainText('47.5%');
  await expect(stats.getByRole('row', { name: 'Turnovers 16 12' })).toBeVisible();
  expect(detailRequests).toBe(1);
  await expect(dialog.getByRole('link', { name: 'View full box score' })).toHaveAttribute('target', '_blank');
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.nba-result-open')).toBeFocused();
});

for (const scenario of ['mismatched', 'unavailable'] as const) {
  test(`an ${scenario} box score keeps the validated schedule score and leaders`, async ({ page }) => {
    const finished: NbaGame = { ...final, id: '401909090', seasonType: 'regular' };
    const wrong: NbaGame = { ...finished, home: { ...finished.home, id: '13', name: 'Wrong box score team', leaders: { points: [{ id: 'wrong', name: 'Wrong box score player', value: 99 }], rebounds: [], assists: [] } } };
    await page.route('**/api/nba', route => route.fulfill({ json: snapshot([finished]) }));
    await page.route('**/api/nba/game?id=*', route => scenario === 'unavailable' ? route.fulfill({ status: 502, json: { error: 'Offline' } }) : route.fulfill({ json: snapshot([wrong]) }));
    await page.goto('/nba');
    await page.getByRole('button', { name: /^Results/ }).click();
    await page.locator('.nba-result-open').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('status')).toContainText(scenario === 'unavailable' ? 'unavailable' : 'differ');
    await expect(dialog).toContainText('Philadelphia 76ers');
    await expect(dialog).toContainText('Home Points Leader with a Long Full Name');
    await expect(dialog).not.toContainText('Wrong box score');
    await expect(dialog.locator('.nba-score').first()).toHaveText('121');
    await expect(dialog.locator('.nba-periods tbody td').first()).toHaveText('—');
  });
}

test('team cards wrap on medium screens, align their names and use accurate mobile scroll cues', async ({ page }) => {
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot() }));
  await page.goto('/nba');
  const strip = page.getByRole('region', { name: 'Followed teams', exact: true });
  for (const width of [768, 844, 1024, 1200, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await strip.evaluate(element => ({
      width: element.clientWidth, overflow: element.scrollWidth - element.clientWidth,
      cards: [...element.querySelectorAll('.nba-team-filter')].map(card => ({ top: card.getBoundingClientRect().top, height: card.getBoundingClientRect().height, nameTop: card.querySelector('strong')!.getBoundingClientRect().top })),
    }));
    expect(layout.overflow).toBeLessThanOrEqual(1);
    const columns = layout.width >= 1000 ? 5 : 3;
    expect(Math.abs(layout.cards[0].top - layout.cards[columns - 1].top)).toBeLessThanOrEqual(1);
    expect(Math.abs(layout.cards[0].nameTop - layout.cards[columns - 1].nameTop)).toBeLessThanOrEqual(1);
    if (columns === 3) {
      expect(layout.cards[3].top).toBeGreaterThan(layout.cards[0].top);
      expect(layout.cards[3].top).toBe(layout.cards[4].top);
    }
    expect(Math.max(...layout.cards.map(card => card.height)) - Math.min(...layout.cards.map(card => card.height))).toBeLessThanOrEqual(1);
    await expect(page.locator('.nba-team-scroll-shell .scroll-region-cues')).toHaveCount(0);
  }
  const help = page.getByRole('button', { name: 'About team filters' });
  await help.focus();
  await expect(page.getByRole('tooltip')).toContainText('orange outline');
  await help.press('Escape');
  await expect(page.getByRole('tooltip')).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  const cues = page.locator('.nba-team-scroll-shell .scroll-region-cue');
  await expect(cues.first()).toBeHidden();
  await expect(cues.last()).toHaveText('→More teams');
  await page.getByRole('button', { name: 'Filter Minnesota Timberwolves' }).focus();
  await expect(cues.first()).toBeVisible();
  await expect(cues.last()).toBeHidden();
  await cues.first().click();
  expect(await strip.evaluate(element => element.scrollLeft)).toBeLessThan(await strip.evaluate(element => element.scrollWidth - element.clientWidth));
});

test('single-team results keep that team on the left and Today uses the same compact score layout', async ({ page }, testInfo) => {
  const homeWin: NbaGame = { ...final, id: 'orientation-home', date: '2026-10-22T01:00Z' };
  const awayLoss: NbaGame = { ...final, id: 'orientation-away', home: { ...final.away, score: 125, winner: true }, away: { ...final.home, score: 118, winner: false } };
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot([homeWin, awayLoss, game]) }));
  await page.goto('/nba');
  const todayCard = page.locator('.nba-today-result');
  await expect(todayCard.locator('.nba-result-score')).toHaveText('115–121');
  await expect(todayCard.locator('time')).toContainText(/9:00\s?am MYT/i);
  await page.getByRole('button', { name: /^Results/ }).click();
  const cards = page.locator('.nba-results-list .nba-result-card');
  await expect(cards.first().locator('.nba-result-team-left')).toHaveAttribute('data-team-id', '16');
  await page.getByRole('button', { name: 'Filter Philadelphia 76ers' }).click();
  expect(await cards.locator('.nba-result-team-left').evaluateAll(elements => elements.map(element => element.getAttribute('data-team-id')))).toEqual(['20', '20']);
  await expect(cards.first().locator('.nba-result-team-left small')).toHaveText('Home');
  await expect(cards.last().locator('.nba-result-team-left small')).toHaveText('Away');
  await expect(cards.locator('.nba-result-score')).toHaveText(['121–115', '118–125']);
  await expect(cards.locator('.nba-result-team-left .nba-result-label')).toHaveText(['WIN', 'LOSS']);
  await expect(cards.locator('.nba-result-team-right .nba-result-label')).toHaveCount(0);
  await expect(cards.locator('.nba-result-meta .nba-result-label')).toHaveCount(0);
  await expect(cards.first().locator('.nba-result-label')).toHaveAttribute('aria-label', 'Philadelphia 76ers: WIN');
  await expect(cards.last().locator('.nba-result-label')).toHaveAttribute('aria-label', 'Philadelphia 76ers: LOSS');
  await expect(cards.last().locator('.nba-result-score strong').first()).toHaveClass('nba-score-loser');
  await expect(todayCard.locator('.nba-result-score')).toHaveText('115–121');
  await expect(todayCard.locator('.nba-game-meta .nba-result-label')).toHaveText('WIN');
  await expect(todayCard.locator('.nba-today-team .nba-result-label')).toHaveCount(0);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect((await todayCard.boundingBox())!.height).toBe(212);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await cards.evaluateAll(elements => elements.every(element => {
      const label = element.querySelector('.nba-result-label')!.getBoundingClientRect();
      const team = element.querySelector('.nba-result-team-left')!.getBoundingClientRect();
      const score = element.querySelector('.nba-result-score')!.getBoundingClientRect();
      return label.left >= team.left && label.right <= score.left && label.top >= team.top && label.bottom <= team.bottom;
    }))).toBe(true);
    await page.locator('.nba-today').screenshot({ path: testInfo.outputPath(`nba-compact-today-${width}.png`) });
  }
  await todayCard.locator('.nba-result-open').press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Team leaders');
  await page.keyboard.press('Escape');
  await expect(todayCard.locator('.nba-result-open')).toBeFocused();
});

test('Today aligns live and finished game headers, centered content and bottom time footers', async ({ page }, testInfo) => {
  const todayFinal: NbaGame = { ...final, date: '2026-10-22T00:00Z' };
  await page.route('**/api/nba', route => route.fulfill({ json: snapshot([live, todayFinal, game]) }));
  await page.goto('/nba');
  const today = page.locator('.nba-today');
  const cards = today.locator('.nba-game-grid > *');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('Live · 8:12 - 3rd');
  await expect(cards.last().locator('.nba-game-meta')).toContainText('Final');
  await expect(cards.last().locator('.nba-game-footer')).toContainText(/Today · 8:00\s?am MYT/);
  await expect(cards.last().locator('.nba-result-score .nba-score-loser')).toHaveText('115');
  for (const width of [360, 390, 768, 1024, 1100, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await cards.evaluateAll(elements => elements.map(element => {
      const bounds = element.getBoundingClientRect();
      const meta = element.querySelector('.nba-game-meta')!.getBoundingClientRect();
      const body = element.querySelector('.nba-game-teams, .nba-result-board')!.getBoundingClientRect();
      const footer = element.querySelector('.nba-game-footer')!.getBoundingClientRect();
      return { top: bounds.top, bottom: bounds.bottom, metaTop: meta.top, footerBottom: footer.bottom, centered: Math.abs((body.top + body.bottom - meta.bottom - footer.top) / 2), clipped: element.scrollWidth > element.clientWidth + 1 };
    }));
    expect(layout.every(card => !card.clipped && card.centered <= 1)).toBe(true);
    expect(layout.every(card => card.bottom - card.footerBottom >= 15 && card.bottom - card.footerBottom <= 19)).toBe(true);
    if (Math.abs(layout[0].top - layout[1].top) <= 1) {
      expect(Math.abs(layout[0].bottom - layout[1].bottom)).toBeLessThanOrEqual(1);
      expect(Math.abs(layout[0].metaTop - layout[1].metaTop)).toBeLessThanOrEqual(1);
      expect(Math.abs(layout[0].footerBottom - layout[1].footerBottom)).toBeLessThanOrEqual(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await today.screenshot({ path: testInfo.outputPath(`nba-today-mixed-${width}.png`) });
  }
  const finished = cards.last().getByRole('button');
  await finished.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Team leaders');
  await page.keyboard.press('Escape');
  await expect(finished).toBeFocused();
});
