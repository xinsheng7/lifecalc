import { expect, test } from '@playwright/test';

function fixture(season: string, tab: string) {
  if (tab === 'calendar') return { MRData: { RaceTable: { season, Races: [{ round: '1', raceName: 'Australian Grand Prix', date: `${season}-03-16`, time: '04:00:00Z', Circuit: { circuitId: 'albert_park', circuitName: 'Albert Park', Location: { country: 'Australia' } }, LifeCalcWinner: { id: 'norris', name: 'Lando Norris', team: 'McLaren', source: 'Jolpica', laps: 58, time: '1:23:06.801' } }] } } };
  const common = { position: '1', positionText: '1', points: season === '2025' ? '423' : '25', wins: '7' };
  const row = tab === 'drivers' ? { ...common, Driver: { driverId: 'norris', givenName: 'Lando', familyName: 'Norris', nationality: 'British' }, Constructors: [{ name: 'McLaren' }] } : { ...common, Constructor: { constructorId: 'mclaren', name: 'McLaren', nationality: 'British' } };
  return { MRData: { StandingsTable: { season, StandingsLists: [{ season, round: '1', [tab === 'drivers' ? 'DriverStandings' : 'ConstructorStandings']: [row] }] } } };
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('f1-test-storage-cleared')) { window.localStorage.clear(); sessionStorage.setItem('f1-test-storage-cleared', '1'); } });
  await page.route('**/api/f1/**', async (route) => {
    const circuit = /\/f1\/circuits\/([a-z0-9_]+)\/winners$/.exec(new URL(route.request().url()).pathname);
    if (circuit) return route.fulfill({ json: { circuitId: circuit[1], winners: [], source: 'Jolpica', fetchedAt: new Date().toISOString() } });
    const [, season, tab] = new URL(route.request().url()).pathname.match(/\/f1\/(\d+)\/(\w+)/)!;
    await route.fulfill({ json: fixture(season, tab), headers: { 'X-F1-Fetched-At': new Date().toISOString() } });
  });
});

test('one header refresh updates all resources and stays active across view changes', async ({ page }) => {
  const requested: string[] = [];
  const releases: (() => Promise<void>)[] = [];
  await page.route('**/api/f1/**', async route => {
    const url = new URL(route.request().url());
    const [, season, tab] = url.pathname.match(/\/f1\/(\d+)\/(\w+)/)!;
    if (url.searchParams.get('refresh') === '1') {
      requested.push(tab);
      await new Promise<void>(resolve => releases.push(async () => { await route.fulfill({ json: fixture(season, tab) }); resolve(); }));
    } else await route.fulfill({ json: fixture(season, tab) });
  });
  await page.goto('/f1/drivers');
  const refresh = page.getByRole('button', { name: 'Refresh F1 data', exact: true });
  await expect(refresh).toBeEnabled();
  await expect(page.locator('.f1-sticky-panel').getByRole('button', { name: 'Refresh F1 data', exact: true })).toBeVisible();
  await expect(page.locator('.f1-card').getByRole('button', { name: 'Refresh F1 data', exact: true })).toHaveCount(0);
  await refresh.click();
  await expect(refresh).toBeDisabled();
  await expect.poll(() => requested.length).toBe(3);
  await page.getByRole('tab', { name: 'Teams', exact: true }).click();
  await expect(refresh).toHaveAttribute('aria-busy', 'true');
  await Promise.all(releases.map(release => release()));
  await expect(refresh).toBeEnabled();
  expect(requested.sort()).toEqual(['calendar', 'drivers', 'teams']);
  for (const name of ['Dashboard', 'Calendar', 'Results']) {
    await page.getByRole('tab', { name, exact: true }).click();
    await expect(refresh).toHaveCount(1);
    await expect(refresh).toBeVisible();
  }
});

