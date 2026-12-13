import { FOOTBALL_COMPETITIONS } from '../../src/data/footballCompetitions';
import { test, expect } from './football-test';
import { DEFAULT_FOOTBALL_PLAYERS, FOOTBALL_PLAYERS_KEY } from '../../src/state/footballPlayers';
import type { FootballPlayer, FootballPlayersSnapshot } from '../../src/types/footballPlayers';

const now = Date.parse('2026-10-13T12:00Z');
const players: FootballPlayer[] = DEFAULT_FOOTBALL_PLAYERS.map((p, i) => ({ ...p, team: { name: i === 1 ? 'Barcelona' : i === 4 ? 'Manchester City' : 'Real Madrid' }, position: i === 2 ? 'Midfielder' : 'Forward', goals: i + 1, assists: i, appearances: 10+i, minutesPlayed: 900, totalShots: 20+i, shotsOnTarget: 10+i, yellowCards: i, league: i === 4 ? 'Premier League' : 'LALIGA', season: '2026-27', fetchedAt: new Date(now).toISOString(), link: `https://www.espn.com/soccer/player/stats/_/id/${p.id}`,
  availability: i === 1 ? 'Injured' : i === 2 ? 'Suspended' : undefined,
  matches: Array.from({ length: 5 }, (_, n) => ({ id: `${p.id}-${n}`, date: new Date(now - (n * 5 * 86400_000 + 3600_000)).toISOString(), opponent: ['Villarreal', 'Elche', 'Real Betis', 'Valencia', 'Sevilla'][n], goals: n === 0 ? 1 : 0, assists: n === 2 ? 1 : 0, result: n % 2 ? 'Lost' : 'Won', score: '2–1' })) }));
let entries: Record<string, string | null>;
test.beforeEach(async ({ page }) => {
  entries = {};
  await page.clock.install({ time: now });
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  await page.route(/^https:\/\/(assets\.realmadrid\.com|www\.fcbarcelona\.com|resources\.premierleague\.com)\//, route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="160"><circle cx="60" cy="30" r="25" fill="#9ed4b3"/></svg>' }));
  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: Object.keys(entries).length } });
    if (path.endsWith('/batch')) { const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>; for (const [key, change] of Object.entries(changes)) entries[key] = change.value; return route.fulfill({ json: { saved: true } }); }
    const key = decodeURIComponent(path.slice('/api/storage/'.length)); return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.route('**/api/football', route => route.fulfill({ json: { source: 'ESPN', checkedAt: new Date(now).toISOString(), windowStart: '2026-10-01T00:00Z', windowEnd: '2026-11-13T00:00Z', competitions: [] } }));
  await page.route('**/api/football/players?**', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('q')) return route.fulfill({ json: { players: Array.from({ length: 6 }, (_, i) => ({ id: String(800 + i), name: `Search player ${i}` })) } });
    const ids = (url.searchParams.get('ids') ?? '').split(',');
    return route.fulfill({ json: { source: 'ESPN', players: ids.map(id => players.find(p => p.id === id) ?? { id, name: `Search player ${Number(id) - 800}`, fetchedAt: new Date(now).toISOString() }), unavailable: [] } satisfies FootballPlayersSnapshot });
  });
});

test('cards, source scope, form order, badge, modal and responsive scrolling', async ({ page }, info) => {
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  const section = page.getByRole('region', { name: 'My Players', exact: true });
  await expect(section.locator('.football-player-open')).toHaveCount(5);
  expect(await section.evaluate(e => e.previousElementSibling?.getAttribute('aria-label'))).toBe('My Matches');
  expect(await section.evaluate(e => e.nextElementSibling?.textContent)).toContain('Leagues I follow');
  const card = section.locator('[data-player-id="231388"]');
  await expect(card).toContainText('This season · LALIGA');
  await expect(card.locator('.football-player-last')).toHaveText('1 goal vs Villarreal · 13 Oct');
  await expect(card.getByRole('img', { name: 'Scored in a match that started within the last 24 hours' })).toBeVisible();
  await expect(card.locator('.football-player-scored')).toHaveAttribute('title', 'Scored in a match that started within the last 24 hours');
  await expect(card.locator('.football-player-photo')).toHaveCount(1);
  expect(await card.locator('.football-player-dot').evaluateAll(es => es.map(e => e.getAttribute('data-contribution')))).toEqual(['yes', 'no', 'yes', 'no', 'no']);
  await expect(section.locator('.football-player-legend')).toContainText('Goal or assist');
  await expect(section.locator('.football-player-legend')).toContainText('No goals or assists');
  await card.locator('.football-player-dot').first().focus();
  await page.clock.runFor(500);
  await expect(page.getByRole('tooltip')).toContainText('Real Madrid 2–1 Villarreal');
  await expect(page.getByRole('tooltip')).toContainText('13 Oct 2026');
  await expect(page.getByRole('tooltip')).toContainText('1 goal, 0 assists');
  await card.locator('.football-player-dot').first().press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(card).not.toContainText('Newest first');
  await expect(section).toContainText('Injured'); await expect(section).toContainText('Suspended');
  await card.getByRole('button', { name: 'Open Kylian Mbappé stats' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('listitem')).toHaveCount(5);
  await expect(dialog.locator('time').first()).toHaveText('13 Oct');
  await expect(dialog.locator('time').last()).toHaveText('23 Sept');
  await expect(dialog.getByText('Kylian Mbappé', { exact: true })).toHaveCount(1);
  await expect(dialog).toContainText('Won 2–1'); await expect(dialog).toContainText('1 goal, 0 assists');
  await expect(dialog.getByRole('link', { name: 'See full stats on ESPN ↗' })).toHaveAttribute('href', players[0].link!);
  await dialog.press('Escape');
  await expect(card.getByRole('button', { name: 'Open Kylian Mbappé stats' })).toBeFocused();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await section.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    const layout = await section.locator('.football-player-grid').evaluate(e => ({ columns: getComputedStyle(e).gridTemplateColumns.split(' ').length, width: e.clientWidth }));
    expect(layout.columns).toBe(layout.width >= 850 ? 3 : layout.width >= 600 ? 2 : 1);
    await expect(section.locator('.football-player-card')).toHaveCount(5);
    expect(await section.locator('.football-player-card').evaluateAll(es => new Set(es.map(e => e.clientHeight)).size)).toBe(1);
    const alignment = await card.evaluate(e => {
      const details = e.querySelector('.football-player-details')!.getBoundingClientRect();
      const badge = e.querySelector('.football-player-scored')!.getBoundingClientRect();
      return { detailsTop: details.top, detailsBottom: details.bottom, badgeTop: badge.top, badgeBottom: badge.bottom };
    });
    expect(alignment.badgeTop).toBeGreaterThanOrEqual(alignment.detailsTop);
    expect(alignment.badgeBottom).toBeLessThanOrEqual(alignment.detailsBottom);
    await section.screenshot({ path: info.outputPath(`players-${width}.png`), scale: 'css' });
    await card.getByRole('button', { name: 'Open Kylian Mbappé stats' }).click();
    expect(await dialog.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    expect(await dialog.evaluate(e => e.getBoundingClientRect().height)).toBeLessThan(620);
    for (const height of await dialog.getByRole('listitem').evaluateAll(es => es.map(e => e.getBoundingClientRect().height))) { expect(height).toBeGreaterThanOrEqual(60); expect(height).toBeLessThanOrEqual(75); }
    expect(await dialog.locator('.football-player-match-score').first().evaluate(e => Number(getComputedStyle(e).fontWeight))).toBeGreaterThanOrEqual(700);
    await dialog.screenshot({ path: info.outputPath(`player-modal-${width}.png`), scale: 'css' });
    await dialog.press('Escape');
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await card.evaluate(e => getComputedStyle(e).animationName)).toBe('none');
});

test('form tooltip stays outside card data, prefers below and falls back above at the viewport edge', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  const card = page.locator('[data-player-id="231388"]');
  await expect(page.locator('.football-player-open')).toHaveCount(5);
  await card.scrollIntoViewIfNeeded();
  // Leave explicit room below the card, independent of the section header height.
  await card.evaluate(e => window.scrollBy(0, e.getBoundingClientRect().top - 180));
  const dot = card.locator('.football-player-dot').nth(2);
  await dot.hover();
  const tip = page.getByRole('tooltip');
  await expect(tip).toHaveAttribute('data-placement', 'below');
  const cardBounds = (await card.boundingBox())!, tipBounds = (await tip.boundingBox())!;
  expect(tipBounds.y).toBeGreaterThanOrEqual(cardBounds.y + cardBounds.height);
  await expect(tip).toContainText('Real Madrid 2–1 Real Betis');
  await page.screenshot({ path: info.outputPath('tooltip-below-card.png') });
  // Move the card to the bottom of the viewport without changing its content.
  await page.evaluate(() => { const card = document.querySelector('[data-player-id="231388"]')!; const r = card.getBoundingClientRect(); window.scrollBy(0, r.bottom - innerHeight + 12); });
  await dot.focus();
  await expect(tip).toHaveAttribute('data-placement', 'above');
  const above = (await tip.boundingBox())!, moved = (await card.boundingBox())!;
  expect(above.y + above.height).toBeLessThanOrEqual(moved.y);
  await page.screenshot({ path: info.outputPath('tooltip-above-card.png') });
  await dot.press('Escape'); await expect(tip).toHaveCount(0);
});

