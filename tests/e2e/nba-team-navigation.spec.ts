import {expectVerticallyCentered} from './layout-assertions';
import { expect, test } from '@playwright/test';

test('team filters retain today’s games and switch between the three views', async ({ page },info) => {
  const now = Date.now();
  const game = { id: '123', date: new Date(now).toISOString(), timeConfirmed: true, state: 'in', status: 'Live', statusCode: 'STATUS_IN_PROGRESS', seasonType: 'regular', home: { id: '13', name: 'Los Angeles Lakers', abbreviation: 'LAL', score: 80 }, away: { id: '9', name: 'Golden State Warriors', abbreviation: 'GSW', score: 79 } };
  await page.route('**/api/nba', route => route.fulfill({ json: { version: 1, source: 'ESPN', fetchedAt: new Date(now).toISOString(), refreshAt: new Date(now + 300_000).toISOString(), windowStart: new Date(now - 86400_000).toISOString(), windowEnd: new Date(now + 86400_000).toISOString(), games: [game], cached: false, coverage: '30', currentPhase: 'regular' } }));
  await page.goto('/nba');
  const team = page.getByRole('button', { name: 'Filter Los Angeles Lakers' });
  const players = page.getByRole('tab', { name: 'My Players' });
  const schedule = page.getByRole('tab', { name: 'Team schedules' });
  const standings = page.getByRole('tab', { name: 'NBA standings' });
  await players.click();
  await expect(page.getByRole('heading', { name: 'My Players' })).toBeVisible();
  await team.click();
  await expect(team).toBeFocused();
  await expect(team).toHaveAttribute('aria-pressed', 'true');
  await expect(schedule).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Today in Malaysia · Lakers' })).toBeVisible();
  await expect(page.locator('.nba-today')).toContainText('Warriors');
  await expect(page.getByRole('heading', { name: /Los Angeles Lakers schedule/ })).toBeVisible();
  await team.click();
  await expect(team).toHaveAttribute('aria-pressed', 'false');
  await expect(team).toBeFocused();
  await schedule.focus();
  await schedule.press('End');
  await expect(players).toBeFocused();
  await expect(players).toHaveAttribute('aria-selected', 'true');
  await players.press('ArrowLeft');
  await expect(standings).toBeFocused();
  await expect(standings).toHaveAttribute('aria-selected', 'true');
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expect(schedule).toBeVisible();
    await expect(standings).toBeVisible();
    const header=page.locator('section[aria-labelledby="nba-teams-title"] > .football-section-heading'),actions=header.getByRole('group',{name:'Team actions'});
    await expect(actions.getByRole('button')).toHaveCount(2);await expectVerticallyCentered(actions,actions.getByRole('button'),'NBA team actions',0.5);
    const spacing=await actions.evaluate(e=>{const buttons=e.querySelectorAll('button'),a=buttons[0].getBoundingClientRect(),b=buttons[1].getBoundingClientRect(),parent=e.parentElement!.getBoundingClientRect();return {gap:b.left-a.right,right:parent.right-b.right};});expect(spacing.gap).toBe(8);expect(Math.abs(spacing.right)).toBeLessThanOrEqual(1);
    if(width>=768)await expectVerticallyCentered(header,header.locator(':scope > .nba-teams-heading, :scope > .nba-teams-actions'),'NBA teams header',1);
    await header.screenshot({path:info.outputPath('nba-team-actions-'+width+'.png')});
    await expect(players).toBeVisible();
  }
});
