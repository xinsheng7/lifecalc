import { expect, test } from '@playwright/test';
import { DEFAULT_FINANCE_STATE } from '../../src/state/defaults';
import { mkdir, writeFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-10T15:30:00Z'));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('scrolling-test-initialized')) {
      localStorage.clear(); localStorage.setItem('lifecalc.theme', 'light');
      sessionStorage.setItem('scrolling-test-initialized', 'true');
    }
  });
  const finance = { ...DEFAULT_FINANCE_STATE,
    purchase: { ...DEFAULT_FINANCE_STATE.purchase, paymentMode: 'installment', installmentMonths: 36, monthlyPayment: 100, price: 3600 },
    snapshots: [{ month: '2026-09', capturedAt: '2026-09-30T12:00:00Z', cash: 45000, fixedDeposits: 20000,
      stocks: 0, epf: 0, liabilities: 1000, netContributions: null, contributionStartMonth: null, notes: 'Baseline' }],
  };
  await page.route('**/api/storage/**', route => {
    const url = new URL(route.request().url());
    return route.fulfill({ json: url.pathname.endsWith('/status') ? { initialized: true, keyCount: 1 }
      : { found: url.pathname.endsWith('lifecalc.finance'), value: url.pathname.endsWith('lifecalc.finance') ? JSON.stringify(finance) : null, saved: true } });
  });
  await page.route('**/api/f1/**', route => {
    const tab = new URL(route.request().url()).pathname.split('/').at(-1);
    const rows = [['norris', 'Lando', 'Norris', 100], ['russell', 'George', 'Russell', 90]];
    return route.fulfill({ json: tab === 'calendar' ? { MRData: { RaceTable: { season: '2026', Races: Array.from({ length: 24 }, (_, i) => ({
      round: String(i + 1), raceName: `Race ${i + 1}`, date: i < 16 ? '2026-09-01' : '2026-12-01',
      Circuit: { circuitId: 'marina_bay', circuitName: 'Singapore Circuit', Location: { country: 'Singapore' } },
    })) } } } : { MRData: { StandingsTable: { season: '2026', StandingsLists: [{ season: '2026', round: '16',
      DriverStandings: rows.map(([id, first, last, points], i) => ({ position: String(i + 1), points: String(points), wins: '1',
        Driver: { driverId: id, givenName: first, familyName: last, nationality: 'British' }, Constructors: [{ name: 'McLaren' }] })),
    }] } } }, headers: { 'X-F1-Fetched-At': '2026-10-10T15:30:00Z' } });
  });
});

test('short sidebar navigation shows directional cues and keeps brand and theme reachable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 420 });
    await page.goto('/finance/cash');
    const nav = page.getByRole('navigation', { name: 'Main navigation', exact: true });
    const down = page.getByRole('button', { name: 'Main navigation: scroll down' });
    await expect(down).toBeVisible();
    await expect(page.getByRole('button', { name: 'Main navigation: scroll up' })).not.toBeVisible();
    const theme = page.locator('.sidebar-footer').getByRole('button', { name: /Switch to .* mode/ });
    const initial = await theme.boundingBox();
    await nav.focus();
    await nav.press('End');
    await expect(down).not.toBeVisible();
    await expect(page.getByRole('button', { name: 'Main navigation: scroll up' })).toBeVisible();
    expect(await theme.boundingBox()).toEqual(initial);
    if (width === 1440) await page.screenshot({ path: 'outputs/scrolling/sidebar-short.png' });
    expect(initial!.y + initial!.height).toBeLessThanOrEqual(420);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await nav.press('Home');
    await expect(down).toBeVisible();
    await page.setViewportSize({ width, height: 1100 });
    await expect(down).toHaveCount(0);
    expect(await nav.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  }
});