test('long names, optional source photos and availability fit fixed cards', async ({ page }, info) => {
  const longName = 'A player with a very long name for checking the full name tooltip';
  await page.route('https://a.espncdn.com/test-player.png', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44"><circle cx="22" cy="22" r="22" fill="#9ed4b3"/></svg>' }));
  entries[FOOTBALL_PLAYERS_KEY] = JSON.stringify([{ id: '900', name: longName }, ...DEFAULT_FOOTBALL_PLAYERS.slice(1)]);
  await page.route('**/api/football/players?**', route => route.fulfill({ json: { source: 'ESPN', players: [{ ...players[0], id: '900', name: longName, photo: 'https://a.espncdn.com/test-player.png', availability: 'Suspended', team: { name: 'A football club with a very long name' } }, ...players.slice(1)], unavailable: [] } }));
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  const card = page.locator('[data-player-id="900"]');
  await expect(card.getByRole('img', { name: longName, exact: true })).toBeVisible();
  await expect(card.locator('.football-player-name')).toHaveAttribute('title', longName);
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await card.locator('.football-player-content').evaluate(e => e.scrollHeight - e.closest('article')!.clientHeight)).toBeLessThanOrEqual(1);
    expect(await card.locator('.football-player-name').evaluate(e => getComputedStyle(e).textOverflow)).toBe('ellipsis');
    expect(await page.locator('.football-player-card').evaluateAll(es => new Set(es.map(e => e.clientHeight)).size)).toBe(1);
  }
  await card.screenshot({ path: info.outputPath('long-name-photo-card.png'), scale: 'css' });
  await card.getByRole('button', { name: `Open ${longName} stats` }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: longName, exact: true })).toBeVisible();
});

test('a slow or failed player never prevents the other cards from loading', async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/football/players?**', async route => {
    const id = new URL(route.request().url()).searchParams.get('ids')!;
    if (id === '253989') { await held; return route.fulfill({ status: 502, json: { error: 'Unavailable' } }); }
    return route.fulfill({ json: { source: 'ESPN', players: players.filter(p => p.id === id), unavailable: [] } });
  });
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  await expect(page.locator('.football-player-open')).toHaveCount(4);
  await expect(page.locator('.football-player-skeleton')).toHaveCount(1);
  release();
  await expect(page.locator('.football-player-unavailable')).toHaveCount(1);
  await expect(page.locator('.football-player-open')).toHaveCount(4);
  await expect(page.getByRole('region', { name: 'My Players', exact: true }).getByRole('alert')).toContainText('Some player stats');
});

