import { expect, test } from '@playwright/test';
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('lifecalc.theme', 'dark'));
  // Keep live schedule updates from moving the table during player interactions.
  const now = Date.now();
  await page.route('**/api/nba', route => route.fulfill({ json: { version: 1, source: 'ESPN', fetchedAt: new Date(now).toISOString(), refreshAt: new Date(now + 300_000).toISOString(), windowStart: new Date(now - 30 * 86400_000).toISOString(), windowEnd: new Date(now + 30 * 86400_000).toISOString(), games: [], cached: false, coverage: '30', currentPhase: 'regular' } }));
  const entries: Record<string, string | null> = {};
  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: Object.keys(entries).length } });
    if (path.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, change] of Object.entries(changes)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    if (!(key in entries)) entries[key] = await page.evaluate(key => localStorage.getItem(key), key);
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
});

test('player list keeps saved order, sorts numeric stats and survives dashboard tab changes', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify([{ id: '1', name: 'Zoe Long Player Name' }, { id: '2', name: 'Amy Player' }, { id: '3', name: 'Bo Player' }])));
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url()), id = url.searchParams.get('id');
    if (url.searchParams.has('recent')) return route.fulfill({ json: { recent: { games: [], fetchedAt: '2026-10-31T12:00:00Z' } } });
    if (id === '3') return route.fulfill({ status: 502, json: { error: 'Unavailable' } });
    return route.fulfill({ json: { player: { id, name: id === '1' ? 'Zoe Long Player Name' : 'Amy Player', team: 'Los Angeles Lakers', position: 'F', season: '2026–27', games: id === '1' ? '6' : '5', ...(id === '1' ? { teamGames: 7, teamShortName: 'Lakers', teamAbbreviation: 'LAL', jersey: '0' } : {}), minutes: id === '1' ? '35.2' : '34.2', points: id === '1' ? '9.8' : '12.2', rebounds: '7.2', assists: '6.1', fieldGoalPct: id === '1' ? '51.5' : '45.0', threePointPct: '31.7', steals: '1.2', blocks: '0.6', fetchedAt: '2026-10-31T12:00:00Z' } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  const section = page.locator('.nba-players');
  await expect(section.locator('.nba-player-card')).toHaveCount(3);
  await expect(section.locator('.nba-player-card').first().locator('.nba-player-identity')).toContainText('#0 · Lakers · F');
  await expect(section.locator('.nba-player-card').first().locator('.nba-player-identity > div > span')).toHaveAttribute('title', '#0 · Los Angeles Lakers · F');
  await expect(section.locator('.nba-player-card').first().locator('.nba-player-season')).toContainText('6 / 7 GP');
  await section.getByRole('button', { name: 'List', exact: true }).click();
  const table = page.getByRole('table', { name: 'NBA player regular season statistics' });
  await expect(table).toBeVisible();
  await expect(table.locator('tbody tr')).toHaveCount(3);
  await expect(table.locator('tbody tr').first().locator('.nba-player-list-details')).toHaveText('LAL · #0 · F');
  await expect(table.locator('tbody tr').nth(1).locator('.nba-player-list-details')).toHaveText('Los Angeles Lakers · F');
  await expect(table.locator('tbody tr').first().locator('td').first()).toHaveText('6 / 7');
  await expect(table.locator('tbody tr').first().locator('td').first()).toHaveAttribute('aria-label', '6 games played out of 7 completed team games');
  await expect(table.locator('tbody tr').nth(1).locator('td').first()).toHaveText('5');
  await table.getByRole('button', { name: 'Sort by Games played' }).click();
  await expect(table.locator('tbody tr').first()).toContainText('Zoe Long Player Name');
  await section.getByRole('button', { name: 'Restore saved order' }).click();
  const pointsHeader = table.getByRole('button', { name: 'Sort by Points per game' });
  const pointsArrow = pointsHeader.locator('.nba-player-sort-arrow');
  await page.mouse.move(0, 0);
  await expect(pointsArrow).toHaveCSS('opacity', '0');
  await pointsHeader.hover();
  await expect(pointsArrow).toHaveCSS('opacity', '1');
  await page.mouse.move(0, 0);
  await pointsHeader.focus();
  await expect(pointsArrow).toHaveCSS('opacity', '1');
  await expect(table.locator('tbody tr').first()).toContainText('Zoe Long Player Name');
  await expect(table.locator('tbody tr').last()).toContainText('Stats unavailable');
  await expect(table.getByRole('link', { name: 'Amy Player stats on ESPN (opens in a new tab)' })).toHaveAttribute('href', /\/id\/2$/);
  await expect(table.getByRole('link', { name: 'Amy Player stats on ESPN (opens in a new tab)' })).toHaveAttribute('title', /View on ESPN/);
  await expect(table.locator('tbody tr').first().locator('td').nth(4)).toHaveAttribute('data-leader', 'true');
  await expect(table.locator('tbody tr').first().locator('td').nth(0)).not.toHaveAttribute('data-leader');
  await section.getByRole('button', { name: 'About player statistics and ordering' }).focus();
  await expect(page.getByRole('tooltip')).toContainText('Drag the handle in Custom Order');
  await expect(table.getByRole('button', { name: 'Sort by Field goal percentage' })).toHaveAttribute('title', /descending/);
  await table.getByRole('button', { name: 'Sort by Field goal percentage' }).click();
  await expect(table.getByRole('button', { name: 'Sort by Field goal percentage' })).toHaveAttribute('title', /ascending/);
  await expect(table.getByRole('button', { name: 'Reorder Amy Player' })).toBeDisabled();
  await table.getByRole('button', { name: 'Sort by Points per game' }).click();
  await expect(table.locator('tbody tr').first()).toContainText('Amy Player');
  await expect(table.getByRole('columnheader', { name: 'Sort by Points per game' })).toHaveAttribute('aria-sort', 'descending');
  await page.mouse.move(0, 0);
  await table.locator('tbody').click();
  await expect(pointsArrow).toHaveText('↓');
  await expect(pointsArrow).toHaveCSS('opacity', '1');
  await table.getByRole('button', { name: 'Sort by Points per game' }).click();
  await expect(table.locator('tbody tr').first()).toContainText('Zoe Long Player Name');
  await expect(table.locator('tbody tr').last()).toContainText('Bo Player');
  await page.getByRole('tab', { name: 'Team schedules' }).click();
  await page.getByRole('tab', { name: 'My Players' }).click();
  await expect(table).toBeVisible();
  await section.getByRole('button', { name: 'Restore saved order' }).click();
  await expect(table.locator('tbody tr').first()).toContainText('Zoe Long Player Name');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    const scroll = page.getByRole('region', { name: 'Player statistics table' });
    await expect(scroll).toBeVisible();
    if (width === 360) {
      expect(await scroll.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBeTruthy();
      await expect(page.getByRole('button', { name: 'Player statistics table: scroll right' })).not.toBeVisible();
    }
  }
  await section.getByRole('button', { name: 'Grid', exact: true }).click();
  await expect(section.locator('.nba-player-card')).toHaveCount(3);
});

test('marks individual small samples when they are not the majority', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify([{ id: '1', name: 'Player One' }, { id: '2', name: 'Player Two' }, { id: '3', name: 'Player Three' }])));
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url()), id = url.searchParams.get('id');
    if (url.searchParams.has('recent')) return route.fulfill({ json: { recent: { games: [], fetchedAt: '2026-10-31T12:00:00Z' } } });
    return route.fulfill({ json: { player: { id, name: `Player ${id}`, season: '2026–27', games: id === '1' ? '5' : '12', points: '20', fetchedAt: '2026-10-31T12:00:00Z' } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  const section = page.locator('.nba-players');
  await section.getByRole('button', { name: 'List', exact: true }).click();
  await expect(section.locator('.nba-player-sample-notice')).toContainText('* Fewer than 10 GP');
  await expect(section.locator('tbody tr').first().locator('.nba-player-sample-mark')).toHaveCount(1);
  await expect(section.locator('tbody tr').nth(1).locator('.nba-player-sample-mark')).toHaveCount(0);
});

test('highlights every tied leader and restores drag handles after sorting', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify([{ id: '1', name: 'Player One' }, { id: '2', name: 'Player Two' }, { id: '3', name: 'Player Three' }])));
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url()), id = url.searchParams.get('id');
    if (url.searchParams.has('recent')) return route.fulfill({ json: { recent: { games: [], fetchedAt: '2026-10-31T12:00:00Z' } } });
    return route.fulfill({ json: { player: { id, name: `Player ${id}`, season: '2026–27', games: '12', assists: id === '3' ? '5.0' : '8.0', fetchedAt: '2026-10-31T12:00:00Z' } } });
  });
  await page.goto('/nba');
  await page.getByRole('tab', { name: 'My Players' }).click();
  const section = page.locator('.nba-players');
  await section.getByRole('button', { name: 'List', exact: true }).click();
  const table = section.locator('table');
  await expect(table.locator('tbody tr').nth(0).locator('td').nth(3)).toHaveAttribute('data-leader', 'true');
  await expect(table.locator('tbody tr').nth(1).locator('td').nth(3)).toHaveAttribute('data-leader', 'true');
  await expect(table.locator('tbody tr').nth(2).locator('td').nth(3)).not.toHaveAttribute('data-leader');
  await expect(section.locator('.nba-player-list-legend')).toContainText('Highest among shown players');
  await table.getByRole('button', { name: 'Sort by Assists per game' }).click();
  await expect(table.getByRole('button', { name: 'Reorder Player One' })).toBeDisabled();
  await section.getByRole('button', { name: 'Restore saved order' }).click();
  await expect(table.getByRole('button', { name: 'Reorder Player One' })).toBeEnabled();
});