test('wide history cues follow native keyboard scrolling and viewport changes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/finance/snapshots');
  const history = page.getByRole('region', { name: 'Monthly snapshot history table', exact: true });
  const right = page.getByRole('button', { name: 'Monthly snapshot history table: scroll right' });
  const left = page.getByRole('button', { name: 'Monthly snapshot history table: scroll left' });
  await expect(right).toBeVisible();
  await expect(left).not.toBeVisible();
  await history.focus();
  await history.press('ArrowRight');
  await expect.poll(() => history.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
  await expect(left).toBeVisible();
  const previous = await history.evaluate(el => el.scrollLeft);
  await right.click();
  await expect.poll(() => history.evaluate(el => el.scrollLeft)).toBeGreaterThan(previous);
  await history.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  await expect(right).not.toBeVisible();
  await expect(history).toBeFocused();
  await expect(left).toBeVisible();
  await left.click();
  await expect(right).toBeVisible();
  await page.screenshot({ path: 'outputs/scrolling/snapshot-mobile.png' });
  await page.setViewportSize({ width: 2560, height: 1200 });
  await history.evaluate(el => { el.scrollLeft = 0; });
  await expect(left).not.toBeVisible();
  const overflows = await history.evaluate(el => el.scrollWidth - el.clientWidth > 1);
  await expect.poll(() => right.isVisible()).toBe(overflows);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('expanded payoff schedules use the page rather than an internal vertical scroller', async ({ page }) => {
  await page.goto('/finance/cash');
  await page.getByRole('button', { name: /View schedule/ }).click();
  const schedule = page.getByRole('region', { name: 'Payoff schedule table', exact: true });
  await expect(schedule.locator('tbody tr')).toHaveCount(36);
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await schedule.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  }
  await schedule.locator('tbody tr').last().scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
});

test('mobile menu keeps its close button visible, contains scrolling and restores page position', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 320 });
  await page.goto('/');
  await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
  const before = await page.evaluate(() => ({ y: scrollY, width: document.querySelector('.app-content')!.getBoundingClientRect().width }));
  const trigger = page.getByRole('button', { name: 'More', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'More workspaces' });
  const body = dialog.getByRole('region', { name: 'Additional workspaces' });
  const close = dialog.getByRole('button', { name: 'Close more menu' });
  const initialClose = await close.boundingBox();
  await body.focus();
  await body.press('End');
  await expect.poll(() => body.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect(await close.boundingBox()).toEqual(initialClose);
  await page.screenshot({ path: 'outputs/scrolling/mobile-menu-short.png' });
  await body.hover();
  await page.mouse.wheel(0, 1000);
  expect(await page.evaluate(() => scrollY)).toBe(before.y);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => ({ y: scrollY, width: document.querySelector('.app-content')!.getBoundingClientRect().width }))).toEqual(before);
});

test('WDC keeps intentional desktop panes and one mobile scroll region without page movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/f1/dashboard');
    await expect(page.getByTestId('title-races')).toHaveText('8');
    const trigger = page.getByRole('button', { name: 'Lando Norris WDC scenarios', exact: true });
    await trigger.scrollIntoViewIfNeeded();
    await expect(page.locator('.f1-panel-pinned')).toBeVisible();
    await trigger.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => ({ y: scrollY, left: document.querySelector('.app-content')!.getBoundingClientRect().left,
      width: document.querySelector('.app-content')!.getBoundingClientRect().width }));
    await trigger.click();
    const lockedPosition = await page.evaluate(() => scrollY);
    const dialog = page.getByRole('dialog');
    const scroller = dialog.locator(width >= 1000 ? '.f1-wdc-config' : '.f1-wdc-workspace');
    await scroller.focus();
    await scroller.press('h');
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/\/f1\/dashboard$/);
    await scroller.press('End');
    await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    expect(await dialog.locator('.f1-wdc-config').evaluate(el => getComputedStyle(el).overflowY)).toBe(width >= 1000 ? 'auto' : 'visible');
    await expect(dialog.getByRole('button', { name: 'Close WDC scenarios' })).toBeInViewport();
    await scroller.hover();
    await page.mouse.wheel(0, 1000);
    expect(await page.evaluate(() => scrollY)).toBe(lockedPosition);
    if (width === 390 || width === 1440) await page.screenshot({ path: `outputs/scrolling/wdc-${width}.png` });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    const after = await page.evaluate(() => ({ y: scrollY, left: document.querySelector('.app-content')!.getBoundingClientRect().left,
      width: document.querySelector('.app-content')!.getBoundingClientRect().width }));
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
    expect(after.left).toBe(before.left);
    expect(after.width).toBe(before.width);
  }
});

