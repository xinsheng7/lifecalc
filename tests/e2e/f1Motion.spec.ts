import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const checked = '2026-10-14T08:00:00Z';
function fixture(tab: string) {
  if (tab === 'calendar') return { MRData: { RaceTable: { season: '2026', Races: [
    { round: '1', raceName: 'Singapore Grand Prix', date: '2026-10-11', time: '12:00:00Z', Circuit: { circuitId: 'marina_bay', circuitName: 'Marina Bay Street Circuit', Location: { country: 'Singapore' } }, LifeCalcWinner: { id: 'antonelli', name: 'Andrea Kimi Antonelli', team: 'Mercedes', source: 'Jolpica', laps: 62, time: '1:40:00.000' } },
    ...['United States', 'Mexico City', 'Brazilian'].map((name, i) => ({ round: String(i + 2), raceName: `${name} Grand Prix`, date: ['2026-10-25', '2026-11-01', '2026-11-08'][i], time: '12:00:00Z', Circuit: { circuitId: ['americas', 'rodriguez', 'interlagos'][i], circuitName: `${name} Circuit`, Location: { country: 'USA' } } })),
  ] } } };
  const drivers = [
    ['antonelli', 'Andrea Kimi', 'Antonelli', 'Mercedes', 100], ['russell', 'George', 'Russell', 'Mercedes', 90],
    ['hamilton', 'Lewis', 'Hamilton', 'Ferrari', 80], ['leclerc', 'Charles', 'Leclerc', 'Ferrari', 70],
    ['max_verstappen', 'Max', 'Verstappen', 'Red Bull Racing', 60], ['norris', 'Lando', 'Norris', 'McLaren', 50],
  ];
  return { MRData: { StandingsTable: { season: '2026', StandingsLists: [{ season: '2026', round: '1',
    [tab === 'drivers' ? 'DriverStandings' : 'ConstructorStandings']: tab === 'drivers'
      ? drivers.map(([id, givenName, familyName, team, points], i) => ({ position: String(i + 1), points: String(points), wins: '1', Driver: { driverId: id, givenName, familyName, nationality: 'British' }, Constructors: [{ name: team }] }))
      : [{ position: '1', points: '190', wins: '2', Constructor: { constructorId: 'mercedes', name: 'Mercedes', nationality: 'German' } }],
  }] } }, LifeCalc: { source: 'Jolpica', raceName: 'Singapore Grand Prix', resultDate: '2026-10-11T12:00:00Z' } };
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(checked));
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  await page.route('**/api/storage/**', route => route.fulfill({ json: { initialized: true, found: false, value: null, saved: true } }));
  await page.route('**/api/f1/**', route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.includes('/circuits/')) return route.fulfill({ json: { winners: [], source: 'Jolpica', fetchedAt: checked } });
    return route.fulfill({ json: fixture(pathname.split('/').at(-1)!), headers: { 'X-F1-Fetched-At': checked } });
  });
  await mkdir('outputs/f1-motion', { recursive: true });
});

