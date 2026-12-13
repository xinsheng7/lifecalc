import { fetchFootballProvider } from './footballProvider.ts';
import { handleNbaRecentGames } from './nbaRecentGames.ts';
import { handleNbaStandingsRequest } from './nbaStandings.ts';
import type { NbaStandingsSnapshot } from '../types/nbaStandings.ts';

type Profile = { athlete?: { id?: string; displayName?: string; jersey?: string; headshot?: { href?: string }; team?: { id?: string; displayName?: string; shortDisplayName?: string; abbreviation?: string; logos?: { href?: string; rel?: string[] }[] }; position?: { abbreviation?: string } }; season?: { year?: number; displayName?: string; abbreviation?: string }; league?: { slug?: string } };
type StatsCategory = { name?: string; labels?: string[]; names?: string[]; totals?: string[]; statistics?: { season?: { year?: number }; teamId?: string; stats?: string[] }[] };
type Stats = { filters?: { name?: string; value?: string }[]; categories?: StatsCategory[]; statCategories?: StatsCategory[] };
const nbaPlayerCache = new Map<string, { time: number; player: object }>();
const nbaPlayerJson = async <T>(url: string): Promise<T> => (await fetchFootballProvider(url, 'interactive')).json() as Promise<T>;
export function nbaPlayerTeamGames(profile: Profile, stats: Stats, standings: NbaStandingsSnapshot, games?: string, now = Date.now()): number | undefined {
  const teamId = profile.athlete?.team?.id, year = profile.season?.year;
  const category = (stats.categories ?? stats.statCategories ?? []).find(c => c.name?.toLowerCase() === 'averages');
  const rows = category?.statistics?.filter(row => row.season?.year === year) ?? [];
  const age = now - Date.parse(standings.fetchedAt);
  if (!teamId || !year || rows.length !== 1 || rows[0].teamId !== teamId || !/^\d+$/.test(games ?? '') || standings.seasonYear !== year || standings.warning || !Number.isFinite(age) || age < -60_000 || age > 900_000) return;
  const row = standings.groups.flatMap(group => group.rows).find(item => item.team.id === teamId);
  const wins = row?.stats.wins, losses = row?.stats.losses;
  if (!/^\d+$/.test(wins ?? '') || !/^\d+$/.test(losses ?? '')) return;
  const total = Number(wins) + Number(losses);
  if (!Number.isSafeInteger(total) || total < Number(games) || total > 82) return;
  return total;
}
export function normalizeNbaPlayer(profile: Profile, stats: Stats, now = Date.now()) {
  const a = profile.athlete, year = profile.season?.year;
  if (!a?.id || !/^\d{1,12}$/.test(a.id) || !a.displayName || !year || profile.league?.slug !== 'nba') return;
  const seasonFilter = stats.filters?.find(f => f.name === 'season');
  const typeFilter = stats.filters?.find(f => f.name === 'seasontype');
  if (seasonFilter && seasonFilter.value !== String(year) || typeFilter && typeFilter.value !== '2') return;
  const categories = stats.categories ?? stats.statCategories ?? [];
  const category = categories.find(c => c.name?.toLowerCase() === 'averages') ?? categories.find(c => c.labels?.includes('PTS') && Array.isArray(c.totals));
  const rows = category?.statistics?.filter(row => row.season?.year === year) ?? [];
  // Traded players can have multiple team rows; only use an unambiguous combined row.
  const row = rows.length === 1 ? rows[0] : rows.find(item => !item.teamId || item.teamId === '0');
  const values = row?.stats ?? category?.totals;
  const get = (label: string, name: string) => { const labelIndex = category?.labels?.indexOf(label) ?? -1; const index = labelIndex >= 0 ? labelIndex : category?.names?.indexOf(name) ?? -1; const value = index >= 0 ? values?.[index] : undefined; return value && /^\d+(?:\.\d+)?$/.test(value) ? value : undefined; };
  // Do not substitute career totals for a traded player's ambiguous team splits.
  const extraValues = row?.stats ?? (category?.statistics === undefined ? category?.totals : undefined);
  const getExtra = (labels: string[], names: string[], percent = false) => {
    if (!extraValues) return undefined;
    const labelIndex = labels.map(label => category?.labels?.indexOf(label) ?? -1).find(index => index >= 0);
    const nameIndex = names.map(name => category?.names?.indexOf(name) ?? -1).find(index => index >= 0);
    const index = labelIndex ?? nameIndex;
    const raw = index === undefined ? undefined : extraValues[index];
    if (typeof raw !== 'string' || !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw)) return undefined;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || percent && value > 100) return undefined;
    // ESPN may provide a leading-dot shooting fraction (e.g. .515).
    return percent && raw.startsWith('.') ? (value * 100).toFixed(1) : raw;
  };
  const photo = a.headshot?.href && /^https:\/\/a\.espncdn\.com\//.test(a.headshot.href) ? a.headshot.href : undefined;
  const logoHref = a.team?.logos?.find(logo => logo.rel?.includes('default'))?.href ?? a.team?.logos?.[0]?.href;
  const teamLogo = logoHref && /^https:\/\/a\.espncdn\.com\//.test(logoHref) ? logoHref : undefined;
  const jersey = typeof a.jersey === 'string' && /^\d{1,2}$/.test(a.jersey) ? a.jersey : undefined;
  const teamAbbreviation = typeof a.team?.abbreviation === 'string' && /^[A-Za-z]{2,5}$/.test(a.team.abbreviation) ? a.team.abbreviation : undefined;
  const teamShortName = typeof a.team?.shortDisplayName === 'string' && a.team.shortDisplayName.trim() ? a.team.shortDisplayName.trim() : undefined;
  return { id: a.id, name: a.displayName, team: a.team?.displayName, teamShortName, teamAbbreviation, teamLogo, jersey, position: a.position?.abbreviation, photo, season: profile.season?.displayName ?? profile.season?.abbreviation ?? `${year - 1}–${String(year).slice(-2)}`, games: get('GP', 'gamesPlayed'), points: get('PTS', 'avgPoints'), rebounds: get('REB', 'avgRebounds'), assists: get('AST', 'avgAssists'), minutes: getExtra(['MIN', 'MPG'], ['avgMinutes', 'minutesPerGame']), fieldGoalPct: getExtra(['FG%'], ['fieldGoalPct'], true), threePointPct: getExtra(['3P%', '3PT%'], ['threePointFieldGoalPct', 'threePointPct'], true), steals: getExtra(['STL', 'SPG'], ['avgSteals', 'stealsPerGame']), blocks: getExtra(['BLK', 'BPG'], ['avgBlocks', 'blocksPerGame']), seasonStatsUnavailable: category?.statistics !== undefined && !row?.stats, fetchedAt: new Date(now).toISOString() };
}
export async function handleNbaPlayersRequest(request: Request): Promise<Response> {
  const url = new URL(request.url), headers = { 'Cache-Control': 'no-store' };
  if (request.method !== 'GET') return Response.json({ error: 'Method not allowed' }, { status: 405, headers });
  const query = url.searchParams.get('q');
  if (query !== null) {
    if (query.trim().length < 2 || query.length > 80) return Response.json({ error: 'Enter between 2 and 80 characters.' }, { status: 400, headers });
    try {
      const data = await nbaPlayerJson<{ items?: { id?: string; displayName?: string; sport?: string; type?: string }[] }>(`https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(query.trim())}&limit=20&type=player&sport=basketball`);
      if (!Array.isArray(data.items)) throw new Error('Incomplete search');
      const players = data.items.filter(p => p.type === 'player' && p.sport === 'basketball' && /^\d{1,12}$/.test(p.id ?? '') && !!p.displayName).map(p => ({ id: p.id!, name: p.displayName! }));
      return Response.json({ players }, { headers });
    } catch { return Response.json({ error: 'Player search unavailable.' }, { status: 502, headers }); }
  }
  const id = url.searchParams.get('id') ?? '';
  if (!/^\d{1,12}$/.test(id)) return Response.json({ error: 'Invalid player ID.' }, { status: 400, headers });
  if (url.searchParams.get('recent') === '1') return handleNbaRecentGames(id);
  const saved = nbaPlayerCache.get(id);
  if (saved && Date.now() - saved.time < 900_000) return Response.json({ player: saved.player, cached: true }, { headers });
  try {
    const base = `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${id}`;
    const profile = await nbaPlayerJson<Profile>(base);
    if (profile.athlete?.id !== id || !profile.season?.year) throw new Error('Incomplete player');
    const stats = await nbaPlayerJson<Stats>(`${base}/stats?season=${profile.season.year}&seasontype=2`);
    const player = normalizeNbaPlayer(profile, stats);
    if (!player) throw new Error('Incomplete player');
    // Standings are optional: keep the original player stats if the team total is unavailable.
    try {
      const response = await handleNbaStandingsRequest(new Request('http://localhost/api/nba/standings?view=conference'));
      if (response.ok) {
        const teamGames = nbaPlayerTeamGames(profile, stats, await response.json() as NbaStandingsSnapshot, player.games);
        if (teamGames !== undefined) Object.assign(player, { teamGames });
      }
    } catch { /* Player stats remain usable without standings. */ }
    nbaPlayerCache.set(id, { time: Date.now(), player });
    if (nbaPlayerCache.size > 100) nbaPlayerCache.delete(nbaPlayerCache.keys().next().value!);
    return Response.json({ player }, { headers });
  } catch { return saved ? Response.json({ player: saved.player, cached: true, warning: 'Refresh failed. Showing saved stats.' }, { headers }) : Response.json({ error: 'Player stats unavailable.' }, { status: 502, headers }); }
}