test('search, eight-player limit, remove, persist and empty state', async ({ page }) => {
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  await page.getByRole('button', { name: 'Edit my players', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox', { name: 'Find a player' }).fill('Search');
  await page.clock.runFor(400);
  await expect(dialog.getByRole('button', { name: 'Follow Search player 0', exact: true })).toBeVisible();
  for (let i = 0; i < 3; i++) await dialog.getByRole('button', { name: `Follow Search player ${i}`, exact: true }).click();
  await expect(dialog).toContainText('8 of 8');
  await expect(dialog.getByRole('button', { name: 'Follow Search player 3', exact: true })).toBeDisabled();
  await expect.poll(() => JSON.parse(entries[FOOTBALL_PLAYERS_KEY] ?? '[]').length).toBe(8);
  await page.reload();
  await expect(page.locator('.football-player-card')).toHaveCount(8);
  await page.getByRole('button', { name: 'Edit my players', exact: true }).click();
  for (const name of [...DEFAULT_FOOTBALL_PLAYERS.map(p => p.name), ...[0, 1, 2].map(i => `Search player ${i}`)]) await dialog.getByRole('button', { name: `Unfollow ${name}`, exact: true }).first().click();
  await dialog.press('Escape');
  await expect(page.getByRole('button', { name: 'Add a player to follow', exact: true })).toBeVisible();
  await expect(page.locator('.football-player-saved-count')).toHaveText('0 saved');
  await expect(page.getByRole('group', { name: 'Player positions' })).toHaveCount(0);
  await expect.poll(() => entries[FOOTBALL_PLAYERS_KEY]).toBe('[]');
  await page.reload();
  await expect(page.locator('.football-player-card')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add a player to follow', exact: true })).toBeVisible();
});

test('saved player handles reorder by mouse and keyboard, persist and keep stats loaded', async ({ page }, info) => {
  let statsRequests = 0;
  page.on('request', request => { if (request.url().includes('/api/football/players?ids=')) statsRequests++; });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  const section = page.getByRole('region', { name: 'My Players', exact: true });
  await expect(section.locator('.football-player-open')).toHaveCount(5);
  await expect(section).toHaveAttribute('aria-busy', 'false');
  const requestsBeforeReorder = statsRequests;
  await section.getByRole('button', { name: 'Edit my players', exact: true }).click();
  const dialog = page.getByRole('dialog'), list = dialog.getByRole('list', { name: 'Saved players' });
  const ids = () => list.getByRole('listitem').evaluateAll(es => es.map(e => e.getAttribute('data-saved-player-id')));
  const original = DEFAULT_FOOTBALL_PLAYERS.map(p => p.id);
  const handle = dialog.getByRole('button', { name: 'Reorder Erling Haaland', exact: true });
  expect(await dialog.locator('.football-player-manager > .football-player-managed .football-player-drag-handle').count()).toBe(0);
  const start = (await handle.boundingBox())!, target = (await list.getByRole('listitem').first().boundingBox())!;
  const rowBefore = (await list.getByRole('listitem').last().boundingBox())!;
  const savedBeforeDrag = entries[FOOTBALL_PLAYERS_KEY];
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2, target.y + target.height / 2, { steps: 8 });
  await expect(list).toHaveAttribute('data-sorting', 'true');
  await page.clock.runFor(200);
  const dragged = list.locator('[data-dragging="true"]');
  const rowDuring = (await dragged.boundingBox())!;
  expect(rowDuring.width).toBe(rowBefore.width);
  expect(Math.abs(rowDuring.y - target.y)).toBeLessThanOrEqual(1);
  await expect.poll(async () => Math.abs((await list.getByRole('listitem').first().boundingBox())!.y - target.y - rowBefore.height)).toBeLessThanOrEqual(1);
  expect(await list.getByRole('listitem').evaluateAll(es => [...es].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(e => e.getAttribute('data-saved-player-id')))).toEqual([original[4], ...original.slice(0, 4)]);
  expect(await ids()).toEqual(original); // The displayed preview has not been saved yet.
  expect(entries[FOOTBALL_PLAYERS_KEY]).toBe(savedBeforeDrag);
  await dialog.screenshot({ path: info.outputPath('player-order-drag-desktop.png'), scale: 'css' });
  await page.mouse.up(); await page.clock.runFor(50);
  const reordered = [original[4], ...original.slice(0, 4)];
  await expect.poll(ids).toEqual(reordered);
  await expect.poll(() => JSON.parse(entries[FOOTBALL_PLAYERS_KEY] ?? '[]').map((p: { id: string }) => p.id)).toEqual(reordered);
  await expect(handle).toBeFocused();
  await handle.press('ArrowDown'); await page.clock.runFor(50);
  await expect.poll(ids).toEqual([original[0], original[4], ...original.slice(1, 4)]);
  await expect(handle).toBeFocused();
  await handle.press('Home'); await page.clock.runFor(50);
  await expect.poll(ids).toEqual(reordered);
  await handle.press('End'); await page.clock.runFor(50);
  await expect.poll(ids).toEqual(original);
  await handle.press('ArrowDown');
  await expect.poll(ids).toEqual(original);
  await handle.press('Home'); await page.clock.runFor(50);
  await expect(dialog.locator('.football-player-order-status')).toHaveText('Erling Haaland moved to position 1 of 5.');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await dialog.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    await expect(handle).toBeVisible();
    await dialog.screenshot({ path: info.outputPath(`player-order-${width}.png`), scale: 'css' });
    await page.emulateMedia({ reducedMotion: width === 390 ? 'reduce' : 'no-preference' });
    const grip = (await handle.boundingBox())!, bottom = (await list.getByRole('listitem').last().boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2, bottom.y + bottom.height / 2, { steps: 6 });
    await expect(list).toHaveAttribute('data-sorting', 'true');
    await expect.poll(async () => Math.abs((await list.getByRole('listitem').nth(1).boundingBox())!.y - (await list.locator('.football-player-drop-slot').boundingBox())!.y + bottom.height * 4)).toBeLessThanOrEqual(1);
    if (width === 390) expect(await list.getByRole('listitem').nth(1).evaluate(e => getComputedStyle(e).transitionDuration)).toBe('0s');
    expect(await list.getByRole('listitem').evaluateAll(es => [...es].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(e => e.getAttribute('data-saved-player-id')))).toEqual([...original.slice(0, 4), original[4]]);
    await dialog.screenshot({ path: info.outputPath(`player-order-live-${width}.png`), scale: 'css' });
    // Reverse within the same gesture. The preview must not oscillate as rows slide.
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2, { steps: 6 });
    await page.clock.runFor(400);
    await expect.poll(async () => Math.abs((await list.getByRole('listitem').nth(1).boundingBox())!.y - (await list.getByRole('listitem').first().boundingBox())!.y - bottom.height)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape'); await page.mouse.up();
    await expect(list.locator('.football-player-drop-slot')).toHaveCount(0);
    await expect.poll(ids).toEqual(reordered);
    expect(JSON.parse(entries[FOOTBALL_PLAYERS_KEY] ?? '[]').map((p: { id: string }) => p.id)).toEqual(reordered);
  }
  await dialog.press('Escape');
  expect(await section.locator('.football-player-card').evaluateAll(es => es.map(e => e.getAttribute('data-player-id')))).toEqual(reordered);
  await expect(section.locator('.football-player-skeleton')).toHaveCount(0);
  expect(statsRequests).toBe(requestsBeforeReorder);
  await page.reload();
  await expect(section.locator('.football-player-open')).toHaveCount(5);
  expect(await section.locator('.football-player-card').evaluateAll(es => es.map(e => e.getAttribute('data-player-id')))).toEqual(reordered);
  await section.getByRole('button', { name: 'Edit my players', exact: true }).click();
  await expect.poll(ids).toEqual(reordered);
  await list.getByRole('button', { name: 'Unfollow Erling Haaland', exact: true }).click();
  await expect.poll(ids).toEqual(original.slice(0, 4));
});

test('saved player handles support touch dragging and cancellation', async ({ page, isMobile }, info) => {
  test.skip(!isMobile, 'Touch gesture coverage uses the mobile browser.');
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  await page.getByRole('button', { name: 'Edit my players', exact: true }).click();
  const dialog = page.getByRole('dialog'), list = dialog.getByRole('list', { name: 'Saved players' });
  const handle = list.getByRole('button', { name: 'Reorder Erling Haaland', exact: true });
  const start = (await handle.boundingBox())!, target = (await list.getByRole('listitem').first().boundingBox())!;
  const session = await page.context().newCDPSession(page);
  const begin = () => session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x + start.width / 2, y: start.y + start.height / 2 }] });
  const move = () => session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x + start.width / 2, y: target.y + target.height / 2 }] });
  await begin(); await move();
  await expect(list).toHaveAttribute('data-sorting', 'true');
  await page.clock.runFor(200);
  expect(Math.abs((await list.locator('[data-dragging="true"]').boundingBox())!.y - target.y)).toBeLessThanOrEqual(1);
  await expect.poll(async () => (await list.getByRole('listitem').first().boundingBox())!.y).toBeGreaterThan(target.y + 40);
  await dialog.screenshot({ path: info.outputPath('player-order-drag-touch.png'), scale: 'css' });
  await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await expect(list.locator('[data-dragging], .football-player-drop-slot')).toHaveCount(0);
  expect(Math.abs((await list.getByRole('listitem').first().boundingBox())!.y - target.y)).toBeLessThanOrEqual(1);
  expect(await list.getByRole('listitem').evaluateAll(es => es.map(e => e.getAttribute('data-saved-player-id')))).toEqual(DEFAULT_FOOTBALL_PLAYERS.map(p => p.id));
  await begin(); await move();
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.clock.runFor(50);
  await expect(list.getByRole('listitem').first()).toHaveAttribute('data-saved-player-id', '253989');
  await expect.poll(() => JSON.parse(entries[FOOTBALL_PLAYERS_KEY] ?? '[]')[0]?.id).toBe('253989');
  await session.detach();
});

