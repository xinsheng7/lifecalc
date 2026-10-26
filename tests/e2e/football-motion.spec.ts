import { expect, test } from './football-test';
import { FOOTBALL_COMPETITIONS } from '../../src/data/footballCompetitions';
import { DEFAULT_FAVORITE_TEAMS, FOOTBALL_TEAMS_KEY } from '../../src/state/footballFavorites';
import type { FootballMatch, FootballSnapshot } from '../../src/types/football';

const now = Date.parse('2026-10-12T07:00Z');
const fixture = (id: string, home: string, name: string, hours: number, competition = 'esp.1'): FootballMatch => ({
  id: `${competition}:${id}`, competition, date: new Date(now + hours * 3600_000).toISOString(), timeConfirmed: true,
  verification: 'reported', state: 'pre', status: 'Upcoming', home: { id: home, name }, away: { id: '11', name: 'Arsenal' },
});
const fixtures: FootballMatch[] = [
  { ...fixture('live', '86', 'Real Madrid', -1), state: 'in', status: 'In progress', home: { id: '86', name: 'Real Madrid', score: '1' }, away: { id: '11', name: 'Arsenal', score: '0' } },
  fixture('seconds', '83', 'Barcelona', 572 / 3600),
  fixture('soon', '86', 'Real Madrid', 10),
  fixture('later', '83', 'Barcelona', 30),
  fixture('neutral', '10', 'Liverpool', 3, 'eng.1'),
  fixture('stale', '86', 'Real Madrid', 2, 'uefa.champions'),
  { ...fixture('won', '86', 'Real Madrid', -26), state: 'post', status: 'Full-time', home: { id: '86', name: 'Real Madrid', score: '2' }, away: { id: '11', name: 'Arsenal', score: '0' } },
];
const payload: FootballSnapshot = {
  source: 'ESPN', checkedAt: new Date(now).toISOString(), windowStart: '2026-10-04T16:00Z', windowEnd: '2026-11-11T16:00Z',
  competitions: FOOTBALL_COMPETITIONS.map(item => ({ id: item.id, fetchedAt: new Date(now).toISOString(), validation: 'passed', cached: false,
    stale: item.id === 'uefa.champions', matches: fixtures.filter(match => match.competition === item.id) })),
};
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: now });
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('lifecalc.theme', 'dark'); });
  const entries: Record<string, string | null> = {};
  await page.route('**/api/storage/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/batch')) {
      for (const [key, value] of Object.entries(route.request().postDataJSON().changes as Record<string, { value: string | null }>)) entries[key] = value.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({ json: { initialized: true, keyCount: Object.keys(entries).length, found: entries[key] != null, value: entries[key] ?? null } });
  });
  await page.route('**/api/football', route => route.fulfill({ json: payload }));
});

