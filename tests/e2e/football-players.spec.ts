import { test, expect } from './football-test';
import { DEFAULT_FOOTBALL_PLAYERS, FOOTBALL_PLAYERS_KEY } from '../../src/state/footballPlayers';
import type { FootballPlayer, FootballPlayersSnapshot } from '../../src/types/footballPlayers';

const now = Date.parse('2026-10-13T12:00Z');
const players: FootballPlayer[] = DEFAULT_FOOTBALL_PLAYERS.map((p, i) => ({ ...p, team: { name: i === 1 ? 'Barcelona' : i === 4 ? 'Manchester City' : 'Real Madrid' }, position: i === 2 ? 'Midfielder' : 'Forward', goals: i + 1, assists: i, league: i === 4 ? 'Premier League' : 'LALIGA', season: '2026-27', fetchedAt: new Date(now).toISOString(), link: `https://www.espn.com/soccer/player/stats/_/id/${p.id}`,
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
  const section = page.getByRole('region', { name: 'My Players', exact: true });
  await expect(section.locator('.football-player-open')).toHaveCount(5);
  expect(await section.evaluate(e => e.previousElementSibling?.getAttribute('aria-label'))).toBe('My Matches');
  expect(await section.evaluate(e => e.nextElementSibling?.textContent)).toContain('Leagues I follow');
  const card = section.locator('[data-player-id="231388"]');
  await expect(card).toContainText('This season · LALIGA');
  await expect(card.locator('.football-player-last')).toHaveText('1 goal vs Villarreal · 13 Oct');
  await expect(card.getByRole('img', { name: 'Scored in the last 24 hours' })).toBeVisible();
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
    expect(await section.locator('.football-player-row').evaluate(e => getComputedStyle(e).scrollSnapType)).toBe('x mandatory');
    expect(await section.locator('.football-player-card').evaluateAll(es => new Set(es.map(e => `${e.clientWidth}x${e.clientHeight}`)).size)).toBe(1);
    expect(await section.locator('.football-player-card').first().evaluate(e => e.getBoundingClientRect().height)).toBe(276);
    expect(await section.locator('.football-player-row').evaluate(e => getComputedStyle(e).scrollbarWidth)).toBe('none');
    const rail = section.locator('.football-player-row');
    await rail.focus(); await rail.press('Home'); await page.clock.runFor(600);
    await expect(section.getByRole('button', { name: 'Previous player', exact: true })).toBeDisabled();
    const step = await section.locator('.football-player-card').first().evaluate(e => e.getBoundingClientRect().width + 16);
    await section.getByRole('button', { name: 'Next player', exact: true }).click();
    await page.clock.runFor(600);
    await expect.poll(() => rail.evaluate(e => e.scrollLeft)).toBeCloseTo(step, 0);
    await section.getByRole('button', { name: 'Previous player', exact: true }).click();
    await page.clock.runFor(600);
    await expect.poll(() => rail.evaluate(e => e.scrollLeft)).toBeCloseTo(0, 0);
    await section.screenshot({ path: info.outputPath(`players-${width}.png`), scale: 'css' });
    const gap = await section.evaluate(e => {
      const arrow = e.querySelector('[aria-label="Previous player"]')!.getBoundingClientRect();
      const first = e.querySelector('.football-player-card')!.getBoundingClientRect();
      return first.left - arrow.right;
    });
    expect(gap).toBeGreaterThanOrEqual(16); expect(gap).toBeLessThanOrEqual(24.5);
    if (width === 1440) {
      const layout = await rail.evaluate(e => {
        const bounds = e.getBoundingClientRect();
        const cards = [...e.querySelectorAll('.football-player-card')].map(c => c.getBoundingClientRect());
        return { width: cards[0].width, visible: cards.filter(c => c.left >= bounds.left - 1 && c.right <= bounds.right + 1).length };
      });
      expect(layout.visible).toBe(3); expect(layout.width).toBeGreaterThanOrEqual(290); expect(layout.width).toBeLessThanOrEqual(310);
    }
    await card.getByRole('button', { name: 'Open Kylian Mbappé stats' }).click();
    expect(await dialog.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    expect(await dialog.evaluate(e => e.getBoundingClientRect().height)).toBeLessThan(620);
    for (const height of await dialog.getByRole('listitem').evaluateAll(es => es.map(e => e.getBoundingClientRect().height))) { expect(height).toBeGreaterThanOrEqual(60); expect(height).toBeLessThanOrEqual(75); }
    expect(await dialog.locator('.football-player-match-score').first().evaluate(e => Number(getComputedStyle(e).fontWeight))).toBeGreaterThanOrEqual(700);
    await dialog.screenshot({ path: info.outputPath(`player-modal-${width}.png`), scale: 'css' });
    await dialog.press('Escape');
  }
  await page.setViewportSize({ width: 390, height: 900 });
  const row = section.getByRole('region', { name: 'My player cards', exact: true });
  await expect.poll(() => row.evaluate(e => e.clientWidth - e.querySelector('.football-player-card')!.getBoundingClientRect().width)).toBeCloseTo(8, 0);
  await row.focus(); await row.press('ArrowRight'); await page.clock.runFor(500);
  await expect.poll(() => row.evaluate(e => e.scrollLeft)).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await card.evaluate(e => getComputedStyle(e).animationName)).toBe('none');
});

