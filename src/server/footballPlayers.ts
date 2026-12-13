import { fetchFootballProvider } from './footballProvider.ts';
import { playerSafeUrl } from '../utils/footballPlayerUrl.ts';
import type { FootballPlayer, FootballPlayerIdentity, FootballPlayerMatch } from '../types/footballPlayers.ts';

interface PlayerFeedAthlete {
  id?: string; displayName?: string; headshot?: { href?: string };
  position?: { name?: string }; status?: { name?: string; type?: string };
  links?: { rel?: string[]; href?: string }[];
  team?: { id?: string; displayName?: string; logos?: { href?: string }[] };
  statistics?: { splits?: { categories?: { stats?: { name?: string; value?: number }[] }[] } };
}
interface PlayerProfile { athlete?: PlayerFeedAthlete; season?: { year?: number; abbreviation?: string }; league?: { slug?: string; name?: string; shortName?: string } }
interface PlayerRoster { athletes?: PlayerFeedAthlete[]; season?: { year?: number }; team?: { id?: string } }
interface PlayerGameLog {
  names?: string[];
  filters?: { name?: string; value?: string; options?: { value?: string; displayValue?: string; shortDisplayName?: string }[] }[];
  events?: Record<string, { gameDate?: string; opponent?: { displayName?: string }; gameResult?: string; homeTeamId?: string; homeTeamScore?: string; awayTeamScore?: string; team?: { id?: string }; leagueShortName?: string; leagueAbbreviation?: string; leagueName?: string }>;
  seasonTypes?: { categories?: { type?: string; events?: { eventId?: string; stats?: unknown[] }[] }[] }[];
}
const EUROPEAN_CLUB_LEAGUES = ['uefa.champions', 'uefa.europa'] as const;
const playerNumber = (value: unknown) => (typeof value === 'number' || typeof value === 'string' && /^\d+$/.test(value)) && Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : undefined;
const playerText = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined;

// Require an unambiguous name, team and sport match; never guess from a partial name.
export function matchFootballPortrait(data: unknown, name: string, team: string): string | undefined {
  const normalize = (value: unknown) => typeof value === 'string' ? value.normalize('NFKC').trim().toLocaleLowerCase('en') : '';
  if (!normalize(name) || !normalize(team) || !data || typeof data !== 'object') return;
  const candidates = (data as { player?: unknown }).player;
  if (!Array.isArray(candidates)) return;
  const matched = candidates.filter((item: unknown) => {
    if (!item || typeof item !== 'object') return false;
    const p = item as Record<string, unknown>;
    return normalize(p.strSport) === 'soccer' && normalize(p.strPlayer) === normalize(name) && normalize(p.strTeam) === normalize(team);
  });
  if (matched.length !== 1) return;
  const player = matched[0] as Record<string, unknown>;
  return playerSafeUrl(player.strCutout, 'r2.thesportsdb.com') ?? playerSafeUrl(player.strThumb, 'r2.thesportsdb.com');
}

