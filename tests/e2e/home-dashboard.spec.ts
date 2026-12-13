import { expect, test } from '@playwright/test';
import { FOOTBALL_COMPETITIONS } from '../../src/data/footballCompetitions';
import { DEFAULT_TRAVEL_STATE } from '../../src/state/defaults';
import { expectVerticallyCentered } from './layout-assertions';

test.beforeEach(async ({ page }) => {
  // Every personal-data request stays in this fixture, never in the user's database.
  const entries: Record<string, string | null> = {};
  const now = Date.now();
  const fetchedAt = new Date(now).toISOString();
  const nbaRefreshAt = new Date(now + 60_000).toISOString();
  const windowStart = new Date(now - 7 * 86_400_000).toISOString();
  const windowEnd = new Date(now + 31 * 86_400_000).toISOString();
  const sixersGameDate = new Date(now + 8 * 3600_000).toISOString();
  const madridMatchDate = new Date(now + 28 * 3600_000).toISOString();
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  await page.route('**/api/storage/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 0 } });
    if (pathname.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, change] of Object.entries(changes)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(pathname.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.route('**/api/f1/**', route => {
    const path = new URL(route.request().url()).pathname.split('/');
    const tab = path.at(-1), season = path.at(-2);
    return route.fulfill({ json: tab === 'calendar' ? { MRData: { RaceTable: { season, Races: [{
      round: '18', raceName: 'Test Grand Prix', date: '2026-12-01', time: '12:00:00Z',
      Circuit: { circuitName: 'Test Circuit', Location: { country: 'Japan' } },
    }] } } } : { MRData: { StandingsTable: { season, StandingsLists: [{ season, round: '17',
      [tab === 'drivers' ? 'DriverStandings' : 'ConstructorStandings']: [{
        position: '1', points: '250', wins: '4',
        Driver: { driverId: 'norris', givenName: 'Lando', familyName: 'Norris', nationality: 'British' },
        Constructor: { constructorId: 'mclaren', name: 'McLaren', nationality: 'British' },
        Constructors: [{ constructorId: 'mclaren', name: 'McLaren' }],
      }],
    }] } } }, headers: { 'X-F1-Fetched-At': new Date().toISOString() } });
  });
  await page.route('**/api/nba**', route => route.fulfill({
    json: {
      version: 1,
      teamCoverage: 'league',
      source: 'ESPN',
      fetchedAt,
      refreshAt: nbaRefreshAt,
      windowStart,
      windowEnd,
      cached: false,
      coverage: '30',
      currentPhase: 'regular',
      games: [{
        id: '401800001',
        date: sixersGameDate,
        timeConfirmed: true,
        home: { id: '20', name: 'Philadelphia 76ers', abbreviation: 'PHI', logo: 'https://a.espncdn.com/i/teamlogos/nba/500/phi.png' },
        away: { id: '2', name: 'Boston Celtics', abbreviation: 'BOS', logo: 'https://a.espncdn.com/i/teamlogos/nba/500/bos.png' },
        state: 'pre',
        status: 'Scheduled',
        statusCode: 'STATUS_SCHEDULED',
        seasonType: 'regular',
      }],
    },
  }));
  await page.route('**/api/football**', route => route.fulfill({
    json: {
      source: 'ESPN',
      checkedAt: fetchedAt,
      windowStart,
      windowEnd,
      competitions: FOOTBALL_COMPETITIONS.map((competition) => ({
        id: competition.id,
        fetchedAt,
        validation: 'passed',
        cached: false,
        stale: false,
        matches: competition.id === 'esp.1' ? [{
          id: 'esp.1:700001',
          competition: 'esp.1',
          date: madridMatchDate,
          timeConfirmed: true,
          verification: 'reported',
          home: { id: '86', name: 'Real Madrid', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/86.png' },
          away: { id: '83', name: 'FC Barcelona', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/83.png' },
          state: 'pre',
          status: 'Upcoming',
        }] : [],
      })),
    },
  }));
});

test('responsive overview keeps navigation and every card contained', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.getByText('Test Grand Prix', { exact: true })).toBeVisible();
  await expect(page.locator('.dashboard-f1-person strong')).toHaveText(['Lando Norris', 'McLaren']);
  await expect(page.getByRole('region', { name: 'Next games' })).toContainText('Boston Celtics');
  await expect(page.getByRole('region', { name: 'Next games' })).toContainText('FC Barcelona');
  for (const width of [320, 360, 390, 719, 720, 768, 900, 1024, 1100, 1199, 1200, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.locator('.dashboard-module-card, .dashboard-kpis').evaluateAll(elements => elements.filter(el => el.scrollWidth > el.clientWidth + 1).length), `Card overflow at ${width}`).toBe(0);
    if ([360, 390, 768, 1024, 1440].includes(width)) {
      const slotHeads = page.locator('.dashboard-game-slot-head');
      for (const index of [0, 1]) {
        const head = slotHeads.nth(index);
        await expectVerticallyCentered(head, head.locator('.dashboard-game-eyebrow-group, .dashboard-game-open'), `Slot ${index} head at ${width}`);
      }
    }
    if (width < 720) {
      await expect(page.getByRole('navigation', { name: 'Mobile workspace navigation' })).toBeVisible();
      await expect(page.locator('.app-sidebar')).not.toBeVisible();
    } else {
      await expect(page.locator('.app-sidebar')).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Mobile workspace navigation' })).not.toBeVisible();
      await expect(page.locator('.app-sidebar').getByRole('link', { name: /Home/ })).toHaveAttribute('aria-current', 'page');
      expect((await page.locator('.app-sidebar').boundingBox())!.width).toBe(width < 1200 ? 76 : 248);
    }
    await expect(page.locator('.global-storage-status')).toHaveCount(1);
    await expect(page.locator('.global-storage-status')).toContainText('Saved locally');
    expect(await page.getByRole('button', { name: 'Quick actions', exact: true }).evaluate(el => getComputedStyle(el.parentElement!).position)).toBe('relative');
    if (testInfo.project.name === 'desktop-chrome' && [390, 768, 1100, 1440].includes(width)) {
      await page.screenshot({ path: `outputs/home-dashboard-dark-${width}.png`, fullPage: true });
    }
  }
});

test('light theme and reduced motion keep the overview and shortcuts usable', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'light'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.dashboard-f1-person strong')).toHaveText(['Lando Norris', 'McLaren']);
  expect(await page.locator('html').evaluate(el => getComputedStyle(el).scrollBehavior)).toBe('auto');
  await page.getByRole('button', { name: 'Open Finance details' }).click();
  await expect(page).toHaveURL(/\/finance\/overview/);
  await page.goBack();
  await page.getByRole('button', { name: 'Open Travel details' }).click();
  await expect(page).toHaveURL(/\/travel\/budget/);
  await page.goBack();
  await page.getByRole('button', { name: 'Open NBA details' }).click();
  await expect(page).toHaveURL(/\/nba/);
  await page.goBack();
  await page.getByRole('button', { name: 'Open Football details' }).click();
  await expect(page).toHaveURL(/\/football/);
  await page.goBack();
  await page.getByRole('button', { name: /Open F1 details/ }).click();
  await expect(page).toHaveURL(/\/f1\/drivers/);
  await page.goBack();
  await page.getByRole('button', { name: /Test Grand Prix/ }).click();
  await expect(page).toHaveURL(/\/f1\/calendar/);
  await page.goBack();
  if (testInfo.project.name === 'desktop-chrome') await page.screenshot({ path: 'outputs/home-dashboard-light-1440.png', fullPage: true });
});

test('next games card replaces Quick what-if and shows 76ers and Real Madrid schedules', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.global-storage-status')).toContainText('Saved locally');
  await expect(page.getByRole('region', { name: /Quick what-if/i })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Try a quick what-if/i })).toHaveCount(0);
  const gamesCard = page.getByRole('region', { name: 'Next games' });
  await expect(gamesCard).toBeVisible();
  await expect(gamesCard).toContainText('76ers');
  await expect(gamesCard).toContainText('Boston Celtics');
  await expect(gamesCard).toContainText('Real Madrid');
  await expect(gamesCard).toContainText('FC Barcelona');
  await expect(gamesCard.getByRole('timer')).toHaveCount(2);
  await expect(gamesCard.locator('.dashboard-game-datetime')).toHaveCount(2);
  const firstHead = gamesCard.locator('.dashboard-game-slot-head').first();
  await expectVerticallyCentered(firstHead, firstHead.locator('.dashboard-game-open'), 'NBA nav button');
  const firstMatchup = gamesCard.locator('.dashboard-game-matchup').first();
  await expectVerticallyCentered(firstMatchup, firstMatchup.locator('.dashboard-game-side').first(), '76ers matchup side');
});