test('form tooltip stays outside card data, prefers below and falls back above at the viewport edge', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/football');
  const card = page.locator('[data-player-id="231388"]');
  await expect(page.locator('.football-player-open')).toHaveCount(5);
  await card.scrollIntoViewIfNeeded();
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

test('mouse dragging snaps one card without opening a player, and horizontal wheel input works', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/football');
  const row = page.getByRole('region', { name: 'My player cards', exact: true });
  await expect(page.locator('.football-player-open')).toHaveCount(5);
  await row.scrollIntoViewIfNeeded();
  const bounds = (await row.boundingBox())!;
  const step = await page.locator('.football-player-card').first().evaluate(e => e.getBoundingClientRect().width + 16);
  const x = bounds.x + bounds.width - 20, y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x - step, y, { steps: 12 }); await page.mouse.up();
  await page.clock.runFor(600);
  await expect.poll(() => row.evaluate(e => e.scrollLeft)).toBeCloseTo(step, 0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.mouse.move(bounds.x + bounds.width / 2, y);
  await page.mouse.wheel(step, 0); await page.clock.runFor(1000);
  await expect.poll(() => row.evaluate(e => e.scrollLeft)).toBeGreaterThan(step);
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
  await expect(page.locator('.football-player-open')).toHaveCount(4);
  await expect(page.locator('.football-player-skeleton')).toHaveCount(1);
  release();
  await expect(page.locator('.football-player-unavailable')).toHaveCount(1);
  await expect(page.locator('.football-player-open')).toHaveCount(4);
  await expect(page.getByRole('region', { name: 'My Players', exact: true }).getByRole('alert')).toContainText('Some player stats');
});