async function findFootballPortrait(name?: string, team?: string): Promise<string | undefined> {
  if (!name || !team || name.length > 120 || team.length > 120) return;
  try {
    const response = await fetch(`https://www.thesportsdb.com/api/v1/json/123/searchplayers.php?p=${encodeURIComponent(name)}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4000) });
    if (!response.ok) return;
    return matchFootballPortrait(await response.json(), name, team);
  } catch { return; }
}

export function normalizePlayerMatches(log: PlayerGameLog, teamId: string, season: number, league: string, now = Date.now(), limit = 5, strictLeagueFilter = true): FootballPlayerMatch[] | undefined {
  if (!Array.isArray(log.names) || !log.events || !Array.isArray(log.seasonTypes)
    || !log.filters?.some(f => f.name === 'season' && f.value === String(season))
    || !log.filters.some(f => f.name === 'league' && (f.value === league || !strictLeagueFilter && f.options?.some(o => o.value === league)))
    || !log.filters.some(f => f.name === 'team' && f.value === teamId)) return;
  const goalsIndex = log.names.indexOf('totalGoals'), assistsIndex = log.names.indexOf('goalAssists'), yellowCardsIndex = log.names.indexOf('yellowCards');
  const matches: FootballPlayerMatch[] = [];
  for (const category of log.seasonTypes.flatMap(type => type.categories ?? []).filter(c => c.type === 'event')) for (const row of category.events ?? []) {
    const event = log.events[row.eventId ?? ''];
    if (!event || event.team?.id !== teamId || !event.gameDate || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(event.gameDate) || !Number.isFinite(Date.parse(event.gameDate)) || Date.parse(event.gameDate) > now || !playerText(event.opponent?.displayName)) continue;
    const result = event.gameResult === 'W' ? 'Won' : event.gameResult === 'L' ? 'Lost' : event.gameResult === 'D' || event.gameResult === 'T' ? 'Drew' : undefined;
    if (!result) continue; // A fixture is not a completed appearance.
    const home = playerNumber(event.homeTeamScore), away = playerNumber(event.awayTeamScore);
    const score = home !== undefined && away !== undefined ? event.homeTeamId === teamId ? `${home}–${away}` : `${away}–${home}` : undefined;
    const competition = playerText(event.leagueShortName ?? event.leagueAbbreviation ?? event.leagueName);
    matches.push({ id: row.eventId!, date: event.gameDate, opponent: event.opponent!.displayName!, ...(competition ? { competition } : {}), result, score,
      goals: goalsIndex >= 0 ? playerNumber(row.stats?.[goalsIndex]) : undefined,
      assists: assistsIndex >= 0 ? playerNumber(row.stats?.[assistsIndex]) : undefined, yellowCards:yellowCardsIndex>=0?playerNumber(row.stats?.[yellowCardsIndex]):undefined });
  }
  return [...new Map(matches.map(match => [match.id, match])).values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, limit);
}

export function normalizeFootballPlayer(profile: PlayerProfile, roster: PlayerRoster | undefined, log: PlayerGameLog | undefined, now = Date.now(), extraLogs?: { league: string; log: PlayerGameLog }[]): FootballPlayer | undefined {
  const a = profile.athlete;
  if (!a?.id || !/^\d{1,12}$/.test(a.id) || !playerText(a.displayName)) return;
  const member = roster?.season?.year === profile.season?.year && roster?.team?.id === a.team?.id ? roster?.athletes?.find(item => item.id === a.id) : undefined;
  const stats = member?.statistics?.splits?.categories?.flatMap(category => category.stats ?? []) ?? [];
  const status = [member?.status?.type, member?.status?.name, a.status?.type, a.status?.name].filter(Boolean).map(s => s!.toLowerCase());
  const availability = status.some(s => s === 'suspended' || s === 'suspension') ? 'Suspended' : status.some(s => s === 'injured' || s === 'injury') ? 'Injured' : undefined;
  const position = a.position?.name;
  const matchRows=log&&a.team?.id&&profile.season?.year&&profile.league?.slug?normalizePlayerMatches(log,a.team.id,profile.season.year,profile.league.slug,now,500):undefined;
  const extraRows = matchRows && extraLogs?.length && a.team?.id && profile.season?.year
    ? extraLogs.flatMap(entry => normalizePlayerMatches(entry.log, a.team!.id!, profile.season!.year!, entry.league, now, 50, false) ?? [])
    : [];
  const recentMatches = matchRows
    ? [...new Map([...matchRows, ...extraRows].map(match => [match.id, match])).values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 5)
    : undefined;
  const yellowCards=playerNumber(stats.find(stat=>stat.name==='yellowCards')?.value);
  const yellowCardMatches=matchRows?.filter(match=>(match.yellowCards??0)>0).map(match=>({id:match.id,date:match.date,opponent:match.opponent,yellowCards:match.yellowCards!})).slice(0,100);
  return { id: a.id, name: a.displayName!, photo: playerSafeUrl(a.headshot?.href ?? member?.headshot?.href, 'a.espncdn.com'),
    team: playerText(a.team?.displayName) ? { id: a.team?.id && /^\d{1,12}$/.test(a.team.id) ? a.team.id : undefined, name: a.team!.displayName!, logo: playerSafeUrl(a.team?.logos?.[0]?.href, 'a.espncdn.com') } : undefined,
    position: ['Forward', 'Midfielder', 'Defender', 'Goalkeeper'].includes(position ?? '') ? position as FootballPlayer['position'] : undefined,
    season: profile.season?.abbreviation, league: playerText(profile.league?.shortName ?? profile.league?.name),
    goals: playerNumber(stats.find(stat => stat.name === 'totalGoals')?.value), assists: playerNumber(stats.find(stat => stat.name === 'goalAssists')?.value),
    appearances: playerNumber(stats.find(stat => stat.name === 'appearances')?.value),
    minutesPlayed: playerNumber(stats.find(stat => stat.name === 'minutesPlayed')?.value),
    totalShots: playerNumber(stats.find(stat => stat.name === 'totalShots')?.value),
    shotsOnTarget: playerNumber(stats.find(stat => stat.name === 'shotsOnTarget')?.value),
    yellowCards, yellowCardMatches, yellowCardHistoryComplete:matchRows&&yellowCards!==undefined?matchRows.every(match=>match.yellowCards!==undefined)&&matchRows.reduce((sum,match)=>sum+(match.yellowCards??0),0)===yellowCards:undefined, availability,
    matches:recentMatches,
    link: playerSafeUrl(a.links?.find(link => link.rel?.includes('stats') && link.rel.includes('desktop'))?.href, 'www.espn.com'), fetchedAt: new Date(now).toISOString() };
}

const playerCache = new Map<string, FootballPlayer>();
const playerPending = new Map<string, Promise<FootballPlayer | undefined>>();
const playerRetry = new Map<string, number>();
const rosterCache = new Map<string, { time: number; data: PlayerRoster }>();
const rosterPending = new Map<string, Promise<PlayerRoster>>();
const playerTTL = 15 * 60_000;
async function playerJson<T>(url: string): Promise<T> { return (await fetchFootballProvider(url, 'interactive')).json() as Promise<T>; }
async function playerRoster(league: string, team: string, forceRefresh = false) {
  const key = `${league}:${team}`, saved = rosterCache.get(key);
  if (!forceRefresh && saved && Date.now() - saved.time < playerTTL) return saved.data;
  let pending = rosterPending.get(key);
  if (!pending) {
    pending = playerJson<PlayerRoster>(`https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/teams/${team}/roster`).then(data => {
      if (!Array.isArray(data.athletes) || data.team?.id !== team) throw new Error('Incomplete roster');
      rosterCache.set(key, { data, time: Date.now() }); return data;
    }).finally(() => rosterPending.delete(key));
    rosterPending.set(key, pending);
  }
  return pending;
}
async function loadFootballPlayer(id: string, forceRefresh = false): Promise<FootballPlayer | undefined> {
  const saved = playerCache.get(id);
  if (!forceRefresh && saved && Date.now() - Date.parse(saved.fetchedAt) < playerTTL) return saved;
  if ((playerRetry.get(id) ?? 0) > Date.now()) return saved ? { ...saved, cached: true, error: 'Could not update this player. Showing saved stats.' } : undefined;
  const existing = playerPending.get(id); if (existing) return existing;
  const pending = (async () => {
    try {
      const profile = await playerJson<PlayerProfile>(`https://site.web.api.espn.com/apis/common/v3/sports/soccer/all/athletes/${id}`);
      if (profile.athlete?.id !== id || !/^[a-z0-9_.-]{1,50}$/.test(profile.league?.slug ?? '')) throw new Error('Incomplete player');
      const league = profile.league!.slug!, team = profile.athlete.team?.id;
      const [roster, log, portrait] = await Promise.allSettled([
        team && /^\d{1,12}$/.test(team) ? playerRoster(league, team, forceRefresh) : Promise.resolve(undefined),
        playerJson<PlayerGameLog>(`https://site.web.api.espn.com/apis/common/v3/sports/soccer/${league}/athletes/${id}/gamelog`),
        profile.athlete.headshot?.href ? Promise.resolve(undefined) : findFootballPortrait(profile.athlete.displayName, profile.athlete.team?.displayName),
      ]);
      const extraLogs: { league: string; log: PlayerGameLog }[] = [];
      if (log.status === 'fulfilled' && profile.season?.year) {
        const optionSlugs = new Set((log.value.filters?.find(f => f.name === 'league')?.options ?? []).map(o => o.value).filter((v): v is string => !!v));
        const europeSlugs = EUROPEAN_CLUB_LEAGUES.filter(slug => slug !== league && optionSlugs.has(slug));
        if (europeSlugs.length) {
          const europeResults = await Promise.allSettled(
            europeSlugs.map(async slug => ({
              league: slug,
              log: await playerJson<PlayerGameLog>(`https://site.web.api.espn.com/apis/common/v3/sports/soccer/${slug}/athletes/${id}/gamelog?season=${profile.season!.year}`),
            })),
          );
          for (const res of europeResults) if (res.status === 'fulfilled') extraLogs.push(res.value);
        }
      }
      const player = normalizeFootballPlayer(profile, roster.status === 'fulfilled' ? roster.value : undefined, log.status === 'fulfilled' ? log.value : undefined, Date.now(), extraLogs);
      if (!player) throw new Error('Incomplete player');
      if (!player.photo && portrait.status === 'fulfilled') player.photo = portrait.value;
      if (roster.status === 'rejected' || log.status === 'rejected') {
        player.error = 'Some player stats could not be updated.';
        playerRetry.set(id, Date.now() + 60_000);
        // Keep only complete snapshots in the cache; never re-date old statistics.
        return saved ? { ...saved, cached: true, error: 'Could not update this player. Showing saved stats.' } : player;
      }
      playerCache.set(id, player); playerRetry.delete(id); return player;
    } catch { playerRetry.set(id, Date.now() + 60_000); return saved ? { ...saved, cached: true, error: 'Could not update this player. Showing saved stats.' } : undefined; }
  })().finally(() => playerPending.delete(id));
  playerPending.set(id, pending); return pending;
}