test('points remain proportional and stripe-free across widths and themes', async ({ page }) => {
  test.setTimeout(120_000);
  for (const theme of ['dark', 'light']) for (const size of [
    { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 768, height: 1024 },
    { width: 1024, height: 900 }, { width: 1440, height: 1000 }, { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    await page.goto('/f1/dashboard');
    await page.evaluate(theme => { localStorage.setItem('lifecalc.theme', theme); document.documentElement.dataset.theme = theme; }, theme);
    await page.getByRole('button', { name: 'Cards', exact: true }).click();
    const cards = page.locator('.f1-title-driver');
    await expect(cards).toHaveCount(6);
    for (const card of await cards.all()) await card.scrollIntoViewIfNeeded();
    await expect.poll(() => cards.first().locator('.f1-range-earned').evaluate(el => el.getAnimations().length)).toBe(0);
    const bar = cards.first().locator('.f1-motion-range');
    const ratios = await bar.evaluate(el => {
      const width = el.getBoundingClientRect().width;
      return { earned: el.querySelector('.f1-range-earned')!.getBoundingClientRect().width / width,
        available: el.querySelector('.f1-range-available')!.getBoundingClientRect().width / width,
        background: getComputedStyle(el.querySelector('.f1-range-available')!).backgroundImage };
    });
    expect(ratios.earned).toBeCloseTo(100 / 175, 3);
    expect(ratios.available).toBeCloseTo(75 / 175, 3);
    expect(ratios.background).toBe('none');
    expect(await page.locator('.f1-key-available').evaluate(el => getComputedStyle(el).backgroundImage)).toBe('none');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await cards.first().screenshot({ path: `outputs/f1-motion/points-${theme}-${size.width}.png` });
    await page.getByRole('button', { name: 'Compact standings', exact: true }).click();
    expect(await page.locator('.f1-title-contenders').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test('pit animation is outside the button and follows refresh success and failure', async ({ page }) => {
  test.setTimeout(90_000);
  for (const width of [360, 390, 599, 600, 601, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/f1/drivers');
    const refresh = page.getByRole('button', { name: 'Refresh F1 data', exact: true });
    await expect(refresh).toBeEnabled();
    const releases: (() => Promise<void>)[] = [];
    const handler = async (route: import('@playwright/test').Route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get('refresh') !== '1') return route.fallback();
      await new Promise<void>(resolve => releases.push(async () => {
        await route.fulfill({ json: fixture(url.pathname.split('/').at(-1)!), headers: { 'X-F1-Fetched-At': checked } }); resolve();
      }));
    };
    await page.route('**/api/f1/**', handler);
    const before = await refresh.boundingBox();
    await refresh.click();
    await expect.poll(() => releases.length).toBe(3);
    const lane = page.locator('.f1-pit-refresh');
    await expect(lane).toBeVisible();
    await expect(lane).toHaveAttribute('data-phase', 'servicing');
    expect(await refresh.locator('.f1-pit-refresh').count()).toBe(0);
    const buttonBox = (await refresh.boundingBox())!;
    const laneBox = (await lane.boundingBox())!;
    expect(laneBox.y).toBeGreaterThanOrEqual(buttonBox.y + buttonBox.height + 4);
    expect(buttonBox.height).toBe(before!.height);
    expect(buttonBox.width).toBe(before!.width);
    expect(buttonBox.x).toBe(before!.x);
    expect(buttonBox.y).toBe(before!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.locator('.f1-header-controls').screenshot({ path: `outputs/f1-motion/pit-${width}.png` });
    await Promise.all(releases.map(release => release()));
    await expect(refresh).toBeEnabled();
    await expect(lane).toBeHidden();
    expect(await refresh.boundingBox()).toEqual(before);
    await page.unroute('**/api/f1/**', handler);
  }
  await page.route('**/api/f1/**', route => route.fulfill({ status: 503, json: { error: 'Temporarily unavailable' } }));
  await page.getByRole('button', { name: 'Refresh F1 data', exact: true }).click();
  await expect(page.locator('.f1-status')).toContainText('Showing saved data');
  await expect(page.locator('.f1-pit-refresh')).toHaveAttribute('data-phase', 'failed');
  await expect(page.getByRole('rowheader', { name: /Andrea Kimi Antonelli/ })).toBeVisible();
});

test('simulator animates overtakes while scores, swaps, reset and reduced motion stay correct', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/f1/dashboard');
  await page.getByRole('button', { name: 'George Russell WDC scenarios', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Rivals Score Too', exact: true }).click();
  const rows = dialog.locator('.f1-wdc-standings tbody tr');
  await expect(rows.first()).toHaveAttribute('data-driver-id', 'russell');
  await dialog.locator('.f1-wdc-events summary').filter({ hasText: 'United States Grand Prix' }).click();
  const selected = dialog.getByLabel('George Russell at United States Grand Prix');
  await expect.poll(() => rows.evaluateAll(elements => elements.reduce((n, el) => n + el.getAnimations().length, 0))).toBe(0);
  await selected.focus();
  await selected.selectOption('2');
  expect(await rows.evaluateAll(elements => elements.some(el => el.getAnimations().some(animation =>
    (animation.effect as KeyframeEffect).getKeyframes().some(frame => String(frame.transform).startsWith('translateY(')),
  )))).toBe(true);
  await expect(dialog.getByLabel('Andrea Kimi Antonelli at United States Grand Prix')).toHaveValue('1');
  await expect(rows.first()).toHaveAttribute('data-driver-id', 'antonelli');
  await expect(rows.first().locator('[data-label="Final"] > strong')).toContainText('161');
  await expect(rows.nth(1).locator('[data-label="Final"] > strong')).toContainText('158');
  await expect(selected).toBeFocused();
  await dialog.screenshot({ path: 'outputs/f1-motion/simulator-desktop.png' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await selected.selectOption('1');
  await expect(rows.first()).toHaveAttribute('data-driver-id', 'russell');
  expect(await rows.evaluateAll(elements => elements.reduce((n, el) => n + el.getAnimations({ subtree: true }).length, 0))).toBe(0);
  await dialog.getByRole('button', { name: 'Reset scenario', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirm reset', exact: true }).click();
  await expect(selected).toHaveValue('1');
  for (const width of [360, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    if (await dialog.locator('.f1-wdc-final-standings').getAttribute('open') === null) {
      await dialog.locator('.f1-wdc-final-standings > summary').click();
    }
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expect(await dialog.locator('.f1-wdc-results').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await dialog.screenshot({ path: `outputs/f1-motion/simulator-${width}.png` });
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'George Russell WDC scenarios', exact: true })).toBeFocused();
});

test('removed tab and lap effects stay absent and existing circuit controls still work', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/f1/calendar');
  await expect(page.locator('.f1-tab-motion')).toHaveCount(0);
  await page.getByRole('button', { name: 'Explore Marina Bay Street Circuit circuit', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('img', { name: 'Marina Bay Street Circuit circuit overview' })).toBeVisible();
  await expect(dialog.locator('.f1-lap-overlay')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: /lap/i })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Enlarge track layout', exact: true }).click();
  await expect(dialog.getByRole('img', { name: 'Marina Bay Street Circuit enlarged track layout' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Back to circuit details', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
});

test('Drivers intro starts immediately without lights and keeps exact points accessible', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(() => {
    const nativeAnimate = Element.prototype.animate;
    const log: { target: string; duration: number; delay: number; frames: Keyframe[]; animation: Animation }[] = [];
    Object.assign(window, { f1IntroLog: log, f1PauseIntro: true });
    Element.prototype.animate = function (frames, options) {
      const animation = nativeAnimate.call(this, frames, options);
      if (this.matches('.f1-table-drivers tbody tr, .f1-table-drivers .f1-points-track > span')) {
        const timing = typeof options === 'object' ? options : { duration: options };
        log.push({ target: this.className, duration: Number(timing?.duration ?? 0), delay: timing?.delay ?? 0, frames: frames as Keyframe[], animation });
        if ((window as unknown as { f1PauseIntro: boolean }).f1PauseIntro) { animation.pause(); animation.currentTime = 0; }
      }
      return animation;
    };
  });
  await page.route('**/api/f1/2026/drivers*', route => {
    const data = fixture('drivers');
    const rows = data.MRData.StandingsTable!.StandingsLists[0].DriverStandings!;
    rows[0].points = '100.5';
    rows.push(...Array.from({ length: 16 }, (_, i) => ({ position: String(i + 7), points: '0', wins: '0', Driver: { driverId: `other${i}`, givenName: 'Long Driver', familyName: `Surname ${i + 1}`, nationality: 'British' }, Constructors: [{ name: 'Team' }] })));
    return route.fulfill({ json: data, headers: { 'X-F1-Fetched-At': checked } });
  });
  await page.route('**/api/f1/2025/**', route => {
    const data = fixture(new URL(route.request().url()).pathname.split('/').at(-1)!);
    if (data.MRData.RaceTable) {
      data.MRData.RaceTable.season = '2025';
      data.MRData.RaceTable.Races.forEach(race => { race.date = race.date.replace('2026', '2025'); });
    } else {
      const table = data.MRData.StandingsTable!;
      table.season = '2025';
      table.StandingsLists.forEach(list => { list.season = '2025'; });
      data.LifeCalc!.resultDate = '2025-10-11T12:00:00Z';
    }
    return route.fulfill({ json: data, headers: { 'X-F1-Fetched-At': checked } });
  });
  await page.goto('/f1/drivers');
  await expect(page.locator('.f1-start-brand, .f1-start-lights, .f1-start-light')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Refresh F1 data', exact: true })).toBeEnabled();
  const first = page.locator('.f1-table-drivers tbody tr').first();
  await expect(first).toHaveCSS('opacity', '0');
  await expect(first.getByRole('cell', { name: '100.5', exact: true })).toHaveCount(1);
  await page.locator('.f1-sticky-panel').screenshot({ path: 'outputs/f1-motion/header-without-lights.png' });
  await page.evaluate(() => {
    const state = window as unknown as { f1PauseIntro: boolean; f1IntroLog: { animation: Animation }[] };
    state.f1PauseIntro = false;
    state.f1IntroLog.forEach(({ animation }) => { if (animation.playState !== 'idle') animation.play(); });
  });
  await expect.poll(() => first.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(first.locator('.f1-points-counter')).toBeHidden();
  await expect(first.locator('.f1-points-final')).toHaveCSS('opacity', '1');
  await expect(first.locator('.f1-points-final')).toHaveText('100.5');
  const logs = await page.evaluate(() => (window as unknown as { f1IntroLog: { target: string; duration: number; delay: number; frames: Keyframe[]; animation: Animation }[] }).f1IntroLog
    .map(({ animation, ...log }) => ({ ...log, playState: animation.playState })));
  // React Strict Mode cancels its first setup before painting.
  const entrances = logs.filter(log => log.target.includes('f1-team-themed') && log.playState !== 'idle');
  expect(entrances).toHaveLength(22);
  expect(entrances[0].delay).toBe(0);
  expect(entrances.every(log => log.duration + log.delay < 1000)).toBe(true);
  expect(entrances.every(log => log.frames.some(frame => String(frame.transform).includes('translateX(2px)')))).toBe(true);
  expect(entrances.every(log => log.frames[0].opacity === 0 && String(log.frames[0].transform).includes('translateX(-48px)'))).toBe(true);
  expect(await first.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  const count = logs.length;
  await page.getByRole('button', { name: 'Refresh F1 data', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Refresh F1 data', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => (window as unknown as { f1IntroLog: unknown[] }).f1IntroLog.length)).toBe(count);
  for (const season of ['2025', '2026']) {
    await page.getByLabel('F1 season').selectOption(season);
    await expect(page.getByRole('button', { name: 'Refresh F1 data', exact: true })).toBeEnabled();
    expect(await page.evaluate(() => (window as unknown as { f1IntroLog: unknown[] }).f1IntroLog.length)).toBe(count);
  }
  await page.getByRole('tab', { name: 'Teams', exact: true }).click();
  await page.getByRole('tab', { name: 'Drivers', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { f1IntroLog: unknown[] }).f1IntroLog.length)).toBeGreaterThan(count);
  await first.locator('.f1-driver-link').focus();
  await expect(first).toHaveCSS('opacity', '1');
  await expect(first.locator('.f1-points-counter')).toBeHidden();
});

test('Drivers intro respects reduced motion including changes during playback', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/f1/drivers');
  const table = page.locator('.f1-table-drivers');
  await expect(table.locator('tbody tr')).toHaveCount(6);
  await expect(page.locator('.f1-start-brand, .f1-start-lights')).toHaveCount(0);
  expect(await table.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(table.locator('.f1-points-counter:visible')).toHaveCount(0);
  await expect(table.locator('.f1-points-final').first()).toHaveText('100');
  await page.getByRole('tab', { name: 'Teams', exact: true }).click();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('tab', { name: 'Drivers', exact: true }).click();
  await expect.poll(() => table.evaluate(el => el.getAnimations({ subtree: true }).length)).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(table.locator('.f1-points-counter:visible')).toHaveCount(0);
  await expect(table.locator('.f1-points-final').first()).toHaveCSS('opacity', '1');
  expect(await table.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test('Drivers entrance fits phone, tablet and desktop without shifting final scores', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const nativeAnimate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = nativeAnimate.call(this, frames, options);
      if (this.matches('.f1-table-drivers tbody tr, .f1-table-drivers .f1-points-track > span')) {
        animation.pause(); animation.currentTime = 0;
      }
      return animation;
    };
  });
  for (const theme of ['dark', 'light']) for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/f1/drivers');
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    const table = page.locator('.f1-table-drivers');
    await expect(table.locator('tbody tr')).toHaveCount(6);
    await expect(table.locator('tbody tr').first()).toHaveCSS('opacity', '0');
    await expect(page.locator('.f1-start-brand, .f1-start-lights')).toHaveCount(0);
    await expect(page.locator('.f1-sticky-panel .f1-logo').first()).toBeVisible();
    const before = await table.locator('.f1-standing-points').first().evaluate(el => (el as HTMLElement).offsetWidth);
    await table.evaluate(el => el.getAnimations({ subtree: true }).forEach(animation => { animation.currentTime = 150; }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(await table.locator('..').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await table.evaluate(el => el.getAnimations({ subtree: true }).forEach(animation => animation.play()));
    await expect.poll(() => table.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    expect(await table.locator('.f1-standing-points').first().evaluate(el => (el as HTMLElement).offsetWidth)).toBe(before);
    expect(await table.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    for (const row of await table.locator('tbody tr').all()) await row.scrollIntoViewIfNeeded();
    await expect.poll(() => table.locator('img:visible').evaluateAll(images => images.every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
    await table.screenshot({ path: `outputs/f1-motion/driver-entrance-${theme}-${width}.png` });
  }
});