test('player reordering scrolls a full list on short screens and Escape cancels a drag', async ({ page }) => {
  const extras = [0, 1, 2].map(i => ({ id: String(800 + i), name: `Search player ${i}` }));
  const original = [...DEFAULT_FOOTBALL_PLAYERS, ...extras];
  entries[FOOTBALL_PLAYERS_KEY] = JSON.stringify(original);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  await page.getByRole('button', { name: 'Edit my players', exact: true }).click();
  const dialog = page.getByRole('dialog'), list = dialog.getByRole('list', { name: 'Saved players' });
  const handle = list.getByRole('button', { name: 'Reorder Search player 2', exact: true });
  await handle.scrollIntoViewIfNeeded();
  const start = (await handle.boundingBox())!, bounds = (await dialog.boundingBox())!;
  expect(await dialog.evaluate(e => e.scrollTop)).toBeGreaterThan(0);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2, bounds.y + 85, { steps: 8 });
  await page.clock.runFor(1200);
  await expect(list).toHaveAttribute('data-sorting', 'true');
  expect((await list.locator('[data-dragging="true"]').boundingBox())!.y).toBeLessThan((await list.getByRole('listitem').first().boundingBox())!.y);
  await page.mouse.up(); await page.clock.runFor(50);
  await expect(list.getByRole('listitem').first()).toHaveAttribute('data-saved-player-id', '802');
  const saved = entries[FOOTBALL_PLAYERS_KEY];
  const first = (await handle.boundingBox())!, next = (await list.getByRole('listitem').nth(1).boundingBox())!;
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(first.x + first.width / 2, next.y + next.height / 2, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  await expect(list.locator('[data-dragging], .football-player-drop-slot')).toHaveCount(0);
  expect(entries[FOOTBALL_PLAYERS_KEY]).toBe(saved);
  for (const player of original.slice(0, 7)) await list.getByRole('button', { name: `Unfollow ${player.name}`, exact: true }).click();
  await expect(handle).toBeDisabled();
});

test('skeleton, missing fields and retryable error hide unsupported player details', async ({ page }) => {
  let fail = false;
  entries[FOOTBALL_PLAYERS_KEY] = JSON.stringify([{ id: '800', name: 'No portrait player' }, ...DEFAULT_FOOTBALL_PLAYERS.slice(1)]);
  await page.route('**/api/football/players?**', async route => {
    await new Promise(resolve => setTimeout(resolve, 300));
    return fail ? route.fulfill({ status: 502, json: { error: 'Unavailable' } }) : route.fulfill({ json: { source: 'ESPN', players: [{ id: '800', name: 'No portrait player', fetchedAt: new Date(now).toISOString() }], unavailable: DEFAULT_FOOTBALL_PLAYERS.slice(1).map(p => p.id) } });
  });
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  await expect(page.locator('.football-player-skeleton').first()).toBeVisible();
  await expect(page.locator('.football-player-unavailable')).toHaveCount(4);
  const card = page.locator('[data-player-id="800"]');
  await expect(card.locator('.football-player-totals, .football-player-recent, .football-player-photo, .football-player-team, .football-player-position, .football-player-last')).toHaveCount(0);
  fail = true;
  await page.getByRole('button', { name: 'Retry player stats' }).click();
  await expect(page.getByRole('region', { name: 'My Players', exact: true }).getByRole('alert')).toContainText('Could not update player stats');
  await expect(card).toBeVisible();
  await expect(page.getByRole('region', { name: 'My Players', exact: true })).toContainText('Last updated');
});