test('favorite accents, selective glow, live priority and compact next matches work at every width', async ({ page }, testInfo) => {
  const visibleFixtures = [...fixtures, { ...fixture('city', '11', 'Arsenal', 48, 'eng.1'), away: { id: '382', name: 'Manchester City' } }];
  await page.route(`**/api/storage/${FOOTBALL_TEAMS_KEY}`, route => route.fulfill({ json: {
    initialized: true, keyCount: 1, found: true, value: JSON.stringify([...DEFAULT_FAVORITE_TEAMS, { id: '382', name: 'Manchester City', competitions: ['eng.1'] }]),
  } }));
  await page.route('**/api/football', route => route.fulfill({ json: { ...payload, competitions: payload.competitions.map(item => ({ ...item, matches: visibleFixtures.filter(match => match.competition === item.id) })) } }));
  await page.goto('/football');
  await expect(page.locator('.football-my-team')).toHaveCount(3);
  const live = page.locator('[data-match-id="esp.1:live"]');
  const soon = page.locator('[data-match-id="esp.1:soon"]');
  await expect(page.locator('.football-today-highlights .football-match').first()).toHaveAttribute('data-match-id', 'esp.1:live');
  await expect(live).toHaveClass(/football-match-live/);
  await expect(soon).toHaveClass(/football-match-soon/);
  await expect(soon.locator('.football-team-favorite .football-team-name')).toHaveText('Real Madrid');
  expect(await soon.locator('.football-team-name').last().evaluate(element => getComputedStyle(element).fontWeight)).toBe('400');
  expect(await soon.evaluate(element => getComputedStyle(element).getPropertyValue('--football-team-accent').trim())).toBe('#d4b15a');
  await expect(page.locator('[data-match-id="esp.1:later"]')).not.toHaveClass(/football-match-soon/);
  await expect(page.locator('[data-match-id="eng.1:neutral"]')).not.toHaveClass(/football-match-favorite|football-match-soon/);
  await expect(page.locator('[data-match-id="uefa.champions:stale"]')).not.toHaveClass(/football-match-soon|football-match-live/);
  await expect(page.locator('.football-my-team .football-team-next').first()).toHaveText('Next: Today 5:00 pm');
  await page.getByRole('button', { name: 'Open Real Madrid fixtures', exact: true }).focus();
  await expect(page.locator('.football-team-next-details').first()).toBeVisible();
  await expect(page.locator('.football-team-next-details').first()).toContainText('Arsenal');
  await expect(page.locator('.football-team-next-details').first()).toContainText('Home match');
  await expect(page.locator('.football-team-next-league').first()).toHaveText('Champions League');
  await page.getByRole('button', { name: 'Open Manchester City fixtures', exact: true }).focus();
  await expect(page.locator('.football-my-team').last().getByRole('tooltip')).toContainText('Away match');
  await page.getByRole('button', { name: 'Refresh', exact: false }).first().focus();
  await page.clock.runFor(1100);
  await expect(page.locator('.football-page')).not.toHaveAttribute('data-intro');
  for (const width of [360, 390, 768, 880, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const chips = await page.locator('.football-my-team').evaluateAll(elements => elements.map(element => {
      const name = element.querySelector('.football-team-identity strong')!;
      const next = element.querySelector('.football-team-next')!;
      const label = element.querySelector('.football-team-next-label')!;
      const time = element.querySelector('.football-team-next-time')!;
      const star = element.querySelector('.football-star')!.getBoundingClientRect();
      const logo = element.querySelector('.football-logo')!.getBoundingClientRect();
      const copy = element.querySelector('.football-my-team-copy')!.getBoundingClientRect();
      const card = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return { height: card.height, width: card.width, nameSize: getComputedStyle(name).fontSize, nameWeight: getComputedStyle(name).fontWeight, labelSize: getComputedStyle(label).fontSize, labelWeight: getComputedStyle(label).fontWeight, timeSize: getComputedStyle(time).fontSize, timeWeight: getComputedStyle(time).fontWeight, indent: next.getBoundingClientRect().left - name.getBoundingClientRect().left, gap: next.getBoundingClientRect().top - name.getBoundingClientRect().bottom, starWidth: star.width, starHeight: star.height,
        starOffset: (star.top + star.bottom - card.top - card.bottom) / 2, logoOffset: (logo.top + logo.bottom - copy.top - copy.bottom) / 2,
        starGap: star.left - copy.right, textGap: star.left - Math.max(name.getBoundingClientRect().right, next.getBoundingClientRect().right),
        padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft] };
    }));
    for (const chip of chips) {
      expect(chip.width).toBeCloseTo(chips[0].width, 0); expect(chip.height).toBeCloseTo(chips[0].height, 0);
      expect(chip.nameSize).toBe('16px'); expect(chip.nameWeight).toBe('600');
      expect(chip.labelSize).toBe('13px'); expect(chip.labelWeight).toBe('400');
      expect(chip.timeSize).toBe('13px'); expect(chip.timeWeight).toBe('500');
      expect(chip.indent).toBe(0); expect(chip.gap).toBe(4);
      expect(chip.starWidth).toBe(36); expect(chip.starHeight).toBe(36);
      expect(Math.abs(chip.starOffset)).toBeLessThan(1); expect(Math.abs(chip.logoOffset)).toBeLessThan(1);
      expect(chip.starGap).toBeGreaterThanOrEqual(12); expect(chip.textGap).toBeGreaterThanOrEqual(16);
      expect(chip.padding).toEqual(['14px', '16px', '14px', '16px']);
    }
    const matchSectionTop = () => page.locator('.football-my-matches').evaluate(element => element.getBoundingClientRect().top + window.scrollY);
    const beforeTooltip = await matchSectionTop();
    await page.getByRole('button', { name: 'Open Real Madrid fixtures', exact: true }).focus();
    const tooltipBounds = await page.locator('.football-my-team').first().evaluate(element => {
      const card = element.getBoundingClientRect();
      const tooltip = element.querySelector('[role="tooltip"]')!;
      const box = tooltip.getBoundingClientRect();
      const style = getComputedStyle(tooltip);
      const opponent = tooltip.querySelector('.football-team-next-opponent')!.getBoundingClientRect();
      const league = tooltip.querySelector('.football-team-next-league')!.getBoundingClientRect();
      return { gap: box.top - card.bottom, widthDifference: box.width - card.width, leftDifference: box.left - card.left, position: style.position,
        shadow: style.boxShadow, background: style.backgroundColor, cardBackground: getComputedStyle(element).backgroundColor,
        arrow: getComputedStyle(tooltip, '::before').content, layer: Number(style.zIndex), fadeDuration: style.animationDuration,
        leagueGap: league.top - opponent.bottom, leagueHeight: league.height, leagueLineHeight: parseFloat(getComputedStyle(tooltip.querySelector('.football-team-next-league')!).lineHeight) };
    });
    expect(tooltipBounds.gap).toBeGreaterThanOrEqual(6); expect(tooltipBounds.gap).toBeLessThanOrEqual(8);
    expect(Math.abs(tooltipBounds.widthDifference)).toBeLessThan(1); expect(Math.abs(tooltipBounds.leftDifference)).toBeLessThan(1);
    expect(tooltipBounds.position).toBe('absolute'); expect(await matchSectionTop()).toBe(beforeTooltip);
    expect(tooltipBounds.shadow).toBe('rgba(0, 0, 0, 0.5) 0px 8px 24px 0px');
    expect(tooltipBounds.background).not.toBe(tooltipBounds.cardBackground); expect(tooltipBounds.arrow).toBe('""');
    expect(tooltipBounds.layer).toBeGreaterThanOrEqual(50); expect(tooltipBounds.fadeDuration).toBe('0.15s');
    expect(tooltipBounds.leagueGap).toBe(4); expect(tooltipBounds.leagueHeight).toBeCloseTo(tooltipBounds.leagueLineHeight, 0);
    await page.locator('.football-my-teams').evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    if (width === 1440 && !testInfo.project.use.isMobile) {
      await page.getByRole('button', { name: '↻ Refresh', exact: true }).focus();
      await page.getByRole('button', { name: 'Open Real Madrid fixtures', exact: true }).hover();
      await expect(page.locator('.football-team-next-details').first()).toBeVisible();
    }
    await page.screenshot({ path: testInfo.outputPath(`team-tooltip-${width}.png`), animations: 'disabled' });
    await page.mouse.move(0, 0);
    await page.getByRole('button', { name: '↻ Refresh', exact: true }).focus();
    await page.screenshot({ path: testInfo.outputPath(`football-motion-${width}.png`), fullPage: true, animations: 'disabled' });
    await page.locator('.football-my-teams').evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.locator('.football-my-teams').screenshot({ path: testInfo.outputPath(`team-chips-${width}.png`), animations: 'disabled' });
  }
  const nextFixtures = visibleFixtures.map(match => match.state === 'pre' && ['86', '83'].includes(match.home.id) ? { ...match, date: new Date(now + (match.home.id === '86' ? 10 : 30) * 3600_000).toISOString() } : match);
  await page.route('**/api/football', route => route.fulfill({ json: { ...payload, competitions: payload.competitions.map(item => ({ ...item, matches: nextFixtures.filter(match => match.competition === item.id) })) } }));
  await page.getByRole('button', { name: '↻ Refresh', exact: true }).click();
  const madrid = page.getByRole('button', { name: 'Open Real Madrid fixtures', exact: true }).locator('.football-team-next-time');
  const barcelona = page.getByRole('button', { name: 'Open FC Barcelona fixtures', exact: true }).locator('.football-team-next-time');
  await expect(madrid).toHaveText('Tomorrow 1:00 am');
  await expect(barcelona).toHaveText('Tomorrow 9:00 pm');
  await expect(madrid).toHaveAttribute('data-soon', 'true');
  await expect(barcelona).not.toHaveAttribute('data-soon');
  expect(await madrid.evaluate(element => getComputedStyle(element).color)).not.toBe(await barcelona.evaluate(element => getComputedStyle(element).color));
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const nextLineHeights = await page.locator('.football-my-team .football-team-next').evaluateAll(elements => elements.map(element => element.getBoundingClientRect().height));
    for (const height of nextLineHeights) expect(height).toBeLessThanOrEqual(20);
  }
  await page.locator('.football-my-teams').screenshot({ path: testInfo.outputPath('team-chip-urgency.png'), animations: 'disabled' });
});