const playerSearchCache = new Map<string, { time: number; players: FootballPlayerIdentity[] }>();
export async function handleFootballPlayersRequest(request: Request): Promise<Response> {
  const url = new URL(request.url), headers = { 'Cache-Control': 'no-store' };
  const query = url.searchParams.get('q');
  if (query !== null) {
    if (query.trim().length < 2 || query.length > 80) return Response.json({ error: 'Enter between 2 and 80 letters.' }, { status: 400, headers });
    const key = query.trim().toLowerCase(), cached = playerSearchCache.get(key);
    if (cached && Date.now() - cached.time < playerTTL) return Response.json({ players: cached.players }, { headers });
    try {
      const data = await playerJson<{ items?: { id?: string; displayName?: string; type?: string; sport?: string }[] }>(`https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(query.trim())}&limit=20&type=player&sport=soccer`);
      if (!Array.isArray(data.items)) throw new Error('Incomplete search');
      const players = data.items.filter(a => a.type === 'player' && a.sport === 'soccer' && /^\d{1,12}$/.test(a.id ?? '') && playerText(a.displayName)).map(a => ({ id: a.id!, name: a.displayName! }));
      if (playerSearchCache.size >= 100) playerSearchCache.delete(playerSearchCache.keys().next().value!);
      playerSearchCache.set(key, { time: Date.now(), players }); return Response.json({ players }, { headers });
    } catch { return Response.json({ error: 'Player search is unavailable. Please try again.' }, { status: 502, headers }); }
  }
  const ids = [...new Set((url.searchParams.get('ids') ?? '').split(',').filter(Boolean))];
  if (!ids.length || ids.length > 8 || ids.some(id => !/^\d{1,12}$/.test(id))) return Response.json({ error: 'Choose up to 8 players.' }, { status: 400, headers });
  const forceRefresh = url.searchParams.get('refresh') === '1';
  const results = await Promise.all(ids.map(id => loadFootballPlayer(id, forceRefresh)));
  return Response.json({ source: 'ESPN', players: results.filter(Boolean), unavailable: ids.filter((_, i) => !results[i]) }, { headers });
}