test('system contrast preferences restore native scrollbars while focus and native controls remain usable', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: 1440, height: 420 });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await page.goto('/finance/cash');
  const nav = page.getByRole('navigation', { name: 'Main navigation', exact: true });
  expect(await nav.evaluate(el => ({ width: getComputedStyle(el).scrollbarWidth, color: getComputedStyle(el).scrollbarColor }))).toEqual({ width: 'auto', color: 'auto' });
  await nav.focus();
  expect(await nav.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
  const select = page.locator('select').first();
  expect(await select.evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('auto');
  await mkdir('outputs/scrollbar-audit/accessibility', { recursive: true });
  await page.screenshot({ path: `outputs/scrollbar-audit/accessibility/forced-colors-${isMobile ? 'mobile' : 'desktop'}.png` });
  await page.emulateMedia({ forcedColors: 'none', contrast: 'more' });
  expect(await nav.evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('auto');
  await page.screenshot({ path: `outputs/scrollbar-audit/accessibility/increased-contrast-${isMobile ? 'mobile' : 'desktop'}.png` });
});

test('menus remain inside short viewports and keyboard focus reveals their last action', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 320 });
  await page.goto('/finance/cash');
  await page.getByRole('button', { name: 'Quick actions', exact: true }).click();
  const quick = page.getByRole('menu', { name: 'Quick actions' });
  await page.keyboard.press('End');
  await expect(quick.getByRole('menuitem', { name: 'Open trip budget' })).toBeFocused();
  let box = await quick.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await page.locator('.compact-actions-trigger').first().click();
  const holding = page.getByRole('menu', { name: /^Actions for/ });
  await page.keyboard.press('End');
  await expect(holding.getByRole('menuitem', { name: /^Remove/ })).toBeFocused();
  box = await holding.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(320);
});

test('touch swipes scroll the mobile WDC workspace without moving its header or the page', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Real touch events require the mobile browser context.');
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/f1/dashboard');
  await page.getByRole('button', { name: 'Lando Norris WDC scenarios', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const region = dialog.getByRole('region', { name: 'WDC workspace', exact: true });
  const close = dialog.getByRole('button', { name: 'Close WDC scenarios' });
  const before = await close.boundingBox(), position = await page.evaluate(() => scrollY);
  const bounds = (await region.boundingBox())!;
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height - 30;
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 8; step++) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - step * 25 }] });
    await page.waitForTimeout(20);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => region.evaluate(el => el.scrollTop)).toBeGreaterThan(50);
  expect(await close.boundingBox()).toEqual(before);
  expect(await page.evaluate(() => scrollY)).toBe(position);
  const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(viewport).not.toMatch(/user-scalable\s*=\s*no|maximum-scale\s*=\s*1/);
  await session.detach();
});