test('seconds tick locally, never turn a scheduled fixture live and reduced motion disables every effect', async ({ page }) => {
  await page.goto('/football');
  const seconds = page.locator('[data-match-id="esp.1:seconds"] .football-start-label');
  await expect(seconds).toHaveText('Starts in 9 min 32 sec');
  await page.clock.runFor(1000);
  await expect(seconds).toHaveText('Starts in 9 min 31 sec');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const effects = await page.locator('.football-page *').evaluateAll(elements => elements.flatMap(element => [null, '::before', '::after'].map(pseudo => getComputedStyle(element, pseudo))).filter(style => style.animationName !== 'none' || parseFloat(style.transitionDuration) > 0).length);
  expect(effects).toBe(0);
  await page.clock.runFor(572_000);
  await expect(page.locator('[data-match-id="esp.1:seconds"] .football-start-label')).toHaveCount(0);
  await expect(page.locator('[data-match-id="esp.1:seconds"] .football-status-live')).toHaveCount(0);
});

test('a win celebrates once per visit and star toggles give feedback', async ({ page }) => {
  await page.goto('/football');
  await expect(page.locator('[data-match-id="esp.1:won"] .football-win-celebrate')).toHaveCount(1);
  await page.getByRole('button', { name: 'View all Recent results', exact: true }).click();
  await expect(page.getByRole('dialog').locator('.football-win-celebrate')).toHaveCount(0);
  await page.getByRole('dialog').press('Escape');
  await page.getByRole('button', { name: 'Edit my teams', exact: true }).click();
  const star = page.getByRole('dialog').getByRole('button', { name: 'Unfavorite Real Madrid', exact: true });
  await star.click();
  await expect(page.getByRole('dialog').locator('.football-managed-team')).toHaveCount(1);
  await page.getByRole('dialog').press('Escape');
  await page.getByText('More leagues', { exact: true }).click();
  const leagueStar = page.getByRole('button', { name: 'Favorite Serie A', exact: true });
  await leagueStar.click();
  await expect(page.getByRole('button', { name: 'Unfavorite Serie A', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Unfavorite Serie A', exact: true }).locator('span')).toHaveClass('football-star-feedback');
});
