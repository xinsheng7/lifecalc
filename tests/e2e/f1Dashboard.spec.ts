import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

function fixture(tab: string, beforeSprint = false) {
  if (tab === 'calendar') return { MRData: { RaceTable: { season: '2026', Races: [
    ...Array.from({ length: 16 }, (_, i) => ({ round: String(i + 1), raceName: `Completed race ${i + 1}`, date: `2026-09-${String(i + 1).padStart(2, '0')}`, Circuit: { circuitName: 'Circuit', Location: { country: 'UK' } } })),
    ...['Singapore', 'United States', 'Mexico City', 'Brazilian', 'Las Vegas', 'Qatar', 'Abu Dhabi'].map((name, i) => ({ round: String(17 + i), raceName: `${name} Grand Prix`, date: ['2026-10-11', '2026-10-25', '2026-11-01', '2026-11-08', '2026-11-22', '2026-11-29', '2026-12-06'][i], time: '12:00:00Z', Circuit: { circuitName: `${name} Circuit`, Location: { country: ['Singapore', 'USA', 'Mexico', 'Brazil', 'USA', 'Qatar', 'UAE'][i] } }, ...(i === 0 ? { Sprint: { date: '2026-10-10', time: '09:00:00Z' } } : {}) })),
  ] } } };
  const rows = [
    ['antonelli', 'Andrea Kimi', 'Antonelli', 'Mercedes', 325, 8], ['russell', 'George', 'Russell', 'Mercedes', 236, 3],
    ['hamilton', 'Lewis', 'Hamilton', 'Ferrari', 221, 1], ['leclerc', 'Charles', 'Leclerc', 'Ferrari', 197, 1],
    ['max_verstappen', 'Max', 'Verstappen', 'Red Bull Racing', 196, 1], ['norris', 'Lando', 'Norris', 'McLaren', 189, 2],
    ['piastri', 'Oscar', 'Piastri', 'McLaren', 128, 0],
    ...Array.from({ length: 16 }, (_, i) => [`other${i}`, 'Other', `Driver ${i + 1}`, 'Team', 0, 0]),
  ];
  return { MRData: { StandingsTable: { season: '2026', StandingsLists: [{ season: '2026', round: '16', [tab === 'drivers' ? 'DriverStandings' : 'ConstructorStandings']: tab === 'drivers' ? rows.map(([id, givenName, familyName, team, points, wins], i) => ({ position: String(i + 1), points: String(points), wins: String(wins), Driver: { driverId: id, givenName, familyName, nationality: 'British' }, Constructors: [{ name: team }] })) : [{ position: '1', points: '561', wins: '11', Constructor: { constructorId: 'mercedes', name: 'Mercedes', nationality: 'German' } }] }] } }, LifeCalc: { source: 'OpenF1 + Jolpica', raceName: beforeSprint ? 'Bahrain Grand Prix' : 'Singapore Grand Prix · Sprint', resultDate: beforeSprint ? '2026-10-04T07:00:00Z' : '2026-10-10T09:00:00Z' } };
}
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-10T15:30:00Z'));
  await page.addInitScript(() => localStorage.clear());
  await page.route('**/api/storage/**', route => route.fulfill({ json: route.request().url().endsWith('/status') ? { initialized: true, keyCount: 0 } : { found: false, value: null, saved: true } }));
  await page.route('**/api/f1/**', route => route.fulfill({ json: fixture(new URL(route.request().url()).pathname.split('/').at(-1)!), headers: { 'X-F1-Fetched-At': '2026-10-10T15:30:00Z' } }));
});