test('portraits stay small at every width and broken photos disappear without affecting player data', async ({ page }, info) => {
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  const card = page.locator('[data-player-id="231388"]');
  await expect(card.locator('.football-player-photo')).toBeVisible();
  await expect(card.locator('.football-player-photo')).toHaveAttribute('src', '/football/players/kylian-mbappe.png');
  await expect(page.locator('[data-player-id="362150"] .football-player-photo')).toHaveAttribute('src', /fcbarcelona\.com/);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const avatar = card.locator('.football-player-avatar');
    const bounds = (await avatar.boundingBox())!;
    expect(bounds.width).toBeGreaterThanOrEqual(32); expect(bounds.width).toBeLessThanOrEqual(44);
    expect(bounds.height).toBe(bounds.width);
    expect(await avatar.evaluate(e => getComputedStyle(e).borderRadius)).toBe('50%');
    expect(await card.locator('.football-player-content').evaluate(e => e.scrollHeight - e.closest('article')!.clientHeight)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await card.screenshot({ path: info.outputPath(`portrait-card-${width}.png`), scale: 'css' });
  }
  await page.route('**/football/players/kylian-mbappe.png', route => route.abort());
  await page.reload();
  await expect(card.locator('.football-player-avatar')).toHaveCount(0);
  await expect(card).toContainText('Kylian Mbappé'); await expect(card).toContainText('Goals');
  await expect(card.locator('.football-player-photo')).toHaveCount(0);
});

test('shows a matched external portrait on the card and credits it in player details', async ({ page }, info) => {
  const cole = { ...players[0], id: '999991', name: 'External portrait player', team: { name: 'Chelsea' }, photo: 'https://r2.thesportsdb.com/images/media/player/cutout/cole.png' };
  entries[FOOTBALL_PLAYERS_KEY] = JSON.stringify([{ id: cole.id, name: cole.name }]);
  await page.route('https://r2.thesportsdb.com/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40"/></svg>' }));
  await page.route('**/api/football/players?**', route => route.fulfill({ json: { source: 'ESPN', players: [cole], unavailable: [] } }));
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  const card = page.locator('[data-player-id="999991"]');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(card.locator('.football-player-photo')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await card.screenshot({ path: info.outputPath(`external-photo-${width}.png`) });
  }
  await card.getByRole('button', { name: 'Open External portrait player stats' }).click();
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Photo: TheSportsDB ↗' })).toBeVisible();
});