test('NBA player priorities collapse without horizontal scrolling and preserve all numeric values',async({page},info)=>{
 await page.addInitScript(()=>{localStorage.clear();localStorage.setItem('lifecalc.theme','dark');localStorage.setItem('lifecalc.nba.favoritePlayers.v2',JSON.stringify([{id:'1',name:'Priority Player'}]));});
 await page.route('**/api/nba/players?*',route=>{const url=new URL(route.request().url());return route.fulfill({json:url.searchParams.has('recent')?{recent:{games:[],fetchedAt:'2026-11-05T00:00Z'}}:{player:{id:'1',name:'Priority Player',team:'Philadelphia 76ers',teamAbbreviation:'PHI',position:'C',season:'2026–27',games:'12',points:'25.1',rebounds:'8.2',assists:'5.3',fieldGoalPct:'52.4',threePointPct:'38.5',fetchedAt:'2026-11-05T00:00Z'}}});});
 await page.goto('/nba');await page.getByRole('tab',{name:'My Players',exact:true}).click();const section=page.locator('.nba-players');await section.getByRole('button',{name:'List',exact:true}).click();const table=section.locator('.nba-player-list-table');let previous={width:Infinity,count:10};
 for(const width of [1600,1440,1280,1100,960,800,650,480,390,360]){await page.setViewportSize({width,height:900});const count=await table.locator('thead th[data-stat]:visible').count();const available=await section.evaluate(element=>element.getBoundingClientRect().width);if(available<=previous.width)expect(count).toBeLessThanOrEqual(previous.count);else expect(count).toBeGreaterThanOrEqual(previous.count);previous={width:available,count};await expect(table.getByRole('button',{name:'Sort by Points per game',exact:true})).toBeVisible();expect(await section.locator('.nba-player-list-scroll').evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);if([1440,960,390].includes(width))await section.screenshot({path:info.outputPath('nba-priority-'+width+'.png')});}
 const details=table.getByRole('button',{name:'Priority Player full statistics',exact:true});await details.click();const popup=page.getByRole('tooltip');await expect(popup).toContainText('Field goal percentage: 52.4');await expect(popup).toContainText('Assists per game: 5.3');await expect(popup).toContainText('Three-point percentage: 38.5');await details.press('Escape');
});