test('championship refinement balances cards and keeps run-in readable across container widths', async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  await mkdir('outputs/f1-responsive-refinement', { recursive: true });
  const sizes = isMobile
    ? [{ width: 320, height: 740 }, { width: 390, height: 844 }, { width: 844, height: 390 }]
    : [{ width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1199, height: 900 }, { width: 1200, height: 900 }, { width: 1440, height: 1000 }, { width: 1920, height: 1080 }];
  for (const size of sizes) {
    await page.setViewportSize(size);
    await page.goto('/f1/dashboard');
    await expect(page.getByRole('button', { name: 'Compact standings', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Cards', exact: true }).click();
    const cards = page.locator('.f1-title-contenders > article');
    await expect(cards).toHaveCount(6);
    const width = await page.locator('.f1-title-dashboard').evaluate(el => el.getBoundingClientRect().width);
    const rows = await cards.evaluateAll(elements => {
      const result: number[] = [];
      let lastTop = -Infinity;
      for (const el of elements) {
        const top = el.getBoundingClientRect().top;
        if (Math.abs(top - lastTop) > 1) { result.push(0); lastTop = top; }
        result[result.length - 1]++;
      }
      return result;
    });
    expect(rows).toEqual(width >= 920 ? [3, 3] : width >= 600 ? [2, 2, 2] : [1, 1, 1, 1, 1, 1]);
    const alignment = await cards.evaluateAll(elements => elements.map(el => ({
      top: el.getBoundingClientRect().top,
      metrics: el.querySelector('dl')!.getBoundingClientRect().top,
      action: el.querySelector('.f1-contender-action')!.getBoundingClientRect().bottom,
    })));
    for (const card of alignment) for (const peer of alignment.filter(peer => Math.abs(peer.top - card.top) < 1)) {
      expect(Math.abs(peer.metrics - card.metrics)).toBeLessThanOrEqual(1);
      expect(Math.abs(peer.action - card.action)).toBeLessThanOrEqual(1);
    }
    await expect(page.locator('.f1-dashboard-basis')).toContainText('Through Singapore GP · Sprint · R17');
    const runIn = page.locator('.f1-run-in-table');
    await expect(runIn.getByRole('columnheader')).toHaveText(['Race', 'Points left', 'Lead needed']);
    await expect(runIn.locator('tbody tr').first().locator('td')).toHaveText(['150', '151+']);
    expect(await runIn.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await expect(page.locator('.f1-methodology')).not.toHaveAttribute('open');
    await page.evaluate(() => document.fonts.ready);
    // Bring lazy portraits and flags into view before the full-page capture.
    for (const card of await cards.all()) await card.scrollIntoViewIfNeeded();
    await runIn.scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator('.f1-title-dashboard img').evaluateAll(images => images.every(img => (img as HTMLImageElement).complete))).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `outputs/f1-responsive-refinement/dashboard-${size.width}x${size.height}.png`, fullPage: true, scale: 'css' });
    await page.getByRole('button', { name: 'Compact standings', exact: true }).click();
    expect(await page.locator('.f1-title-contenders').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test('contender layout adapts to different counts without empty final-row slots', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Wide container count coverage.');
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const count of [2, 4, 5, 7, 10]) {
    await page.route('**/api/f1/**/drivers*', route => {
      const data = fixture('drivers');
      const rows = data.MRData.StandingsTable!.StandingsLists[0].DriverStandings!;
      rows.forEach((row, index) => { row.points = String(index === 0 ? 325 : index < count ? 200 : 0); });
      return route.fulfill({ json: data });
    });
    await page.goto('/f1/dashboard');
    await expect(page.locator('.f1-title-driver')).toHaveCount(count);
    const coverage = await page.locator('.f1-title-contenders').evaluate(grid => {
      const rows = new Map<number, number>();
      for (const card of grid.children) {
        const box = card.getBoundingClientRect();
        rows.set(box.top, (rows.get(box.top) ?? -12) + box.width + 12);
      }
      return [...rows.values()].map(width => Math.abs(width - grid.getBoundingClientRect().width));
    });
    expect(coverage.every(gap => gap <= 1)).toBe(true);
  }
});

test('leader cards show sourced secondary stats without narrow-screen overflow', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mkdir('outputs/f1-leader-stats', { recursive: true });
  await page.route('**/api/f1/2026/teams*', route => route.fulfill({ json: { MRData: { StandingsTable: { season: '2026', StandingsLists: [{ season: '2026', round: '16', ConstructorStandings: [
    { position: '1', points: '561', wins: '11', Constructor: { constructorId: 'mercedes', name: 'Mercedes', nationality: 'German' } },
    { position: '2', points: '474', wins: '2', Constructor: { constructorId: 'ferrari', name: 'Ferrari', nationality: 'Italian' } },
  ] }] } } } }));
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
    for (const width of isMobile ? [360, 390] : [966, 1384]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/f1/drivers');
      const cards = page.locator('.f1-summary > .f1-team-themed');
      const driver = cards.nth(0).locator('.f1-summary-secondary');
      const team = cards.nth(1).locator('.f1-summary-secondary');
      await expect(driver).toContainText('Gap to P2+89');
      await expect(driver).toContainText('TeamMercedes');
      await expect(team).toContainText('Gap to P2+87');
      await expect(team).toContainText('Antonelli / Russell');
      await expect(cards.nth(0).locator('.f1-summary-person')).toContainText('Kimi Antonelli');
      await expect(cards.nth(0).locator('.f1-driver-link')).toHaveAttribute('aria-label', 'Andrea Kimi Antonelli — official F1 profile (opens in a new tab)');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      for (const footer of [driver, team]) expect(await footer.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.locator('.f1-summary').screenshot({ path: `outputs/f1-leader-stats/${theme}-${width}.png` });
    }
  }
  // Older or incomplete seasons must not invent a gap or a driver lineup.
  await page.route('**/api/f1/2026/drivers*', route => route.fulfill({ json: { MRData: { StandingsTable: { season: '2026', StandingsLists: [] } } } }));
  await page.route('**/api/f1/2026/teams*', route => route.fulfill({ json: fixture('teams') }));
  await page.getByRole('button', { name: 'Refresh F1 data', exact: true }).click();
  await expect(page.locator('.f1-summary-secondary')).toHaveCount(1);
  await expect(page.locator('.f1-summary-secondary dd')).toHaveText(['—', '—']);
});

test('leader status separates included race from data check and opens accessible details', async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await page.clock.setFixedTime(new Date('2026-10-12T07:00:00Z'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mkdir('outputs/f1-standings-status', { recursive: true });
  await page.route('**/api/f1/**', route => {
    const tab = new URL(route.request().url()).pathname.split('/').at(-1)!;
    const data = fixture(tab);
    if (tab === 'calendar') {
      // Only future races are needed for this card-layout check.
      data.MRData.RaceTable!.Races = data.MRData.RaceTable!.Races.filter(row => row.date > '2026-10-12');
    } else {
      data.LifeCalc = { source: 'OpenF1 + Jolpica', raceName: 'Singapore Grand Prix', resultDate: '2026-10-11T12:00:00Z' };
    }
    return route.fulfill({ json: data, headers: { 'X-F1-Fetched-At': '2026-10-12T06:30:00Z' } });
  });
  // Add the included race to the calendar. Its R17 differs from archive R16.
  await page.route('**/api/f1/2026/calendar*', route => route.fulfill({ json: { MRData: { RaceTable: { season: '2026', Races: [
    { round: '17', raceName: 'Singapore Grand Prix', date: '2026-10-11', time: '12:00:00Z', Circuit: { circuitName: 'Marina Bay Street Circuit', Location: { country: 'Singapore' } }, LifeCalcWinner: { name: 'Andrea Kimi Antonelli', team: 'Mercedes', source: 'Jolpica' } },
    { round: '18', raceName: 'United States Grand Prix', date: '2026-10-25', time: '19:00:00Z', Circuit: { circuitId: 'americas', circuitName: 'Circuit of the Americas', Location: { country: 'USA' } } },
  ] } } } }));
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
    for (const width of isMobile ? [360, 390, 844] : [768, 966, 1024, 1200, 1384, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto('/f1/drivers');
      const statuses = page.locator('.f1-standings-status');
      await expect(statuses).toHaveCount(2);
      await expect(page.locator('.f1-standings-through')).toHaveText(['Through Singapore GP · R17', 'Through Singapore GP · R17']);
      const iconGap = await statuses.first().evaluate(el => el.querySelector('.f1-standings-through')!.getBoundingClientRect().left - el.querySelector('.f1-standings-cache')!.getBoundingClientRect().right);
      expect(iconGap).toBe(6);
      await expect(page.locator('.f1-summary-score')).not.toContainText(['saved data', 'saved data']);
      const cards = await page.locator('.f1-summary > :is(div, a)').evaluateAll(elements => elements.map(el => ({
        top: el.getBoundingClientRect().top, height: el.getBoundingClientRect().height,
        footer: el.querySelector('.f1-summary-secondary')?.getBoundingClientRect().top,
      })));
      for (const card of cards) for (const peer of cards.filter(peer => Math.abs(peer.top - card.top) < 1)) {
        expect(Math.abs(peer.height - card.height)).toBeLessThanOrEqual(1);
        if (card.footer !== undefined && peer.footer !== undefined) expect(Math.abs(peer.footer - card.footer)).toBeLessThanOrEqual(1);
      }
      await expect(page.locator('.f1-next-race .f1-country-flag')).toHaveAttribute('alt', 'USA flag');
      await expect(page.locator('.f1-next-race .f1-summary-track')).toHaveAttribute('src', '/f1/tracks_outline/americas.png');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      if (isMobile) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `outputs/f1-standings-status/${theme}-${width}-page.png`, fullPage: true, scale: 'css' });
      } else await page.locator('.f1-summary').screenshot({ path: `outputs/f1-standings-status/${theme}-${width}.png`, scale: 'css' });
      const button = statuses.first();
      await button.scrollIntoViewIfNeeded();
      const details = page.getByRole('region', { name: 'Driver standings data details', exact: true });
      if (isMobile) await button.tap(); else await button.hover();
      await expect(details).toBeVisible();
      await expect(details).toContainText('Latest included resultSingapore Grand Prix · Round 17');
      await expect(details).toContainText('Race date11 Oct 2026 MYT');
      await expect(details).toContainText('Data checked12 Oct 2026 · 2:30 pm MYT');
      await expect(details).toContainText('provider round 16');
      expect(await details.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `outputs/f1-standings-status/${theme}-${width}-details.png` });
      await page.keyboard.press('Escape');
      await expect(details).not.toBeVisible();
      await button.blur();
      await button.focus();
      await expect(details).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(details).not.toBeVisible();
      await button.click();
      await expect(details).toBeVisible();
      await page.locator('.f1-summary-person').first().click();
      await expect(details).not.toBeVisible();
    }
  }
  await page.route('**/api/f1/**', route => route.fulfill({ status: 503, json: { error: 'Provider temporarily unavailable' } }));
  await page.getByRole('button', { name: 'Refresh F1 data', exact: true }).click();
  for (const icon of await page.locator('.f1-standings-cache').all()) {
    await expect(icon).toHaveAttribute('aria-label', 'Cached');
    await expect(icon).toHaveText('');
  }
});
test('contender profile links open official F1 without opening the scenario dialog', async ({ page, context }) => {
  await context.route('https://www.formula1.com/en/**', route => route.fulfill({ contentType: 'text/html', body: '<title>Official F1 destination</title>' }));
  await page.goto('/f1/dashboard');
  const contender = page.locator('.f1-title-driver').first();
  for (const [selector, url] of [['.f1-driver-link', 'https://www.formula1.com/en/drivers/kimi-antonelli'], ['.f1-team-link', 'https://www.formula1.com/en/teams/mercedes']]) {
    const popup = context.waitForEvent('page');
    await contender.locator(selector).click();
    const destination = await popup;
    await expect(destination).toHaveURL(url);
    await destination.close();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await contender.getByRole('button', { name: 'Andrea Kimi Antonelli WDC scenarios', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('dashboard shows remaining points, contenders and decision window without mobile overflow', async ({ page, isMobile }) => {
  await page.goto('/f1/dashboard');
  await expect(page.getByRole('tab', { name: 'Dashboard', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Championship dashboard', exact: true })).toBeVisible();
  await expect(page.getByTestId('title-races')).toHaveText('7');
  await expect(page.getByTestId('title-sprints')).toHaveText('0');
  await expect(page.getByTestId('title-points')).toHaveText('175');
  await expect(page.getByTestId('title-contenders')).toHaveText('6');
  await expect(page.locator('.f1-title-window h3')).toHaveText(['United States Grand Prix', 'Abu Dhabi Grand Prix']);
  await expect(page.locator('.f1-title-driver')).toHaveCount(6);
  await expect(page.locator('.f1-run-in-table tbody tr')).toHaveCount(7);
  await expect(page.locator('.f1-title-clinch')).toContainText('View clinch conditions');
  await page.locator('.f1-title-eliminated summary').click();
  await expect(page.locator('.f1-title-eliminated')).toContainText('Oscar Piastri');
  await expect(page.locator('.f1-title-eliminated')).toContainText('ceiling 303');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `outputs/f1-dashboard-${isMobile ? 'mobile' : 'desktop'}.png`, fullPage: true });
  await page.getByRole('tab', { name: 'Dashboard', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/\/f1\/drivers/);
});
test('dashboard retains unincorporated sprint points and warns about delayed standings', async ({ page }) => {
  await page.route('**/api/f1/**', route => route.fulfill({ json: fixture(new URL(route.request().url()).pathname.split('/').at(-1)!, true) }));
  await page.goto('/f1/dashboard');
  await expect(page.getByTestId('title-points')).toHaveText('183');
  await expect(page.getByTestId('title-sprints')).toHaveText('1');
  await expect(page.locator('.f1-title-dashboard [role="status"]')).toContainText('not yet included in these standings');
});

test('earliest clinch card opens race-specific conditions and restores keyboard focus', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mkdir('outputs/f1-clinch', { recursive: true });
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
    await page.goto('/f1/dashboard');
    const trigger = page.getByRole('button', { name: 'Andrea Kimi Antonelli clinch conditions at United States Grand Prix', exact: true });
    // The date/name area, not just the text action, opens the same native dialog.
    const cardHeading = page.locator('.f1-title-clinch h3');
    await cardHeading.scrollIntoViewIfNeeded();
    const headingBounds = (await cardHeading.boundingBox())!;
    await page.mouse.click(headingBounds.x + headingBounds.width / 2, headingBounds.y + headingBounds.height / 2);
    const dialog = page.getByRole('dialog', { name: 'Andrea Kimi Antonelli’s path to the title', exact: true });
    const close = dialog.getByRole('button', { name: 'Close clinch conditions' });
    await expect(close).toBeFocused();
    await expect(dialog.locator('.f1-clinch-sessions li')).toHaveCount(2);
    await expect(dialog.locator('.f1-clinch-key-rivals li')).toHaveCount(2);
    await expect(dialog.locator('.f1-clinch-key-rivals li').first()).toContainText('George Russell');
    await expect(dialog.locator('.f1-clinch-key-rivals li').first()).toContainText('≤ 14 pts');
    await expect(dialog.locator('.f1-clinch-outcome')).toContainText('375 pts');
    const calculations = dialog.locator('.f1-clinch-calculations');
    await expect(calculations).not.toHaveAttribute('open');
    await expect(dialog.locator('.f1-clinch-rivals')).not.toBeVisible();
    const body = dialog.getByRole('region', { name: 'Clinch conditions', exact: true });
    expect(await body.evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('none');
    expect(await body.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `outputs/f1-clinch/${theme}-${isMobile ? 'mobile' : 'desktop'}-top.png` });
    await calculations.locator('summary').focus();
    await calculations.locator('summary').press('Enter');
    await expect(calculations).toHaveAttribute('open');
    await expect(dialog.locator('.f1-clinch-total')).toContainText('325 current points + 50 earned = 375 points');
    await expect(dialog.locator('.f1-clinch-rivals li')).toHaveCount(5);
    await expect(dialog.locator('.f1-clinch-rivals li').first()).toContainText('At most +14');
    await expect(dialog.locator('.f1-clinch-rivals li').first()).toContainText('loses on GP wins');
    const pagePosition = await page.evaluate(() => window.scrollY);
    await body.focus();
    await body.press('End');
    await expect.poll(() => body.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(1);
    await expect(dialog.getByRole('heading', { name: 'Snapshot & assumptions' })).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(pagePosition);
    await page.screenshot({ path: `outputs/f1-clinch/${theme}-${isMobile ? 'mobile' : 'desktop'}-bottom.png` });
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
    await trigger.press('Enter');
    await expect(dialog).toBeVisible();
    await close.click();
    await expect(trigger).toBeFocused();
  }
});
test('dashboard explains historical scoring limitations', async ({ page }) => {
  await page.goto('/f1/dashboard');
  await expect(page.getByTestId('title-points')).toHaveText('175');
  await page.route('**/api/f1/2024/**', route => {
    const payload = JSON.parse(JSON.stringify(fixture(new URL(route.request().url()).pathname.split('/').at(-1)!)).replaceAll('2026', '2024'));
    return route.fulfill({ json: payload });
  });
  await page.getByLabel('F1 season').selectOption('2024');
  await expect(page.getByText('Championship calculations are available for 2025 onwards.', { exact: false })).toBeVisible();
  await expect(page.getByTestId('title-points')).toHaveCount(0);
});

test('single-race clinch shows only decisive rivals and real finishing positions', async ({ page, isMobile }) => {
  await page.clock.setFixedTime(new Date('2026-10-12T12:00:00Z'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/f1/2026/drivers*', route => {
    const data = fixture('drivers');
    data.LifeCalc!.resultDate = '2026-10-11T12:00:00Z';
    const points: Record<string, number> = { antonelli: 340, russell: 238, hamilton: 229, max_verstappen: 221, leclerc: 215, norris: 201 };
    for (const row of data.MRData.StandingsTable!.StandingsLists[0].DriverStandings!) {
      if (points[row.Driver.driverId] !== undefined) row.points = String(points[row.Driver.driverId]);
    }
    return route.fulfill({ json: data });
  });
  await mkdir('outputs/f1-clinch', { recursive: true });
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
    for (const width of isMobile ? [360, 390, 768] : [1000, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/f1/dashboard');
      await page.getByRole('button', { name: 'Andrea Kimi Antonelli clinch conditions at United States Grand Prix', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Andrea Kimi Antonelli’s path to the title', exact: true });
      await expect(dialog.locator('.f1-clinch-sessions li')).toHaveCount(1);
      const keyRivals = dialog.locator('.f1-clinch-key-rivals li');
      await expect(keyRivals).toHaveCount(2);
      await expect(keyRivals.nth(0)).toContainText('George Russell');
      await expect(keyRivals.nth(0)).toContainText('P9 or lower');
      await expect(keyRivals.nth(1)).toContainText('Lewis Hamilton');
      await expect(keyRivals.nth(1)).toContainText('P5 or lower');
      await expect(keyRivals.nth(1)).toContainText('10 points or fewer');
      await expect(dialog.locator('.f1-clinch-outcome')).toContainText('365 pts');
      const body = dialog.getByRole('region', { name: 'Clinch conditions', exact: true });
      expect(await body.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      expect(await body.evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('none');
      await page.screenshot({ path: `outputs/f1-clinch/single-race-${theme}-${width}.png` });
      const calculations = dialog.locator('.f1-clinch-calculations');
      await calculations.locator('summary').click();
      await expect(calculations).toHaveAttribute('open');
      await expect(calculations.locator('.f1-clinch-rivals li')).toHaveCount(5);
      await expect(calculations.locator('.f1-clinch-rivals li').nth(1)).toContainText('At most +11');
      await expect(calculations).toContainText('Only 125 points per driver remain');
      expect(await body.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.keyboard.press('Escape');
    }
  }
});

test('Mexico clinch shows all finishing conditions', async ({ page, isMobile }) => {
  await page.route('**/api/f1/2026/drivers*', route => {
    const data = fixture('drivers');
    data.LifeCalc!.resultDate = '2026-10-25T12:00:00Z';
    const points: Record<string, number> = { antonelli: 365, russell: 242, hamilton: 241 };
    for (const row of data.MRData.StandingsTable!.StandingsLists[0].DriverStandings!) {
      if (points[row.Driver.driverId] !== undefined) row.points = String(points[row.Driver.driverId]);
      if (row.Driver.driverId === 'antonelli') row.wins = '9';
    }
    return route.fulfill({ json: data });
  });
  for (const width of isMobile ? [360, 390, 768] : [1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/f1/dashboard');
    await page.getByRole('button', { name: 'Andrea Kimi Antonelli clinch conditions at Mexico City Grand Prix', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Andrea Kimi Antonelli’s path to the title' });
    const options = dialog.locator('.f1-clinch-options li');
    await expect(options).toHaveCount(3);
    await expect(options.nth(0)).toContainText('P1–P9');
    await expect(options.nth(0)).toContainText('regardless of rival results');
    await expect(options.nth(1)).toContainText('George Russell: P2 or lower');
    await expect(options.nth(2)).toContainText('Lewis Hamilton: P2 or lower');
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `outputs/f1-clinch/mexico-${width}.png` });
    await page.keyboard.press('Escape');
  }
});

test('every contender opens accessible WDC scenarios with valid final points and editable results', async ({ page, isMobile }) => {
  await page.goto('/f1/dashboard');
  const names = ['Andrea Kimi Antonelli', 'George Russell', 'Lewis Hamilton', 'Charles Leclerc', 'Max Verstappen', 'Lando Norris'];
  for (const name of names) {
    const trigger = page.getByRole('button', { name: `${name} WDC scenarios`, exact: true });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: `${name} · Road to WDC`, exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Close WDC scenarios', exact: true })).toBeFocused();
    await expect(dialog.locator('.f1-wdc-verdict')).toContainText('Simulated champion');
    await expect(dialog.locator('.f1-wdc-standings tbody tr')).toHaveCount(6);
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
  }
  await page.getByRole('button', { name: 'Lando Norris WDC scenarios', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Lando Norris · Road to WDC', exact: true });
  await expect(dialog.locator('.f1-wdc-selected-row')).toContainText('364');
  await dialog.getByRole('button', { name: 'Minimum Required', exact: true }).click();
  await expect(dialog.locator('.f1-wdc-selected-row')).toContainText('326');
  await expect(dialog.locator('.f1-wdc-verdict')).toContainText('1-point winning margin');
  await dialog.getByRole('button', { name: 'Win on Countback', exact: true }).click();
  await expect(dialog.locator('.f1-wdc-verdict')).toContainText('Won on verified GP wins');
  if (isMobile) await dialog.locator('.f1-wdc-final-standings > summary').click();
  await expect(dialog.getByRole('rowheader', { name: /Andrea Kimi Antonelli/ }).locator('..')).toContainText('364');
  await expect(dialog.locator('.f1-wdc-selected-row')).toContainText('364');
  await dialog.getByRole('button', { name: 'Rivals Score Too', exact: true }).click();
  await expect(dialog.getByRole('rowheader', { name: /Andrea Kimi Antonelli/ }).locator('..')).toContainText('363');
  await dialog.locator('.f1-wdc-events details').first().locator('summary').click();
  await dialog.getByLabel('Lando Norris at Singapore Grand Prix', { exact: true }).selectOption('2');
  await expect(dialog.getByLabel('Andrea Kimi Antonelli at Singapore Grand Prix', { exact: true })).toHaveValue('1');
  await expect(dialog.locator('.f1-wdc-verdict')).toContainText('Cannot win under the selected results');
  await dialog.getByRole('tab', { name: 'Points Requirements', exact: true }).click();
  await dialog.getByLabel('Filter by final points').fill('364');
  await expect(dialog.locator('.f1-wdc-targets-table tbody tr')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Load 364 point example', exact: true }).click();
  await expect(dialog.locator('.f1-wdc-selected-row')).toContainText('364');
  await expect(dialog.locator('.f1-wdc-verdict')).toContainText('Simulated champion');
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.screenshot({ path: `outputs/f1-wdc-dialog-${isMobile ? 'mobile' : 'desktop'}.png` });
  await dialog.getByRole('button', { name: 'Close WDC scenarios', exact: true }).click();
  await expect(dialog).not.toBeVisible();
});

for (const theme of ['light', 'dark']) {
  test(`workspace fits requested widths and retains accessible controls in ${theme} mode`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
    const sizes = testInfo.project.name.includes('mobile')
      ? [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 844, height: 390 }]
      : [{ width: 768, height: 900 }, { width: 1024, height: 900 }, { width: 1440, height: 1000 }];
    for (const size of sizes) {
      await page.setViewportSize(size);
      await page.goto('/f1/dashboard');
      await expect(page.locator('.f1-title-driver')).toHaveCount(6);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const initialTop = await page.locator('.f1-card').evaluate(el => el.getBoundingClientRect().top + scrollY);
      await page.evaluate(() => window.scrollTo(0, 500));
      await expect.poll(() => page.locator('.f1-card').evaluate(el => el.getBoundingClientRect().top + scrollY)).toBeCloseTo(initialTop, 0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(page.locator('.f1-panel-pinned')).toHaveCount(0);
      if (theme === 'dark') await page.screenshot({ path: `outputs/f1-redesign/dashboard-${size.width}.png`, fullPage: true });
      await page.getByRole('button', { name: 'Compact standings' }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByRole('button', { name: 'Lando Norris WDC scenarios', exact: true }).click();
      const dialog = page.getByRole('dialog');
      const close = dialog.getByRole('button', { name: 'Close WDC scenarios' });
      const headingBox = await dialog.locator('.f1-profile-heading').boundingBox();
      expect(headingBox!.y).toBeGreaterThanOrEqual(0);
      await dialog.getByRole('button', { name: 'Custom Results' }).click();
      await dialog.getByLabel('Lando Norris at Singapore Grand Prix', { exact: true }).selectOption('2');
      await expect(dialog.locator('.f1-wdc-metrics > div:last-child')).toContainText('357');
      if (theme === 'dark') await dialog.screenshot({ path: `outputs/f1-redesign/workspace-${size.width}.png` });
      await dialog.locator('.f1-wdc-events details').last().locator('summary').click();
      await dialog.getByLabel('Lando Norris at Abu Dhabi Grand Prix', { exact: true }).selectOption('0');
      await expect(dialog.locator('.f1-wdc-metrics > div:last-child')).toContainText('332');
      await expect(close).toBeInViewport();
      await expect(dialog.locator('.f1-profile-heading')).toBeInViewport();
      expect((await dialog.locator('.f1-profile-heading').boundingBox())!.y).toBeCloseTo(headingBox!.y, 0);
      for (const selector of ['.f1-wdc-config', '.f1-wdc-results', '.f1-wdc-workspace']) {
        expect(await dialog.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1), `${selector} overflow at ${size.width}`).toBe(true);
      }
      await dialog.getByRole('tab', { name: 'Points Requirements' }).click();
      await dialog.getByLabel('Filter by final points').fill('364');
      await expect(dialog.locator('.f1-wdc-targets-table tbody tr')).toHaveCount(1);
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await dialog.getByRole('tab', { name: 'Scenario Builder' }).click();
      await expect(dialog.getByLabel('Lando Norris at Abu Dhabi Grand Prix', { exact: true })).toHaveValue('0');
      await close.click();
      await expect(dialog).not.toBeVisible();
    }
  });
}

test('WDC hides both panel scrollbars while retaining independent native scrolling', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  await page.setViewportSize({ width: 1280, height: 1004 });
  await page.goto('/f1/dashboard');
  await page.getByRole('button', { name: 'Andrea Kimi Antonelli WDC scenarios', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const config = dialog.locator('.f1-wdc-config'), results = dialog.locator('.f1-wdc-results');
  await mkdir('outputs/scrollbar-audit/wdc', { recursive: true });
  await page.screenshot({ path: 'outputs/scrollbar-audit/wdc/kimi-no-scrollbars.png' });
  const backgroundPosition = await page.evaluate(() => scrollY);
  for (const [panel, other] of [[config, results], [results, config]]) {
    expect(await panel.evaluate(el => getComputedStyle(el).overflowY)).toBe('auto');
    expect(await panel.evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('none');
    expect(await panel.evaluate(el => getComputedStyle(el, '::-webkit-scrollbar').display)).toBe('none');
    const otherPosition = await other.evaluate(el => el.scrollTop);
    await panel.hover();
    await page.mouse.wheel(0, 200);
    await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await panel.focus();
    await panel.press('End');
    await expect.poll(() => panel.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(1);
    expect(await other.evaluate(el => el.scrollTop)).toBe(otherPosition);
  }
  expect(await page.evaluate(() => scrollY)).toBe(backgroundPosition);
  await page.screenshot({ path: 'outputs/scrollbar-audit/wdc/kimi-scrolled-to-end.png' });
});

test('checking and rebuilding data preserves an edited snapshot until confirmed', async ({ page }) => {
  await page.goto('/f1/dashboard');
  await page.getByRole('button', { name: 'Lando Norris WDC scenarios', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Custom Results' }).click();
  await dialog.getByLabel('Lando Norris at Singapore Grand Prix', { exact: true }).selectOption('2');
  await expect(dialog.locator('.f1-wdc-metrics > div:last-child')).toContainText('357');
  await page.route('**/api/f1/**/drivers*', route => {
    const data = fixture('drivers');
    const rows = data.MRData!.StandingsTable!.StandingsLists[0].DriverStandings!;
    rows.find(row => row.Driver.driverId === 'norris')!.points = '194';
    return route.fulfill({ json: data, headers: { 'X-F1-Fetched-At': '2026-10-10T15:35:00Z' } });
  });
  await dialog.getByRole('button', { name: 'Check for newer data' }).click();
  await expect(dialog.getByRole('button', { name: 'Rebuild with new data' })).toBeEnabled();
  await expect(dialog.getByLabel('Lando Norris at Singapore Grand Prix', { exact: true })).toHaveValue('2');
  await expect(dialog.locator('.f1-wdc-metrics > div:last-child')).toContainText('357');
  await dialog.getByRole('button', { name: 'Rebuild with new data' }).click();
  await dialog.getByRole('button', { name: 'Keep current scenario' }).click();
  await expect(dialog.getByLabel('Lando Norris at Singapore Grand Prix', { exact: true })).toHaveValue('2');
  await dialog.getByRole('button', { name: 'Rebuild with new data' }).click();
  await dialog.getByRole('button', { name: 'Confirm rebuild' }).click();
  await expect(dialog.locator('.f1-wdc-metrics > div:last-child')).toContainText('369');
  await dialog.getByRole('button', { name: 'Close WDC scenarios' }).click();
  await expect(page.getByRole('button', { name: 'Lando Norris WDC scenarios', exact: true })).toBeFocused();
});

test('WDC fades follow each native scroller, resize and expanded content', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/f1/dashboard');
  await page.getByRole('button', { name: 'Andrea Kimi Antonelli WDC scenarios', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const config = dialog.locator('.f1-wdc-config'), results = dialog.locator('.f1-wdc-results');
  const leftFade = dialog.locator('.f1-wdc-scroll-fade-config'), rightFade = dialog.locator('.f1-wdc-scroll-fade-results');
  await expect(leftFade).toBeVisible();
  await expect(rightFade).toBeVisible();
  expect(await leftFade.evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none');
  for (const [panel, fade, other] of [[config, leftFade, results], [results, rightFade, config]]) {
    const otherPosition = await other.evaluate(el => el.scrollTop);
    await panel.focus();
    await panel.press('End');
    await expect(fade).not.toBeVisible();
    expect(await other.evaluate(el => el.scrollTop)).toBe(otherPosition);
    await panel.press('Home');
    // Chromium animates keyboard scrolling even with reduced motion; the fade
    // returns before Home has finished, so settle before comparing the other pane.
    await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBe(0);
    await expect(fade).toBeVisible();
  }
  await results.locator('.f1-wdc-final-standings > summary').click();
  await expect(rightFade).not.toBeVisible();
  await results.locator('.f1-wdc-final-standings > summary').click();
  await expect(rightFade).toBeVisible();
  await config.focus();
  await config.press('End');
  await expect(leftFade).not.toBeVisible();
  await config.locator('.f1-wdc-rules > summary').click();
  await expect(leftFade).toBeVisible();
  await config.focus();
  await config.press('End');
  await expect(leftFade).not.toBeVisible();
  await page.setViewportSize({ width: 390, height: 700 });
  const workspace = dialog.getByRole('region', { name: 'WDC workspace', exact: true });
  const mobileFade = dialog.locator('.f1-wdc-scroll-fade-workspace');
  await expect(leftFade).not.toBeVisible();
  await expect(rightFade).not.toBeVisible();
  await expect(mobileFade).toBeVisible();
  await workspace.focus();
  await workspace.press('End');
  await expect(mobileFade).not.toBeVisible();
  await workspace.press('Home');
  await expect.poll(() => workspace.evaluate(el => el.scrollTop)).toBe(0);
  await expect(mobileFade).toBeVisible();
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(mobileFade).not.toBeVisible();
  await page.emulateMedia({ forcedColors: 'none' });
  await mkdir('outputs/wdc-polish', { recursive: true });
  await page.screenshot({ path: `outputs/wdc-polish/mobile-fade-${isMobile ? 'touch' : 'desktop-context'}.png` });
});

test('WDC polish keeps compact controls and readable standings across panel widths', async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mkdir('outputs/wdc-polish', { recursive: true });
  const widths = isMobile ? [360, 390, 768] : [1000, 1024, 1160, 1280, 1440];
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/f1/dashboard');
      await page.getByRole('button', { name: 'Andrea Kimi Antonelli WDC scenarios', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText('Simulated champion', { exact: true })).toHaveCount(1);
      await expect(dialog.getByRole('status', { name: 'Championship result' })).toContainText('winning margin');
      expect(await dialog.locator('.f1-profile-heading').evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(105);
      const race = dialog.locator('.f1-wdc-events > details').first();
      expect(await race.evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(94);
      const summary = race.locator('summary');
      await summary.focus();
      await summary.press('Enter');
      await expect(summary).toHaveAttribute('aria-expanded', 'true');
      await expect(dialog.getByLabel('Andrea Kimi Antonelli at Singapore Grand Prix', { exact: true })).toBeVisible();
      await summary.press('Space');
      await expect(summary).toHaveAttribute('aria-expanded', 'false');
      const standings = dialog.locator('.f1-wdc-final-standings');
      if (await standings.getAttribute('open') === null) await standings.locator(':scope > summary').click();
      await expect(standings.locator('tbody tr').first()).toBeVisible();
      await standings.scrollIntoViewIfNeeded();
      const overlaps = await standings.locator('tbody tr').evaluateAll(rows => rows.flatMap(row => {
        const cells = [...row.children].map(el => el.getBoundingClientRect());
        return cells.flatMap((a, i) => cells.slice(i + 1).filter(b => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
          && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1));
      }).length);
      expect(overlaps, `Standings cells overlap at ${width}px`).toBe(0);
      expect(await standings.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      for (const panel of await dialog.locator('.f1-wdc-config, .f1-wdc-results, .f1-wdc-workspace').all()) {
        expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        expect(await panel.evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('none');
      }
      await page.screenshot({ path: `outputs/wdc-polish/standings-${theme}-${width}.png` });
      await dialog.locator(width >= 1000 ? '.f1-wdc-config' : '.f1-wdc-workspace').evaluate(el => { el.scrollTop = 0; });
      await dialog.locator('.f1-wdc-results').evaluate(el => { el.scrollTop = 0; });
      await page.screenshot({ path: `outputs/wdc-polish/workspace-${theme}-${width}.png` });
      await page.keyboard.press('Escape');
    }
  }
});

test('desktop WDC standings use compact rows with an accessible detailed breakdown', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop row density; mobile layout is covered by the width matrix.');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await mkdir('outputs/wdc-compact-standings', { recursive: true });
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
    await page.goto('/f1/dashboard');
    await page.getByRole('button', { name: 'Andrea Kimi Antonelli WDC scenarios', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const rows = dialog.locator('.f1-wdc-standings tbody tr');
    await expect(rows).toHaveCount(6);
    await expect(rows.nth(4)).toBeInViewport({ ratio: 1 });
    for (const row of await rows.all()) {
      expect(await row.evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(70);
      const centers = await row.evaluate(el => {
        const center = (element: Element) => { const box = element.getBoundingClientRect(); return box.top + box.height / 2; };
        return {
          row: center(el), rank: center(el.querySelector('.f1-wdc-standing-rank')!),
          identity: center(el.querySelector('.f1-wdc-person > span:last-child')!),
          points: center(el.querySelector('[data-label="Final"]')!),
          driver: center(el.querySelector('.f1-driver-link')!), final: center(el.querySelector('[data-label="Final"] > strong')!),
          team: center(el.querySelector('.f1-team-link')!), gain: center(el.querySelector('.f1-wdc-compact-points')!),
        };
      });
      for (const value of [centers.rank, centers.identity, centers.points]) expect(Math.abs(value - centers.row)).toBeLessThanOrEqual(1);
      expect(Math.abs(centers.driver - centers.final)).toBeLessThanOrEqual(1);
      expect(Math.abs(centers.team - centers.gain)).toBeLessThanOrEqual(1);
    }
    await expect(rows.first().locator('.f1-wdc-standing-rank')).toHaveText('1');
    await expect(rows.first().locator('[data-label="Final"]')).toContainText('500 pts');
    await expect(rows.first().locator('.f1-wdc-compact-points')).toHaveText('325 + 175');
    await page.screenshot({ path: `outputs/wdc-compact-standings/${theme}-desktop.png` });
    const breakdown = dialog.locator('.f1-wdc-standings-breakdown');
    await expect(breakdown).not.toHaveAttribute('open');
    const summary = breakdown.locator('summary');
    await summary.focus();
    await summary.press('Enter');
    await expect(breakdown).toHaveAttribute('open');
    await expect(breakdown.getByRole('columnheader', { name: 'GP wins', exact: true })).toBeVisible();
    await expect(breakdown.getByRole('row', { name: /Andrea Kimi Antonelli/ })).toContainText('15');
    await breakdown.scrollIntoViewIfNeeded();
    expect(await breakdown.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `outputs/wdc-compact-standings/${theme}-breakdown.png` });
    const results = dialog.locator('.f1-wdc-results');
    const rightPosition = await results.evaluate(el => el.scrollTop);
    await dialog.locator('.f1-wdc-config').focus();
    await dialog.locator('.f1-wdc-config').press('End');
    expect(await results.evaluate(el => el.scrollTop)).toBe(rightPosition);
    await page.keyboard.press('Escape');
  }
});