test('selected uploads take precedence and Olise has a portrait when followed', async ({ page }, info) => {
  const olise = { ...players[0], id: '286831', name: 'Michael Olise' };
  entries[FOOTBALL_PLAYERS_KEY] = JSON.stringify([...DEFAULT_FOOTBALL_PLAYERS, { id: olise.id, name: olise.name }]);
  await page.route('**/api/football/players?**', route => route.fulfill({ json: { source: 'ESPN', players: [...players, olise].map(p => ({ ...p, photo: p.id === '362150' ? undefined : 'https://a.espncdn.com/unselected.png' })), unavailable: [] } }));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  for (const [id, file] of [['231388', 'kylian-mbappe'], ['291281', 'jude-bellingham'], ['252107', 'vinicius-junior'], ['253989', 'erling-haaland'], ['286831', 'michael-olise']]) {
    const card = page.locator(`[data-player-id="${id}"]`);
    const photo = card.locator('.football-player-photo');
    await photo.scrollIntoViewIfNeeded();
    await expect(photo).toHaveAttribute('src', `/football/players/${file}.png`);
    await expect.poll(() => photo.evaluate(e => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await card.screenshot({ path: info.outputPath(`selected-portrait-${file}.png`), scale: 'css' });
    await card.getByRole('button', { name: /^Open/ }).click();
    await expect(page.getByRole('dialog').locator('.football-player-photo')).toHaveAttribute('src', `/football/players/${file}.png`);
    await expect(page.getByRole('dialog').locator('.football-player-photo-credit')).toHaveCount(0);
    await page.getByRole('dialog').getByRole('button', { name: 'Close details' }).click();
  }
});


test('Palmer and Kane use the supplied portraits on cards and in details', async ({page}, info)=>{
  const selected=[{...players[0],id:'296395',name:'Cole Palmer',team:{name:'Chelsea'}},{...players[0],id:'142200',name:'Harry Kane',team:{name:'Bayern Munich'}}];
  entries[FOOTBALL_PLAYERS_KEY]=JSON.stringify(selected.map(({id,name})=>({id,name})));
  await page.route('**/api/football/players?**',route=>route.fulfill({json:{source:'ESPN',players:selected.map(p=>({...p,photo:'https://a.espncdn.com/unselected.png'})),unavailable:[]}}));
  await page.goto('/football');
  await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'Grid',exact:true}).click();
  for(const width of [360,390,768,1024,1440]){
    await page.setViewportSize({width,height:900});
    for(const [id,name,file] of [['296395','Cole Palmer','cole-palmer'],['142200','Harry Kane','harry-kane']]){
      const card=page.locator('[data-player-id="'+id+'"]');const photo=card.locator('.football-player-photo');
      await expect(photo).toHaveAttribute('src','/football/players/'+file+'.png');
      await expect.poll(()=>photo.evaluate(image=>(image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await card.screenshot({path:info.outputPath(file+'-'+width+'.png')});
      await card.getByRole('button',{name:'Open '+name+' stats',exact:true}).click();
      await expect(page.getByRole('dialog').locator('.football-player-photo')).toHaveAttribute('src','/football/players/'+file+'.png');
      await page.keyboard.press('Escape');
    }
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
});


test('football list shares cards, sortable totals, saved ordering and match details',async({page},info)=>{
  test.setTimeout(90000);await page.setViewportSize({width:1440,height:900});await page.goto('/football');
  const section=page.getByRole('region',{name:'My Players',exact:true});await expect(section.getByRole('button',{name:'List',exact:true})).toHaveAttribute('aria-pressed','true');
  const table=section.getByRole('table',{name:'Football player league statistics'});
  await expect(table.locator('tbody tr')).toHaveCount(5);
  const first=table.locator('[data-player-id="231388"]');await expect(first.locator('td').nth(3)).toHaveText('20');await expect(first.locator('td').nth(4)).toHaveText('10');await expect(first.locator('td').nth(5)).toHaveText('-');await expect(first.locator('.football-yellow-card')).toHaveCount(0);await expect(table.locator('[data-player-id="252107"] .football-yellow-card')).toHaveCount(3);await expect(table.locator('[data-player-id="253989"] .football-yellow-card')).toHaveCount(4);const cardHelp=table.getByRole('button',{name:'Vinícius Júnior: 3 yellow cards',exact:true});await cardHelp.focus();await expect(page.getByRole('tooltip')).toContainText('Each yellow icon represents one card');await cardHelp.press('Escape');await expect(first.locator('.football-player-next-empty')).toContainText('Next match unavailable');await expect(first.locator('.football-player-next-empty')).not.toContainText('Won');await expect(first).not.toContainText('Updated Today');
  await section.getByRole('button',{name:'Sort by appearances',exact:true}).click();await expect(table.locator('tbody tr').first()).toHaveAttribute('data-player-id','253989');await expect(table.locator('tbody tr').first().locator('td').nth(2)).toHaveText('14');
  await section.getByRole('button',{name:'Sort by goals',exact:true}).click();await expect(table.locator('tbody tr').first()).toHaveAttribute('data-player-id','253989');await expect(table.getByRole('columnheader').filter({hasText:'Goals'})).toHaveAttribute('aria-sort','descending');
  await expect(table.getByRole('button',{name:'Reorder Kylian Mbappé',exact:true})).toBeDisabled();expect(entries[FOOTBALL_PLAYERS_KEY]).toBeUndefined();
  await section.getByRole('button',{name:'Restore saved order',exact:true}).click();
  const handle=table.getByRole('button',{name:'Reorder Kylian Mbappé',exact:true});await handle.scrollIntoViewIfNeeded();await handle.focus();await page.clock.runFor(100);await page.waitForTimeout(100);await handle.press('Space');await page.clock.runFor(100);await expect(handle.locator('xpath=ancestor::tr')).toHaveAttribute('data-dragging','true');await page.waitForTimeout(100);await page.keyboard.press('ArrowDown');await page.clock.runFor(100);await page.waitForTimeout(100);await page.keyboard.press('Space');
  await expect.poll(()=>JSON.parse(entries[FOOTBALL_PLAYERS_KEY]??'[]').map((p:{id:string})=>p.id)).toEqual(['362150','231388','291281','252107','253989']);
  const row=table.locator('[data-player-id="231388"]');await row.locator('.football-player-dot').first().focus();await expect(page.getByRole('tooltip')).toContainText('Villarreal');await row.locator('.football-player-dot').first().press('Escape');
  await row.getByRole('button',{name:'Open Kylian Mbappé stats',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('Last 5 matches');await page.getByRole('dialog').press('Escape');await expect(row.getByRole('button',{name:'Open Kylian Mbappé stats',exact:true})).toBeFocused();
  for(const width of [360,390,768,1024,1440]){
    await page.setViewportSize({width,height:900});await section.scrollIntoViewIfNeeded();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    const scroller=section.getByRole('region',{name:'Football player statistics table'});expect(await scroller.evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);
    await section.screenshot({path:info.outputPath('football-list-'+width+'.png')});
  }
  await section.getByRole('button',{name:'Grid',exact:true}).click();await expect(section.locator('.football-player-card').first()).toHaveAttribute('data-player-id','362150');await section.getByRole('button',{name:'List',exact:true}).click();await table.locator('[data-player-id="231388"]').click({button:'right'});await page.getByRole('menuitem',{name:'Remove Kylian Mbappé from favorites',exact:true}).click();await expect(table.locator('tbody tr')).toHaveCount(4);
});

test('football list keeps missing totals last and long identities readable',async({page},info)=>{
  await page.setViewportSize({width:1440,height:900});
  const custom=players.map((p,i)=>({...p,name:i===0?'A very long football player name with multiple family names':p.name,team:{name:i===0?'A football club with a very long full official name':p.team!.name,logo:'https://a.espncdn.com/test-team.png'},goals:i===0?undefined:i===1?0:p.goals,appearances:i===0?undefined:p.appearances}));
  await page.route('https://a.espncdn.com/test-team.png',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="7" fill="green"/></svg>'}));
  entries[FOOTBALL_PLAYERS_KEY]=JSON.stringify(custom.map(({id,name})=>({id,name})));
  await page.route('**/api/football/players?**',route=>route.fulfill({json:{source:'ESPN',players:custom,unavailable:[]}}));
  await page.goto('/football');await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'List',exact:true}).click();const table=page.getByRole('table',{name:'Football player league statistics'});
  await page.getByRole('button',{name:'Sort by appearances',exact:true}).click();await expect(table.locator('tbody tr').last().locator('td').nth(2)).toHaveText('—');await page.getByRole('button',{name:'Sort by goals',exact:true}).click();await expect(table.locator('tbody tr').last()).toHaveAttribute('data-player-id','231388');await page.getByRole('button',{name:'Sort by goals',exact:true}).click();await expect(table.locator('tbody tr').last()).toHaveAttribute('data-player-id','231388');await expect(table.locator('tbody tr').first()).toHaveAttribute('data-player-id','362150');
  for(const width of [390,1024,1440]){await page.setViewportSize({width,height:900});const row=table.locator('[data-player-id="231388"]');const name=row.locator('.football-player-name');await expect(name).toHaveAttribute('title',custom[0].name);await expect(name).toHaveCSS('text-overflow','ellipsis');const team=row.locator('.football-player-team > span');await expect(team.locator('..')).toHaveAttribute('title',custom[0].team.name);await expect(team).toHaveCSS('text-overflow','ellipsis');expect((await row.boundingBox())!.height).toBeLessThanOrEqual(80);const geometry=await row.evaluate(e=>{const name=e.querySelector('.football-player-name')!.getBoundingClientRect(),details=e.querySelector('.football-player-details')!.getBoundingClientRect(),avatar=e.querySelector('.football-player-avatar')?.getBoundingClientRect();return {name:name.x,team:details.x,avatar:avatar?.width,gap:details.top-name.bottom,handle:e.querySelector('.football-player-list-drag')!.getBoundingClientRect().width};});expect(geometry.name).toBe(geometry.team);if(geometry.avatar)expect(geometry.avatar).toBe(36);expect(geometry.gap).toBe(3);expect(geometry.handle).toBe(24);await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);await table.screenshot({path:info.outputPath('football-list-long-'+width+'.png')});}
});

test('football list expands every player and reveals sort arrows on interaction',async({page},info)=>{
  const expanded=Array.from({length:8},(_,i)=>({...players[i%players.length],id:String(9000+i),name:'Football player '+i}));
  entries[FOOTBALL_PLAYERS_KEY]=JSON.stringify(expanded.map(({id,name})=>({id,name})));
  await page.route('**/api/football/players?**',route=>route.fulfill({json:{source:'ESPN',players:expanded,unavailable:[]}}));
  await page.goto('/football');await page.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:'List',exact:true}).click();
  const section=page.getByRole('region',{name:'My Players',exact:true});const scroller=section.getByRole('region',{name:'Football player statistics table'});const tableRows=section.locator('tbody tr');
  await expect(tableRows).toHaveCount(8);expect(await scroller.evaluate(e=>e.scrollHeight-e.clientHeight)).toBeLessThanOrEqual(1);
  const sort=page.getByRole('button',{name:'Sort by goals',exact:true}),arrow=sort.locator('.football-player-list-sort-arrow');
  await page.mouse.move(0,0);await expect(arrow).toHaveCSS('opacity','0');await sort.hover();await expect(arrow).toHaveCSS('opacity','1');await page.mouse.move(0,0);await sort.focus();await page.keyboard.press('Shift+Tab');await page.keyboard.press('Tab');await expect(arrow).toHaveCSS('opacity','1');
  for(const width of [360,390,768,1024,1440]){await page.setViewportSize({width,height:900});await scroller.evaluate(e=>e.scrollTop=0);expect(await scroller.evaluate(e=>e.scrollHeight-e.clientHeight)).toBeLessThanOrEqual(1);await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);if(width===1440){expect(await scroller.evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);const gutters=await section.locator('.football-player-list-table').evaluate(table=>{const row=table.querySelector('tbody tr')!,handle=row.querySelector('.football-player-list-drag')!.getBoundingClientRect(),cell=row.querySelector('.football-player-list-recent')!,bounds=table.getBoundingClientRect();return {left:handle.left-bounds.left,right:bounds.right-cell.getBoundingClientRect().right+parseFloat(getComputedStyle(cell).paddingRight)};});expect(Math.abs(gutters.left-gutters.right)).toBeLessThanOrEqual(1);expect(gutters.left).toBe(16);console.log('Football table gutters',gutters);}
    await section.screenshot({path:info.outputPath('football-edge-'+width+'.png')});}
  await tableRows.last().scrollIntoViewIfNeeded();await expect(tableRows.last()).toBeInViewport();await section.screenshot({path:info.outputPath('football-edge-bottom.png')});
});

test('football list previews avoid numeric columns and ordering help stays optional',async({page},info)=>{
  await page.goto('/football');const section=page.getByRole('region',{name:'My Players',exact:true});
  const help=section.getByRole('button',{name:'How to reorder players',exact:true});const before=await section.locator('.football-player-list-shell').evaluate(e=>e.getBoundingClientRect().top+scrollY);await help.click();await expect(page.getByRole('tooltip')).toContainText('Escape to cancel');expect(await section.locator('.football-player-list-shell').evaluate(e=>e.getBoundingClientRect().top+scrollY)).toBe(before);await help.press('Escape');await expect(help).toHaveAttribute('aria-expanded','false');
  for(const width of [360,390,768,1024,1440]){
    await page.setViewportSize({width,height:900});const row=section.locator('[data-player-id="231388"]');const dot=row.locator('.football-player-dot').first();await dot.evaluate(e=>(e as HTMLElement).blur());await dot.focus();await page.clock.runFor(100);const tip=page.locator('.football-player-form-tooltip');await expect(tip).toContainText('Villarreal');
    const bounds=(await tip.boundingBox())!;expect(bounds.x).toBeGreaterThanOrEqual(8);expect(bounds.x+bounds.width).toBeLessThanOrEqual(width-8);
    if(width>=600&&await tip.getAttribute('data-placement')!=='docked'){const stats=await row.locator('td[data-stat]:visible').last().boundingBox();expect(bounds.x).toBeGreaterThanOrEqual(stats!.x+stats!.width);}
    if(width<600)await expect(tip).toHaveAttribute('data-placement','docked');
    await page.screenshot({path:info.outputPath('football-preview-'+width+'.png')});await dot.press('Escape');await expect(tip).toHaveCount(0);
  }
  const scroller=section.locator('.football-player-list-scroll');expect(await scroller.evaluate(e=>getComputedStyle(e,'::-webkit-scrollbar').width)).toBe('6px');
});

test('Football tabs separate players and leagues and preserve player controls',async({page})=>{
 await page.goto('/football');const tabs=page.getByRole('tablist',{name:'Football views'}),playersTab=tabs.getByRole('tab',{name:'My Players',exact:true}),leaguesTab=tabs.getByRole('tab',{name:'Leagues',exact:true});
 await expect(playersTab).toHaveAttribute('aria-selected','true');await expect(page.getByRole('table',{name:'Football player league statistics'})).toBeVisible();await expect(page.getByRole('heading',{name:'Leagues I follow',exact:true})).toBeHidden();
 await playersTab.focus();await page.keyboard.press('ArrowRight');await expect(leaguesTab).toBeFocused();await expect(leaguesTab).toHaveAttribute('aria-selected','true');await expect(page.getByRole('heading',{name:'Leagues I follow',exact:true})).toBeVisible();await expect(page.getByRole('table',{name:'Football player league statistics'})).toBeHidden();
 await page.keyboard.press('Home');await expect(playersTab).toHaveAttribute('aria-selected','true');await expect(page.getByRole('button',{name:'List',exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.getByRole('table',{name:'Football player league statistics'}).locator('tbody tr')).toHaveCount(5);
});

test('player rows show next club fixtures and compact saved-stat icons',async({page},info)=>{
 const clubPlayers=players.map((p,i)=>({...p,cached:true,matches:i===1?undefined:p.matches,team:{...p.team!,id:'86'}}));
 await page.route('**/api/football/players?**',route=>route.fulfill({json:{source:'ESPN',players:clubPlayers,unavailable:[]}}));
 const upcoming={id:'esp.1:next',competition:'esp.1',date:'2026-10-15T17:00Z',timeConfirmed:true,home:{id:'86',name:'Real Madrid'},away:{id:'94',name:'Next opponent with a long full official club name'},state:'pre',status:'Scheduled',verification:'reported'};
 await page.route('**/api/football',route=>route.fulfill({json:{source:'ESPN',checkedAt:new Date(now).toISOString(),windowStart:'2026-10-01T00:00Z',windowEnd:'2026-11-13T00:00Z',competitions:FOOTBALL_COMPETITIONS.map(c=>({id:c.id,fetchedAt:new Date(now).toISOString(),validation:'passed',cached:false,stale:false,matches:c.id==='esp.1'?[upcoming]:[]}))}}));
 await page.goto('/football');const section=page.getByRole('region',{name:'My Players',exact:true}),row=section.locator('[data-player-id="231388"]');
 const preview=row.getByRole('button',{name:'Next match details for Kylian Mbappé',exact:true});await expect(preview).toContainText('Next opponent');await expect(preview).toContainText('MYT');await preview.focus();await expect(page.getByRole('tooltip')).toContainText('La Liga');await expect(page.getByRole('tooltip')).toContainText('Next opponent with a long full official club name');await preview.press('Escape');await expect(preview).toHaveAttribute('aria-expanded','false');await preview.click();await expect(preview).toHaveAttribute('aria-expanded','true');await preview.press('Escape');await expect(row.getByRole('img',{name:'Saved stats (cached, not live)',exact:true})).toHaveCount(1);const leagueHelp=row.getByRole('button',{name:'League and data details for Kylian Mbappé',exact:true});const nameBounds=(await row.getByRole('button',{name:'Open Kylian Mbappé stats',exact:true}).boundingBox())!,infoBounds=(await leagueHelp.boundingBox())!;expect(infoBounds.x-nameBounds.x-nameBounds.width).toBeGreaterThanOrEqual(0);expect(infoBounds.x-nameBounds.x-nameBounds.width).toBeLessThanOrEqual(6);await expect(section.locator('thead')).not.toContainText('2026-27');await expect(section.locator('.football-player-scope')).toContainText('Season 2026–27');await leagueHelp.focus();await expect(page.getByRole('tooltip')).toContainText('2026-27');await expect(page.getByRole('tooltip')).toContainText('LALIGA');await leagueHelp.press('Escape');await expect(row.locator('.football-player-list-scope')).toHaveCount(0);
 for(const width of [360,390,768,1024,1440]){await page.setViewportSize({width,height:900});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);if(width===1440){expect((await row.boundingBox())!.height).toBeLessThanOrEqual(72);const alignment=await row.evaluate(e=>{const mid=(s:string)=>{const b=e.querySelector(s)!.getBoundingClientRect();return b.y+b.height/2};return Math.abs(mid('.football-player-identity')-mid('.football-player-list-drag'));});expect(alignment).toBeLessThanOrEqual(1);expect((await row.locator('.football-player-list-recent').boundingBox())!.width).toBe(284);}
 const positions=await section.locator('.football-player-list-next-slot').evaluateAll(elements=>elements.map(e=>e.getBoundingClientRect().left));expect(Math.max(...positions)-Math.min(...positions)).toBeLessThanOrEqual(0.5);await expect(section.locator('.football-star')).toHaveCount(0);await section.screenshot({path:info.outputPath('football-next-'+width+'.png')});}
});

test('player context menu supports keyboard dismissal and half-screen layout without a star column',async({page},info)=>{
 await page.goto('/football');const section=page.getByRole('region',{name:'My Players',exact:true}),table=section.getByRole('table'),name=table.getByRole('button',{name:'Open Kylian Mbappé stats',exact:true});
 await name.focus();await name.press('Shift+F10');await expect(page.getByRole('menu')).toBeVisible();await expect(page.getByRole('menuitem')).toBeFocused();await page.keyboard.press('Escape');await expect(page.getByRole('menu')).toHaveCount(0);await expect(name).toBeFocused();
 for(const width of [1280,1366,1440]){await page.setViewportSize({width,height:900});await expect(section.locator('.football-star')).toHaveCount(0);expect(await section.locator('.football-player-list-scroll').evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);await section.screenshot({path:info.outputPath('football-no-star-'+width+'.png')});}
});

test('yellow-card tooltip shows reported game dates and opponents with complete and partial history',async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});
 const records=[{id:'yc-old',date:'2026-09-01T12:00Z',opponent:'Older league opponent',yellowCards:1},{id:'yc-new',date:'2026-10-10T12:00Z',opponent:'Recent league opponent',yellowCards:1}];
 const custom=players.map((p,i)=>({...p,yellowCards:i===0?2:i===1?3:p.yellowCards,yellowCardMatches:i<2?records:undefined,yellowCardHistoryComplete:i===0}));await page.route('**/api/football/players?**',route=>route.fulfill({json:{source:'ESPN',players:custom,unavailable:[]}}));await page.goto('/football');const section=page.getByRole('region',{name:'My Players',exact:true});const card=section.getByRole('button',{name:'Kylian Mbappé: 2 yellow cards',exact:true});await card.focus();await expect(page.getByRole('tooltip')).toContainText('Older league opponent');await expect(page.getByRole('tooltip')).toContainText('1 Sept 2026');await expect(page.getByRole('tooltip')).toContainText('All season cards accounted for');await page.screenshot({path:info.outputPath('yellow-card-game-history.png')});await card.press('Escape');const partial=section.getByRole('button',{name:'Lamine Yamal: 3 yellow cards',exact:true});await partial.click();await expect(page.getByRole('tooltip')).toContainText('known records for 2 of 3 cards');await partial.press('Escape');await section.getByRole('button',{name:'Open Kylian Mbappé stats',exact:true}).click();await expect(page.getByRole('dialog').getByRole('region',{name:'Yellow-card history',exact:true})).toContainText('Older league opponent');
});

test('progressively collapses secondary statistics without horizontal overflow and retains full details',async({page},info)=>{
 await page.goto('/football');const section=page.getByRole('region',{name:'My Players',exact:true}),table=section.getByRole('table'),scroller=section.locator('.football-player-list-scroll');
 let previous=10;
 for(const width of [1600,1440,1280,1100,960,800,650,480,390,360]){await page.setViewportSize({width,height:900});const visible=await table.locator('thead th[data-stat]:visible').count();expect(visible).toBeLessThanOrEqual(previous);previous=visible;await expect(table.getByRole('button',{name:'Sort by goals',exact:true})).toBeVisible();expect(await scroller.evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);if([1440,960,390].includes(width))await section.screenshot({path:info.outputPath('priority-stats-'+width+'.png')});}
 await section.getByRole('button',{name:'Open Kylian Mbappé stats',exact:true}).click();const details=page.getByRole('dialog').locator('.football-player-full-stats');await expect(details).toContainText('Shots');await expect(details).toContainText('SOT');await expect(details).toContainText('YC');await expect(details.locator('dd')).toHaveText(['1','0','10','20','10','0']);
});