test('F1 routes, keyboard tabs, season changes and mobile navigation work', async ({ page, isMobile }) => {
  await page.goto('/f1/drivers');
  await expect(page.getByRole('heading', { name: 'Follow the championship.' })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: /Lando Norris/ })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: /Lando Norris/ }).getByRole('img', { name: 'Lando Norris portrait' })).toBeVisible();
  expect(await page.getByRole('tab', { name: 'Drivers', exact: true }).locator('svg').count()).toBe(1);
  await page.getByLabel('F1 season').selectOption('2025');
  await expect(page.getByRole('cell', { name: /^(Points )?423$/ })).toBeVisible();
  await page.getByRole('tab', { name: 'Drivers', exact: true }).focus();
  await page.getByRole('tab', { name: 'Drivers', exact: true }).press('ArrowRight');
  await expect(page).toHaveURL(/\/f1\/teams/);
  await expect(page.getByRole('rowheader', { name: /McLaren/ })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: /McLaren/ }).getByRole('img', { name: 'McLaren logo' })).toBeVisible();
  await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Australian Grand Prix', exact: true })).toBeVisible();
  const track = page.getByRole('img', { name: 'Albert Park track layout' });
  await expect(track).toBeVisible();
  await expect(track).toHaveAttribute('src', '/f1/tracks/albert_park.png');
  await expect.poll(() => track.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole('img', { name: 'Australia flag' })).toBeVisible();
  await expect(page.locator('.f1-race-winner')).toContainText('Lando Norris');
  await expect(page.locator('.f1-race-winner').getByRole('img', { name: 'Lando Norris portrait' })).toBeVisible();
  await expect(page.locator('.f1-race-result-stats dd')).toHaveText(['58', '1:23:06.801']);
  await expect(page.locator('.f1-race-time')).not.toContainText('Completed');
  await expect(page.locator('.f1-race-time')).toContainText('12:00 pm MYT');
  await page.goBack();
  await expect(page).toHaveURL(/\/f1\/teams/);
  if (isMobile) {
    const more = page.getByRole('button', { name: 'More', exact: true });
    if (await more.count()) {
      await more.click();
      await expect(page.getByRole('dialog', { name: 'More workspaces' }).getByRole('link', { name: /F1/ })).toBeVisible();
    } else {
      await expect(page.getByRole('navigation', { name: 'Mobile workspace navigation' }).getByRole('link', { name: 'F1', exact: true })).toHaveAttribute('aria-current', 'page');
    }
  } else {
    await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /F1/ })).toHaveAttribute('aria-current', 'page');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('track facts support hover, touch, enlargement and accessible dismissal', async ({ page, isMobile }) => {
  await page.goto('/f1/drivers');
  await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Explore Albert Park circuit', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Albert Park', exact: true });
  const tooltip = page.getByRole('tooltip');
  await trigger.scrollIntoViewIfNeeded();
  if (!isMobile) {
    const before = await trigger.boundingBox();
    await trigger.hover();
    await expect(tooltip).toContainText('Melbourne lake');
    await expect(tooltip).toBeVisible();
    await tooltip.hover();
    await expect(tooltip).toBeVisible();
    expect((await trigger.boundingBox())!.x).toBe(before!.x);
    await page.keyboard.press('Escape');
    await expect(tooltip).not.toBeVisible();
  }
  const thumbnail = await trigger.boundingBox();
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('What makes it special');
  await expect(dialog).toContainText('5.278 km');
  await expect(dialog.getByRole('link', { name: 'Formula 1 circuit guide' })).toHaveAttribute('href', 'https://www.formula1.com/en/racing/2026/australia');
  await expect(dialog.getByRole('button', { name: 'Close track preview' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Enlarge track layout', exact: true }).click();
  const image = dialog.getByRole('img', { name: 'Albert Park enlarged track layout' });
  await expect(image).toHaveAttribute('src', '/f1/tracks/albert_park.png');
  await expect.poll(() => image.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const enlarged = await image.boundingBox();
  expect(enlarged!.width).toBeGreaterThan(thumbnail!.width * 2);
  await dialog.getByRole('button', { name: 'Back to circuit details' }).click();
  await expect(dialog).toContainText('History & design');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await dialog.getByRole('button', { name: 'Close track preview' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.mouse.click(2, 2);
  await expect(dialog).not.toBeVisible();
  await trigger.click();
  await dialog.getByRole('img', { name: 'Albert Park circuit overview' }).click();
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/f1\/drivers/);
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('missing race statistics remain pending without hiding the winner', async ({ page }) => {
  await page.route('**/api/f1/*/calendar*', route => {
    const season = new URL(route.request().url()).pathname.split('/')[3];
    const payload = fixture(season, 'calendar');
    const race = payload.MRData.RaceTable!.Races[0];
    return route.fulfill({ json: { MRData: { RaceTable: { season, Races: [{ ...race, LifeCalcWinner: { id: 'norris', name: 'Lando Norris', team: 'McLaren', source: 'Jolpica' } }] } } } });
  });
  await page.goto('/f1/calendar');
  await expect(page.locator('.f1-race-winner')).toContainText('Lando Norris');
  await expect(page.locator('.f1-race-result-stats dd')).toHaveText(['Pending', 'Pending']);
});

test('standings and results adapt to panel width without sideways scrolling', async ({ page }) => {
  for (const width of [320, 390, 600, 760, 820, 1024, 1180, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const geometry: { x: number; width: number; padding: string }[] = [];
    for (const tab of ['drivers', 'teams', 'result']) {
      await page.goto(`/f1/${tab}`);
      const table = page.locator(tab === 'result' ? '.f1-results-table' : '.f1-table');
      await expect(table).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const region = page.locator(tab === 'result' ? '.f1-results-table' : '.f1-table-scroll');
      expect(await region.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
      const card = await page.locator('.f1-card').evaluate(element => ({ x: element.getBoundingClientRect().x, width: element.getBoundingClientRect().width, padding: getComputedStyle(element).paddingLeft }));
      if (tab !== 'result') {
        geometry.push(card);
        await expect(table.locator('.f1-standing-points')).toBeVisible();
        await expect(table.locator('.f1-standing-wins')).toBeVisible();
        await expect(table.locator('.f1-standing-gap')).toBeVisible();
      } else {
        await expect(table.locator('.f1-results-laps')).toHaveText('58');
        await expect(table.locator('.f1-results-time')).toHaveText('1:23:06.801');
        const flag = await table.getByRole('img', { name: 'Australia flag' }).boundingBox();
        expect(flag!.width).toBe(24);
        expect(flag!.height).toBeLessThanOrEqual(17);
      }
    }
    expect(geometry[0]).toEqual(geometry[1]);
  }
});

test('Result has its own route, survives reload, and shares Calendar data', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/f1/')) requests.push(new URL(request.url()).pathname); });
  await page.goto('/f1/calendar');
  await page.evaluate(() => localStorage.setItem('lifecalc.f1.calendar-view', 'table'));
  await page.reload();
  await expect(page.getByRole('tablist', { name: 'F1 views' }).getByRole('tab')).toHaveText(['Dashboard', 'Drivers', 'Teams', 'Calendar', 'Results']);
  await expect(page.getByRole('button', { name: 'Compact table', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Detailed', exact: true })).toHaveCount(0);
  await expect(page.locator('.f1-calendar .f1-race')).toHaveCount(1);
  await expect(page.locator('.f1-results-table')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Calendar', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/\/f1\/result$/);
  await expect(page.getByRole('tab', { name: 'Results', exact: true })).toHaveAttribute('aria-selected', 'true');
  const table = page.locator('.f1-results-table');
  await expect(table.locator('thead th')).toHaveText(['Grand Prix', 'Date', 'Winner', 'Team', 'Laps', 'Time']);
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table.locator('tbody tr')).toContainText('Lando Norris');
  await expect(table.locator('.f1-results-laps')).toHaveText('58');
  await expect(table.locator('.f1-results-time')).toHaveText('1:23:06.801');
  await expect(table.getByRole('img', { name: 'McLaren logo' }).first()).toBeVisible();
  await expect(page.locator('.f1-summary')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.reload();
  await expect(page).toHaveURL(/\/f1\/result$/);
  await expect(page.getByRole('tabpanel', { name: 'Results', exact: true })).toBeVisible();
  await expect(table).toBeVisible();
  await page.getByRole('button', { name: 'Refresh F1 data', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Refresh F1 data', exact: true })).toBeEnabled();
  expect(requests.every(path => /\/(drivers|teams|calendar)$/.test(path))).toBe(true);
  await page.getByLabel('F1 season').selectOption('2025');
  await expect(table.locator('caption')).toContainText('2025');
  await page.goBack();
  await expect(page).toHaveURL(/\/f1\/calendar$/);
  await expect(table).toHaveCount(0);
  await expect(page.locator('.f1-race')).toHaveCount(1);
  await page.goForward();
  await expect(table).toBeVisible();
  await page.getByRole('tab', { name: 'Drivers', exact: true }).click();
  await expect(page.locator('.f1-summary')).toBeVisible();
  await expect(page.getByRole('rowheader', { name: /Lando Norris/ })).toBeVisible();
  await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
  await expect(page.locator('.f1-race')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('race countdown ticks in MYT, retains the started race, then advances after its result', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-11T10:59:58Z') });
  await page.clock.pauseAt(new Date('2026-10-11T10:59:58Z'));
  let finished = false;
  await page.route('**/api/f1/*/calendar*', route => route.fulfill({ json: { MRData: { RaceTable: { season: '2026', Races: [
    { round: '17', raceName: 'Singapore Grand Prix', date: '2026-10-11', time: '12:00:00Z', Circuit: { circuitId: 'marina_bay', circuitName: 'Marina Bay Street Circuit', Location: { country: 'Singapore' } }, ...(finished ? { LifeCalcWinner: { name: 'Lando Norris', team: 'McLaren', source: 'Jolpica' } } : {}) },
    { round: '18', raceName: 'United States Grand Prix', date: '2026-10-25', time: '19:00:00Z', Circuit: { circuitId: 'americas', circuitName: 'Circuit of the Americas', Location: { country: 'USA' } } },
  ] } } } }));
  await page.goto('/f1/drivers');
  const card = page.locator('.f1-next-race');
  await expect(card).toContainText('Singapore Grand Prix');
  await expect(card).toContainText('8:00 pm MYT');
  const digits = card.locator('.f1-countdown-unit strong');
  await expect(digits).toHaveText(['00', '01', '00', '02']);
  await page.clock.runFor(1000);
  await expect(digits).toHaveText(['00', '01', '00', '01']);
  await page.clock.runFor(1000);
  await expect(digits).toHaveText(['00', '01', '00', '00']);
  await page.clock.runFor(1000);
  await expect(digits).toHaveText(['00', '00', '59', '59']);
  // Simulate returning after an hour: one absolute-time update must correct the timer.
  await page.clock.fastForward(3_600_000);
  await expect(card).toContainText('Singapore Grand Prix');
  await expect(card).toContainText('Started · result pending');
  await expect(card.getByRole('timer')).toHaveCount(0);
  await page.reload();
  await expect(card).toContainText('Singapore Grand Prix');
  await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
  await expect(page.locator('.f1-race-next')).toContainText('Singapore Grand Prix');
  await expect(page.locator('.f1-race-next')).toHaveCount(1);
  finished = true;
  await page.getByRole('button', { name: 'Refresh F1 data', exact: true }).click();
  await expect(card).toContainText('United States Grand Prix');
  await expect(digits).toHaveText(['14', '06', '59', '59']);
});

test('countdown effects build towards the start and respect reduced motion', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-10T11:59:59Z') });
  await page.clock.pauseAt(new Date('2026-10-10T11:59:59Z'));
  await page.route('**/api/f1/*/calendar*', route => route.fulfill({ json: { MRData: { RaceTable: { season: '2026', Races: [
    { round: '17', raceName: 'Singapore Grand Prix', date: '2026-10-11', time: '12:00:00Z', Circuit: { circuitId: 'marina_bay', circuitName: 'Marina Bay Street Circuit', Location: { country: 'Singapore' } } },
    { round: '18', raceName: 'United States Grand Prix', date: '2026-10-25', time: '19:00:00Z', Circuit: { circuitId: 'americas', circuitName: 'Circuit of the Americas', Location: { country: 'USA' } } },
  ] } } } }));
  await page.goto('/f1/drivers');
  const card = page.locator('.f1-next-race');
  const countdown = card.locator('.f1-countdown-wrap');
  await expect(countdown).toHaveAttribute('data-stage', 'normal');
  await page.clock.runFor(1000);
  await expect(countdown).toHaveAttribute('data-stage', 'day');
  await page.clock.fastForward(23 * 3_600_000);
  await expect(countdown).toHaveAttribute('data-stage', 'hour');
  await page.clock.fastForward(55 * 60_000);
  await expect(countdown).toHaveAttribute('data-stage', 'five-minutes');
  await expect(countdown.locator('.is-lit')).toHaveCount(1);
  await page.clock.runFor(60_000);
  await expect(countdown.locator('.is-lit')).toHaveCount(2);
  await page.clock.fastForward(3 * 60_000);
  await expect(countdown).toHaveAttribute('data-stage', 'minute');
  await expect(countdown.locator('.is-lit')).toHaveCount(5);
  await page.clock.runFor(1000);
  await expect(countdown.locator('[data-unit="seconds"] strong')).toHaveText('59');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const target of [countdown.locator('[data-unit="seconds"]'), countdown.locator('[data-unit="seconds"] strong')]) {
    expect(await target.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.clock.fastForward(60_000);
  await expect(card).toContainText('Singapore Grand Prix');
  await expect(card).toContainText('Started · result pending');
  await expect(countdown).toHaveCount(0);
});

test('an unconfirmed start time does not invent a countdown', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-05T00:00:00Z') });
  await page.route('**/api/f1/*/calendar*', route => route.fulfill({ json: { MRData: { RaceTable: { season: '2026', Races: [
    { round: '17', raceName: 'Singapore Grand Prix', date: '2026-10-11', Circuit: { circuitId: 'marina_bay', circuitName: 'Marina Bay Street Circuit', Location: { country: 'Singapore' } } },
  ] } } } }));
  await page.goto('/f1/drivers');
  await expect(page.locator('.f1-next-race')).toContainText('time TBC');
  await expect(page.locator('.f1-countdown-pending')).toContainText('start time is confirmed');
  await expect(page.getByRole('timer')).toHaveCount(0);
});

test('completed sprint points and results appear before the Grand Prix without increasing GP wins', async ({ page, isMobile }) => {
  await page.clock.install({ time: new Date('2026-10-10T15:00:00Z') });
  await page.route('**/api/f1/**', route => {
    const tab = new URL(route.request().url()).pathname.split('/').pop()!;
    if (tab === 'calendar') return route.fulfill({ json: { MRData: { RaceTable: { season: '2026', Races: [{ round: '17', raceName: 'Singapore Grand Prix', date: '2026-10-11', time: '12:00:00Z', Circuit: { circuitId: 'marina_bay', circuitName: 'Marina Bay Street Circuit', Location: { country: 'Singapore' } }, LifeCalcSprint: { date: '2026-10-10', time: '09:00:00Z', winner: { id: 'max_verstappen', name: 'Max Verstappen', team: 'Red Bull Racing', source: 'OpenF1', laps: 20, time: '0:39:48.162' } } }] } } } });
    const list = tab === 'drivers' ? { DriverStandings: [{ position: '1', points: '325', wins: '8', Driver: { driverId: 'antonelli', givenName: 'Andrea Kimi', familyName: 'Antonelli', nationality: 'Italian' }, Constructors: [{ constructorId: 'mercedes', name: 'Mercedes' }] }] } : { ConstructorStandings: [{ position: '1', points: '561', wins: '11', Constructor: { constructorId: 'mercedes', name: 'Mercedes', nationality: 'German' } }] };
    return route.fulfill({ json: { MRData: { StandingsTable: { season: '2026', StandingsLists: [{ season: '2026', round: '17', ...list }] } }, LifeCalc: { source: 'OpenF1 + Jolpica', raceName: 'Singapore Grand Prix · Sprint', resultDate: '2026-10-10T09:00:00Z' } } });
  });
  await page.goto('/f1/drivers');
  await expect(page.getByRole('rowheader', { name: /Antonelli/ }).locator('..')).toContainText('325');
  await expect(page.locator('.f1-table tbody td:nth-child(5)')).toHaveText('8');
  await expect(page.locator('.f1-card-heading')).toContainText('Singapore Grand Prix · Sprint');
  await page.getByRole('tab', { name: 'Teams', exact: true }).click();
  await expect(page.locator('.f1-table tbody tr')).toContainText('561');
  await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
  await expect(page.locator('.f1-race-time')).toContainText('Coming soon');
  const sprintToggle = page.getByRole('switch', { name: 'Show sprints' });
  await expect(sprintToggle).not.toBeChecked();
  await expect(page.locator('.f1-race-winner')).toHaveCount(0);
  await sprintToggle.focus();
  await page.keyboard.press('Space');
  await expect(sprintToggle).toBeChecked();
  await expect(page.locator('.f1-race-winner')).toContainText('Sprint winner');
  await expect(page.locator('.f1-race-winner')).toContainText('Max Verstappen');
  await expect(page.locator('.f1-race-result-stats dd')).toHaveText(['20', '0:39:48.162']);
  await page.getByRole('tab', { name: 'Results', exact: true }).click();
  await expect(sprintToggle).not.toBeChecked();
  await expect(page.locator('.f1-results-table')).toHaveCount(0);
  await expect(page.getByText('No completed races yet.', { exact: true })).toBeVisible();
  await sprintToggle.click();
  await expect(page.locator('.f1-results-table tbody tr')).toHaveCount(1);
  await expect(page.locator('.f1-results-table tbody th')).toContainText('Singapore · Sprint');
  await expect(page.locator('.f1-results-date')).toHaveText('10 Oct');
  await expect(page.locator('.f1-upcoming-compact summary')).toContainText('Upcoming races (1)');
  await page.locator('.f1-card').screenshot({ path: `outputs/f1-sprint-result-${isMobile ? 'mobile' : 'desktop'}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await sprintToggle.click();
  await expect(page.locator('.f1-results-table')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
  await expect(sprintToggle).toBeChecked();
  await expect(page.locator('.f1-race-winner')).toHaveCount(1);
  await sprintToggle.click();
  await expect(page.locator('.f1-race-winner')).toHaveCount(0);
  await page.locator('.f1-card').screenshot({ path: `outputs/f1-sprints-hidden-${isMobile ? 'mobile' : 'desktop'}.png` });
  await page.reload();
  await expect(sprintToggle).not.toBeChecked();
});

test('scheduled live race gets a moving outline at start and stops when results arrive', async ({ page, isMobile }) => {
  await page.clock.install({ time: new Date('2026-10-11T11:59:58Z') });
  await page.clock.pauseAt(new Date('2026-10-11T11:59:58Z'));
  let finished = false;
  await page.route('**/api/f1/*/calendar*', route => route.fulfill({ json: { MRData: { RaceTable: { season: '2026', Races: [{
    round: '17', raceName: 'Singapore Grand Prix', date: '2026-10-11', time: '12:00:00Z',
    Circuit: { circuitId: 'marina_bay', circuitName: 'Marina Bay Street Circuit', Location: { country: 'Singapore' } },
    LifeCalcSession: { start: '2026-10-11T12:00:00Z', end: '2026-10-11T14:00:00Z', cancelled: false },
    ...(finished ? { LifeCalcWinner: { id: 'norris', name: 'Lando Norris', team: 'McLaren', source: 'OpenF1', laps: 62, time: '1:40:00.000' } } : {}),
  }] } } }, headers: { 'X-F1-Fetched-At': '2026-10-11T11:59:58Z' } }));
  await page.goto('/f1/calendar');
  const race = page.locator('.f1-race');
  await expect(race.locator('.f1-race-time')).toContainText('Coming soon');
  await expect(page.locator('.f1-race-live')).toHaveCount(0);
  await page.clock.runFor(2000);
  await expect(race).toHaveClass(/f1-race-live/);
  await expect(race.locator('.f1-live-badge')).toHaveText('Live · scheduled');
  await expect(page.locator('.f1-next-race')).toContainText('Live · scheduled');
  await expect(race.locator('.f1-race-result-pending')).toHaveCount(0);
  expect(await race.evaluate(el => getComputedStyle(el, '::before').animationName)).toBe('f1-live-border');
  await page.evaluate(() => window.scrollTo(0, 0));
  await race.screenshot({ path: `outputs/f1-live-${isMobile ? 'mobile' : 'desktop'}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await race.evaluate(el => getComputedStyle(el, '::before').animationName)).toBe('none');
  finished = true;
  await page.getByRole('button', { name: 'Refresh F1 data', exact: true }).click();
  await expect(race.locator('.f1-race-time')).not.toContainText('Completed');
  await expect(page.locator('.f1-race-live')).toHaveCount(0);
  await expect(race.locator('.f1-race-winner')).toContainText('Lando Norris');
});

test('failed refresh preserves points with a visible saved-data warning', async ({ page }) => {
  await page.goto('/f1/drivers');
  await expect(page.getByRole('rowheader', { name: /Lando Norris/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh F1 data' })).toBeEnabled();
  await page.route('**/api/f1/**', (route) => route.fulfill({ status: 503, json: { error: 'The F1 provider is unavailable.' } }));
  await page.getByRole('button', { name: 'Refresh F1 data' }).click();
  await expect.poll(async () => (await page.requests()).some((request) => new URL(request.url()).searchParams.get('refresh') === '1')).toBe(true);
  await expect(page.locator('.f1-status')).toContainText('Showing saved data below.');
  await expect(page.getByRole('rowheader', { name: /Lando Norris/ })).toBeVisible();
});

test('shows the included race and clearly warns when the latest standings are unavailable', async ({ page }) => {
  await page.route('**/api/f1/**', (route) => {
    const [, season, tab] = new URL(route.request().url()).pathname.match(/\/f1\/(\d+)\/(\w+)/)!;
    return route.fulfill({ json: { ...fixture(season, tab), LifeCalc: {
      source: 'Jolpica', warning: 'Latest completed-race standings could not be verified. These points may be behind the latest race.',
    } } });
  });
  await page.goto('/f1/drivers');
  await expect(page.locator('.f1-freshness-warning')).toContainText('may be behind the latest race');
  await expect(page.getByRole('link', { name: 'Check official standings' })).toBeVisible();
});

test('a slow previous season cannot overwrite the newly selected season', async ({ page }) => {
  await page.route('**/api/f1/2024/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const tab = new URL(route.request().url()).pathname.split('/').pop()!;
    await route.fulfill({ json: fixture('2024', tab) });
  });
  await page.goto('/f1/drivers');
  await page.getByLabel('F1 season').selectOption('2024');
  await page.getByLabel('F1 season').selectOption('2025');
  await expect(page.getByRole('cell', { name: /^(Points )?423$/ })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByRole('cell', { name: /^(Points )?423$/ })).toBeVisible();
  await expect(page.locator('.f1-card-heading')).toContainText('2025 season');
});