test('search, eight-player limit, remove, persist and empty state', async ({ page }) => {
  await page.goto('/football');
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

test('saved count and clickable position dots report overlapping card ranges across widths and removals', async ({ page }, info) => {
  entries[FOOTBALL_PLAYERS_KEY] = JSON.stringify([...DEFAULT_FOOTBALL_PLAYERS, { id: '800', name: 'Search player 0' }]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/football');
  const section = page.getByRole('region', { name: 'My Players', exact: true });
  const positions = section.getByRole('group', { name: 'Player positions', exact: true });
  const range = section.locator('.football-player-range');
  await expect(section.locator('.football-player-saved-count')).toHaveText('6 saved');
  await expect(range).toHaveText('Showing 1–3 of 6');
  await expect(positions.getByRole('button')).toHaveCount(4);
  await expect(positions.getByRole('button', { name: 'Show players 1–3 of 6', exact: true })).toHaveAttribute('aria-current', 'true');
  await section.getByRole('button', { name: 'Next player', exact: true }).click();
  await page.clock.runFor(600);
  await expect(range).toHaveText('Showing 2–4 of 6');
  await expect(positions.getByRole('button', { name: 'Show players 2–4 of 6', exact: true })).toHaveAttribute('aria-current', 'true');
  await positions.getByRole('button', { name: 'Show players 4–6 of 6', exact: true }).click();
  await page.clock.runFor(600);
  await expect(range).toHaveText('Showing 4–6 of 6');
  await expect(section.getByRole('button', { name: 'Next player', exact: true })).toBeDisabled();
  await section.screenshot({ path: info.outputPath('six-saved-last-range-1440.png'), scale: 'css' });
  await positions.getByRole('button', { name: 'Show players 1–3 of 6', exact: true }).focus();
  await positions.getByRole('button', { name: 'Show players 1–3 of 6', exact: true }).press('Enter');
  await page.clock.runFor(600); await expect(range).toHaveText('Showing 1–3 of 6');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const row = section.getByRole('region', { name: 'My player cards', exact: true });
    await row.focus(); await row.press('Home'); await page.clock.runFor(600);
    await expect(section.getByRole('button', { name: 'Previous player', exact: true })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(await section.locator('.football-player-navigation').evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    await section.screenshot({ path: info.outputPath(`pagination-${width}.png`), scale: 'css' });
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(positions.getByRole('button')).toHaveCount(6);
  await positions.getByRole('button', { name: 'Show player 6 of 6', exact: true }).click();
  await page.clock.runFor(600); await expect(range).toHaveText('Showing 6 of 6');
  await expect(section.getByRole('button', { name: 'Next player', exact: true })).toBeDisabled();
  await positions.getByRole('button', { name: 'Show player 1 of 6', exact: true }).click();
  await page.clock.runFor(600); await expect(range).toHaveText('Showing 1 of 6');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(range).toHaveText('Showing 1–3 of 6');
  await section.getByRole('button', { name: 'Unfollow Kylian Mbappé', exact: true }).click();
  await expect(section.locator('.football-player-saved-count')).toHaveText('5 saved');
  await expect(range).toHaveText('Showing 1–3 of 5');
  await expect(positions.getByRole('button')).toHaveCount(3);
});

test('skeleton, missing fields and retryable error hide unsupported player details', async ({ page }) => {
  let fail = false;
  entries[FOOTBALL_PLAYERS_KEY] = JSON.stringify([{ id: '800', name: 'No portrait player' }, ...DEFAULT_FOOTBALL_PLAYERS.slice(1)]);
  await page.route('**/api/football/players?**', async route => {
    await new Promise(resolve => setTimeout(resolve, 300));
    return fail ? route.fulfill({ status: 502, json: { error: 'Unavailable' } }) : route.fulfill({ json: { source: 'ESPN', players: [{ id: '800', name: 'No portrait player', fetchedAt: new Date(now).toISOString() }], unavailable: DEFAULT_FOOTBALL_PLAYERS.slice(1).map(p => p.id) } });
  });
  await page.goto('/football');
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
  const card = page.locator('[data-player-id="231388"]');
  await expect(card.locator('.football-player-photo')).toBeVisible();
  await expect(card.locator('.football-player-photo')).toHaveAttribute('src', '/football/players/kylian-mbappe.png');
  await expect(page.locator('[data-player-id="362150"] .football-player-photo')).toHaveAttribute('src', /fcbarcelona\.com/);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const avatar = card.locator('.football-player-avatar');
    const bounds = (await avatar.boundingBox())!;
    expect(bounds.width).toBeGreaterThanOrEqual(32); expect(bounds.width).toBeLessThanOrEqual(40);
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

test('selected uploads take precedence and Olise has a portrait when followed', async ({ page }, info) => {
  const olise = { ...players[0], id: '286831', name: 'Michael Olise' };
  entries[FOOTBALL_PLAYERS_KEY] = JSON.stringify([...DEFAULT_FOOTBALL_PLAYERS, { id: olise.id, name: olise.name }]);
  await page.route('**/api/football/players?**', route => route.fulfill({ json: { source: 'ESPN', players: [...players, olise].map(p => ({ ...p, photo: p.id === '362150' ? undefined : 'https://a.espncdn.com/unselected.png' })), unavailable: [] } }));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/football');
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