test('rendered scrollbar audit captures actual containers and viewport chrome', async ({ page, browser, isMobile }) => {
  test.setTimeout(90_000);
  const phase = process.env.SCROLL_AUDIT_PHASE || 'after';
  const directory = `outputs/scrollbar-audit/${phase}/${isMobile ? 'mobile' : 'desktop'}`;
  await mkdir(directory, { recursive: true });
  await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const evidence: unknown[] = [{ browser: browser.version(), isMobile }];
  const capture = async (name: string) => {
    evidence.push({ name, ...await page.evaluate(() => {
      const inspect = (el: Element) => {
        const style = getComputedStyle(el), box = el.getBoundingClientRect();
        const bar = getComputedStyle(el, '::-webkit-scrollbar');
        return { element: el.tagName.toLowerCase(), id: el.id, classes: el.className,
          overflowX: style.overflowX, overflowY: style.overflowY, scrollbarWidth: style.scrollbarWidth,
          scrollbarColor: style.scrollbarColor, gutter: style.scrollbarGutter,
          webkitWidth: bar.width, webkitDisplay: bar.display,
          clientWidth: el.clientWidth, clientHeight: el.clientHeight, scrollWidth: el.scrollWidth, scrollHeight: el.scrollHeight,
          width: box.width, height: box.height,
          vertical: /auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1,
          horizontal: /auto|scroll/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1 };
      };
      return { url: location.href, scrollingElement: document.scrollingElement?.tagName,
        viewportGap: innerWidth - document.documentElement.clientWidth,
        roots: [document.documentElement, document.body, document.querySelector('#root')!, document.querySelector('main')!, document.querySelector('.app-content')!].map(inspect),
        containers: [...document.querySelectorAll('body *')].filter(el => {
          const style = getComputedStyle(el);
          return el.getBoundingClientRect().height > 0 && /auto|scroll/.test(style.overflowX + style.overflowY);
        }).map(inspect) };
    }) });
    // Viewport screenshots preserve scrollbar chrome; full-page captures can omit it.
    await page.screenshot({ path: `${directory}/${name}.png` });
  };
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('lifecalc.theme', theme), theme);
    for (const route of ['/finance/cash', '/finance/snapshots', '/goals', '/travel/budget', '/parking-saman', '/f1/dashboard']) {
      await page.goto(route);
      await expect(page.locator('.page-shell, .f1-page').first()).toBeVisible();
      await capture(`${theme}-${route.slice(1).replaceAll('/', '-')}`);
      if (phase !== 'before') {
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
        expect(await page.locator('html').evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('none');
        expect(await page.evaluate(() => innerWidth - document.documentElement.clientWidth)).toBe(0);
        const duplicateScrollers = await page.locator('.app-content *').evaluateAll(elements => elements.filter(el => {
          const css = getComputedStyle(el);
          return el.getBoundingClientRect().height > 0 && /auto|scroll/.test(css.overflowY)
            && el.scrollHeight > el.clientHeight + 1 && !el.matches('textarea,select');
        }).map(el => el.className));
        expect(duplicateScrollers).toEqual([]);
      }
    }
    await page.getByRole('button', { name: 'Lando Norris WDC scenarios', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await capture(`${theme}-wdc`);
    if (phase !== 'before') {
      const panel = page.locator(isMobile ? '.f1-wdc-workspace' : '.f1-wdc-config');
      expect(await panel.evaluate(el => getComputedStyle(el, '::-webkit-scrollbar').display)).toBe('none');
      expect(await panel.evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('none');
      expect(await page.locator('html').evaluate(el => getComputedStyle(el).overflowY)).toBe('hidden');
      expect(await page.getByRole('dialog').evaluate(el => getComputedStyle(el).overflowY)).toBe('hidden');
    }
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize({ width: 390, height: 320 });
  await page.goto('/finance/snapshots');
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await capture('short-mobile-menu');
  if (phase !== 'before') {
    expect(await page.locator('.mobile-more-sheet').evaluate(el => getComputedStyle(el).overflowY)).toBe('hidden');
    expect(await page.locator('.mobile-more-grid').evaluate(el => getComputedStyle(el, '::-webkit-scrollbar').width)).toBe('6px');
  }
  await page.keyboard.press('Escape');
  const history = page.getByRole('region', { name: 'Monthly snapshot history table', exact: true });
  await history.scrollIntoViewIfNeeded();
  await capture('wide-history');
  await writeFile(`${directory}/computed-styles.json`, JSON.stringify(evidence, null, 2));
});

test('visible scrollbar preference persists and retains modal geometry with native chrome', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 700 });
  await page.goto('/f1/dashboard');
  if (isMobile) await page.getByRole('button', { name: 'More', exact: true }).click();
  const preference = page.getByRole('button', { name: 'Always show scrollbars', exact: true }).filter({ visible: true });
  await preference.click();
  await expect(preference).toHaveAttribute('aria-pressed', 'true');
  if (isMobile) await page.keyboard.press('Escape');
  expect(await page.locator('html').evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('auto');
  await page.reload();
  expect(await page.locator('html').getAttribute('data-scrollbars')).toBe('visible');
  const trigger = page.getByRole('button', { name: 'Lando Norris WDC scenarios', exact: true });
  await trigger.scrollIntoViewIfNeeded();
  await expect(page.locator('.f1-panel-pinned')).toBeVisible();
  await trigger.scrollIntoViewIfNeeded();
  const before = await page.locator('.app-content').boundingBox();
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const panel = dialog.locator(isMobile ? '.f1-wdc-workspace' : '.f1-wdc-config');
  expect(await panel.evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('auto');
  expect(await panel.evaluate(el => getComputedStyle(el, '::-webkit-scrollbar').width)).toBe('auto');
  const directory = 'outputs/scrollbar-audit/accessibility';
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/native-${isMobile ? 'mobile' : 'desktop'}.png` });
  await page.keyboard.press('Escape');
  const after = await page.locator('.app-content').boundingBox();
  expect(after!.width).toBe(before!.width);
  expect(after!.x).toBe(before!.x);
});

test('hidden document chrome preserves wheel and keyboard scrolling to the last content', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/finance/cash');
  await page.locator('.app-content').hover({ position: { x: 20, y: 200 } });
  await page.mouse.wheel(0, 500);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await page.locator('body').click({ position: { x: 270, y: 100 } });
  await page.keyboard.press('Control+End');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => innerWidth - document.documentElement.clientWidth)).toBe(0);
});
