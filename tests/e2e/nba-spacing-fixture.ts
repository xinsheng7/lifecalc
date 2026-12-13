import type { Page } from '@playwright/test';
import { NBA_TEAM_DIRECTORY } from '../../src/data/nbaTeamDirectory.ts';

export async function installNbaSpacingFixture(page: Page) {
  const now = Date.parse('2026-11-15T02:00:00Z');
  const favorites = [
    { id: '1966', name: 'LeBron James' }, { id: '4431678', name: 'Tyrese Maxey' },
    { id: '3917376', name: 'Jaylen Brown' }, { id: '4251', name: 'Paul George' },
    { id: '3975', name: 'Stephen Curry' }, { id: '3945274', name: 'Luka Dončić' },
    { id: '4066421', name: 'Austin Reaves' }, { id: '4278073', name: 'Shai Gilgeous-Alexander' },
    { id: '5104157', name: 'Victor Wembanyama' }, { id: '3202', name: 'Kevin Durant' },
  ];
  const teamIds = ['20', '13', '25', '24', '9', '10'];
  await page.clock.setFixedTime(now);
  await page.addInitScript(({ favorites, teamIds }) => {
    localStorage.setItem('lifecalc.theme', 'dark');
    localStorage.setItem('lifecalc.nba.favoritePlayers.v2', JSON.stringify(favorites));
    localStorage.setItem('lifecalc.nba.favoriteTeams.v1', JSON.stringify(teamIds));
  }, { favorites, teamIds });
  const entries: Record<string, string | null> = {};
  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 2 } });
    if (path.endsWith('/batch')) {
      for (const [key, change] of Object.entries(route.request().postDataJSON().changes as Record<string, { value: string | null }>)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    if (!(key in entries)) entries[key] = await page.evaluate(key => localStorage.getItem(key), key);
    return route.fulfill({ json: { found: entries[key] !== null, value: entries[key] } });
  });
  await page.route('**/api/nba', route => route.fulfill({ json: {
    version: 1, source: 'ESPN', fetchedAt: new Date(now).toISOString(), refreshAt: new Date(now + 300_000).toISOString(), windowStart: '2026-11-01T00:00:00Z', windowEnd: '2026-12-01T00:00:00Z', cached: false, coverage: '30', teamCoverage: 'league', currentPhase: 'regular',
    games: teamIds.map((id, index) => ({ id: `spacing-${id}`, date: new Date(now + 36 * 3_600_000 + index * 3_600_000).toISOString(), timeConfirmed: true, state: 'pre', status: 'Scheduled', statusCode: 'STATUS_SCHEDULED', seasonType: 'regular', home: { ...NBA_TEAM_DIRECTORY.find(team => team.id === id) }, away: { id: '11', name: 'Indiana Pacers', abbreviation: 'IND' } })),
  } }));
  await page.route('**/api/nba/players?*', route => {
    const url = new URL(route.request().url()), id = url.searchParams.get('id') ?? '';
    if (url.searchParams.has('recent')) return route.fulfill({ json: { recent: { fetchedAt: new Date(now).toISOString(), games: [] } } });
    const player = favorites.find(player => player.id === id), index = favorites.findIndex(player => player.id === id);
    if (index === favorites.length - 1) return route.fulfill({ status: 502, json: { error: 'Unavailable spacing fixture' } });
    return route.fulfill({ json: { player: { ...player, team: 'Philadelphia 76ers', teamAbbreviation: 'PHI', teamLogo: 'https://a.espncdn.com/i/teamlogos/nba/500/phi.png', photo: `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`, position: 'G', jersey: '23', season: '2026–27', games: index === 1 ? '82' : '10', teamGames: index === 1 ? 82 : 13, points: index === 1 ? '126.7' : '15.1', rebounds: '7.2', assists: '6.5', fieldGoalPct: '43.2', threePointPct: '36.5', fetchedAt: new Date(now).toISOString() } } });
  });
}