test('commute synergy banner is disabled and solo trips avoid misleading repetition', async ({ page }) => {
  const travel = { ...DEFAULT_TRAVEL_STATE, budget: { ...DEFAULT_TRAVEL_STATE.budget, paxCount: 1 } };
  await page.route('**/api/storage/lifecalc.travel', route => route.fulfill({ json: { found: true, value: JSON.stringify(travel) } }));
  await page.goto('/');
  await expect(page.locator('.dashboard-synergy-card')).toHaveCount(0);
  await expect(page.locator('.dashboard-travel-card')).toContainText('1 traveler');
  await expect(page.locator('.dashboard-travel-card')).not.toContainText('Cost per person');
  await expect(page.locator('.dashboard-travel-card')).not.toContainText('Total trip');
});

test('menus support keyboard navigation, dismissal and focus restoration', async ({ page }) => {
  await page.goto('/');
  const quick = page.getByRole('button', { name: 'Quick actions', exact: true });
  await quick.focus();
  await quick.press('Enter');
  await expect(page.getByRole('menuitem', { name: /Open parking records/ })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem', { name: /Open trip budget/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(quick).toBeFocused();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  const more = page.getByRole('button', { name: 'More', exact: true });
  await more.click();
  const dialog = page.getByRole('dialog', { name: 'More workspaces' });
  const close = dialog.getByRole('button', { name: 'Close more menu' });
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Always show scrollbars' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await more.click();
  await dialog.getByRole('link', { name: /Goals/ }).click();
  await expect(page).toHaveURL(/\/goals/);
  await expect(dialog).not.toBeVisible();
  await more.click();
  await expect(dialog.getByRole('link', { name: /Goals/ })).toHaveAttribute('aria-current', 'page');
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(dialog).not.toBeVisible();
});
