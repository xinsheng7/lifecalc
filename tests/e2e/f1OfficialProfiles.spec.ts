import { expect, test } from '@playwright/test';

const teams = [
  ['mercedes', 'Mercedes', 'mercedes'], ['ferrari', 'Ferrari', 'ferrari'], ['mclaren', 'McLaren', 'mclaren'],
  ['red_bull', 'Red Bull Racing', 'red-bull-racing'], ['rb', 'RB F1 Team', 'racing-bulls'], ['alpine', 'Alpine F1 Team', 'alpine'],
  ['haas', 'Haas F1 Team', 'haas'], ['audi', 'Audi', 'audi'], ['cadillac', 'Cadillac', 'cadillac'],
  ['williams', 'Williams', 'williams'], ['aston_martin', 'Aston Martin', 'aston-martin'],
];
test.beforeEach(async ({ page, context }) => {
  await page.addInitScript(() => localStorage.clear());
  await context.route('https://www.formula1.com/en/**', route => route.fulfill({ contentType: 'text/html', body: '<title>Official F1 destination</title>' }));
  await page.route('**/api/f1/**', async route => {
    const parts = new URL(route.request().url()).pathname.split('/'); const season = parts[3], tab = parts[4];
    if (tab === 'calendar') return route.fulfill({ json: { MRData: { RaceTable: { season, Races: [{ round: '1', raceName: 'Australian Grand Prix', date: `${season}-03-08`, time: '04:00:00Z', Circuit: { circuitId: 'albert_park', circuitName: 'Albert Park', Location: { country: 'Australia' } }, LifeCalcWinner: { id: 'antonelli', name: 'Andrea Kimi Antonelli', team: 'Mercedes', source: 'Jolpica', laps: 58, time: '1:23:06.801' } }] } } } });
    const list = tab === 'teams' ? { ConstructorStandings: teams.map(([id, name], i) => ({ position: String(i + 1), points: String(100 - i), wins: '0', Constructor: { constructorId: id, name, nationality: 'British' } })) } : { DriverStandings: [{ position: '1', points: '25', wins: '1', Driver: { driverId: 'antonelli', givenName: 'Andrea Kimi', familyName: 'Antonelli', nationality: 'Italian' }, Constructors: [{ constructorId: 'mercedes', name: 'Mercedes' }] }] };
    await route.fulfill({ json: { MRData: { StandingsTable: { season, StandingsLists: [{ season, round: '1', ...list }] } } } });
  });
});

test('all teams open their official F1 page without a custom profile dialog', async ({ page, context }) => {
  let profileRequests = 0;
  page.on('request', request => { if (/\/api\/f1\/\d+\/team\//.test(request.url())) profileRequests++; });
  await page.goto('/f1/teams');
  for (const [, name, slug] of teams) {
    const link = page.getByRole('rowheader', { name: new RegExp(name) }).getByRole('link');
    await expect(link).toHaveAttribute('href', `https://www.formula1.com/en/teams/${slug}`);
    const popup = context.waitForEvent('page');
    await link.click();
    const destination = await popup;
    await expect(destination).toHaveURL(`https://www.formula1.com/en/teams/${slug}`);
    await destination.close();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  expect(profileRequests).toBe(0);
});

test('drivers and teams stay linked in standings, Calendar and Result', async ({ page, context, isMobile }) => {
  for (const tab of ['drivers', 'calendar', 'result']) {
    await page.goto(`/f1/${tab}`);
    const panel = page.getByRole('tabpanel');
    const driver = panel.locator('.f1-driver-link:visible').first();
    const team = panel.locator('.f1-team-link:visible').first();
    await expect(driver).toHaveAttribute('href', 'https://www.formula1.com/en/drivers/kimi-antonelli');
    await expect(team).toHaveAttribute('href', 'https://www.formula1.com/en/teams/mercedes');
    await driver.focus();
    const popup = context.waitForEvent('page');
    await page.keyboard.press('Enter');
    const destination = await popup;
    await expect(destination).toHaveURL('https://www.formula1.com/en/drivers/kimi-antonelli');
    await destination.close();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `outputs/f1-official-${tab}-${isMobile ? 'mobile' : 'desktop'}.png`, animations: 'disabled' });
  }
});

test('mixed provider team names display Red Bull Racing for GP and sprint winners at every width', async ({ page }, testInfo) => {
  await page.clock.install({ time: new Date('2026-10-15T12:00:00Z') });
  await page.route('**/api/f1/*/calendar*', route => route.fulfill({ json: { MRData: { RaceTable: { season: '2026', Races: [
    { round: '17', raceName: 'Singapore Grand Prix', date: '2026-10-11', time: '12:00:00Z', Circuit: { circuitId: 'marina_bay', circuitName: 'Marina Bay Street Circuit', Location: { country: 'Singapore' } },
      LifeCalcWinner: { id: 'max_verstappen', name: 'Max Verstappen', team: 'Red Bull Racing', source: 'OpenF1', laps: 62, time: '1:42:00.785' },
      LifeCalcSprint: { date: '2026-10-10', time: '09:00:00Z', winner: { id: 'max_verstappen', name: 'Max Verstappen', team: 'Red Bull', source: 'Jolpica', laps: 20, time: '0:39:48.162' } } },
  ] } } } }));
  await page.goto('/f1/result');
  const toggle = page.getByRole('switch', { name: 'Show sprints' });
  await toggle.check();
  const rows = page.locator('.f1-results-table tbody tr');
  await expect(rows).toHaveCount(2);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const row of await rows.all()) {
      const team = row.locator('.f1-team-link:visible');
      await expect(team).toHaveText('Red Bull Racing');
      await expect(team).toHaveAttribute('aria-label', 'Red Bull Racing — official F1 team profile (opens in a new tab)');
      await expect(team).toHaveAttribute('href', 'https://www.formula1.com/en/teams/red-bull-racing');
      await expect(row.locator('.f1-driver-link')).toHaveText('Max Verstappen');
      expect(await team.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await expect(rows.locator('.f1-results-laps')).toHaveText(['20', '62']);
    await expect(rows.locator('.f1-results-time')).toHaveText(['0:39:48.162', '1:42:00.785']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`red-bull-results-${width}.png`), fullPage: true, animations: 'disabled' });
  }
  await toggle.uncheck();
  await expect(rows).toHaveCount(1);
});
