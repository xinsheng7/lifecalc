import { fetchFootballProvider } from './footballProvider.ts';
import type { NbaRecentGame, NbaRecentGames } from '../types/nbaPlayers.ts';

type PlayerProfile = { athlete?: { id?: string; team?: { id?: string } }; season?: { year?: number }; league?: { slug?: string } };
type Log = { filters?: { name?: string; value?: string }[]; labels?: string[]; names?: string[]; seasonTypes?: { displayName?: string; categories?: { events?: { eventId?: string; stats?: string[]; didNotPlay?: boolean }[] }[] }[] };
type Schedule = { team?: { id?: string }; season?: { year?: number }; events?: { id?: string; date?: string; seasonType?: { type?: number }; competitions?: { status?: { type?: { state?: string; completed?: boolean } }; competitors?: { id?: string; homeAway?: string; team?: { abbreviation?: string; displayName?: string }; score?: { displayValue?: string } }[] }[] }[] };
const nbaRecentCache = new Map<string, { time: number; data: NbaRecentGames }>();
const nbaRecentSchedules = new Map<string, { time: number; value: Promise<Schedule> }>();
const nbaRecentPending = new Map<string, Promise<NbaRecentGames>>();
const nbaRecentJson = async <T>(url: string): Promise<T> => (await fetchFootballProvider(url, 'normal')).json() as Promise<T>;

export function normalizeNbaRecentGames(schedule: Schedule, log: Log | undefined, teamId: string, year: number, now = Date.now()): NbaRecentGames | undefined {
  if (schedule.team?.id !== teamId || schedule.season?.year !== year || !Array.isArray(schedule.events)) return undefined;
  const validLog = log && (!log.filters?.find(f => f.name === 'season') || log.filters.find(f => f.name === 'season')?.value === String(year));
  const regular = validLog ? log.seasonTypes?.find(season => /regular season/i.test(season.displayName ?? '')) : undefined;
  const pointIndex = log?.labels?.indexOf('PTS') ?? -1;
  const index = pointIndex >= 0 ? pointIndex : log?.names?.indexOf('points') ?? -1;
  const rows = new Map((regular?.categories ?? []).flatMap(category => category.events ?? []).filter(row => row.eventId).map(row => [row.eventId!, row]));
  const selected = schedule.events.flatMap(event => {
    const competition = event.competitions?.[0], status = competition?.status?.type;
    const competitors = competition?.competitors ?? [], team = competitors.find(item => item.id === teamId), opponent = competitors.find(item => item.id !== teamId);
    if (!event.id || !event.date || !Number.isFinite(Date.parse(event.date)) || event.seasonType?.type !== 2 || status?.state !== 'post' || !status.completed || !team || !opponent) return [];
    const entry = rows.get(event.id), raw = index >= 0 ? entry?.stats?.[index] : undefined;
    const dnp = entry?.didNotPlay === true || entry?.stats?.some(value => typeof value === 'string' && /^dnp\b/i.test(value));
    const points = typeof raw === 'string' && /^\d{1,3}$/.test(raw) ? Number(raw) : undefined;
    const teamScore = /^\d+$/.test(team.score?.displayValue ?? '') ? Number(team.score!.displayValue) : NaN;
    const opponentScore = /^\d+$/.test(opponent.score?.displayValue ?? '') ? Number(opponent.score!.displayValue) : NaN;
    const decided = Number.isFinite(teamScore) && Number.isFinite(opponentScore) && teamScore !== opponentScore;
    const result: NbaRecentGame = { id: event.id, date: event.date, opponent: opponent.team?.displayName ?? opponent.team?.abbreviation ?? 'Opponent', matchup: `${team.homeAway === 'away' ? '@' : 'vs'} ${opponent.team?.abbreviation ?? opponent.team?.displayName ?? 'Opponent'}`, score: team.score?.displayValue && opponent.score?.displayValue ? `${team.score.displayValue}–${opponent.score.displayValue}` : undefined, result: decided ? teamScore > opponentScore ? 'W' : 'L' : undefined, points: dnp ? undefined : points, status: dnp ? 'dnp' : points !== undefined ? 'played' : 'unknown' };
    return [result];
  }).sort((a, b) => Date.parse(a.date) - Date.parse(b.date)).slice(-5);
  return { games: selected, fetchedAt: new Date(now).toISOString(), ...(!validLog || !Array.isArray(log?.seasonTypes) || index < 0 ? { warning: 'Player game log unavailable; game results are unconfirmed.' } : {}) };
}

async function getNbaRecentSchedule(teamId: string, year: number) {
  const key = `${teamId}:${year}`, saved = nbaRecentSchedules.get(key);
  if (saved && Date.now() - saved.time < 900_000) return saved.value;
  const value = nbaRecentJson<Schedule>(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${teamId}/schedule?season=${year}&seasontype=2`);
  nbaRecentSchedules.set(key, { time: Date.now(), value });
  try { return await value; } catch (error) { if (nbaRecentSchedules.get(key)?.value === value) nbaRecentSchedules.delete(key); throw error; }
}

export async function handleNbaRecentGames(id: string): Promise<Response> {
  const headers = { 'Cache-Control': 'no-store' }, saved = nbaRecentCache.get(id);
  if (saved && Date.now() - saved.time < 900_000) return Response.json({ recent: saved.data, cached: true }, { headers });
  try {
    let request = nbaRecentPending.get(id);
    if (!request) {
      request = (async () => {
        const base = `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${id}`;
        const profile = await nbaRecentJson<PlayerProfile>(base), teamId = profile.athlete?.team?.id, year = profile.season?.year;
        if (profile.athlete?.id !== id || profile.league?.slug !== 'nba' || !teamId || !/^\d{1,4}$/.test(teamId) || !year || !Number.isInteger(year)) throw new Error('Incomplete profile');
        const [scheduleResult, logResult] = await Promise.allSettled([getNbaRecentSchedule(teamId, year), nbaRecentJson<Log>(`${base}/gamelog?season=${year}&seasontype=2`)]);
        if (scheduleResult.status !== 'fulfilled') throw new Error('Schedule unavailable');
        const scheduleTime = nbaRecentSchedules.get(`${teamId}:${year}`)?.time ?? Date.now();
        const result = normalizeNbaRecentGames(scheduleResult.value, logResult.status === 'fulfilled' ? logResult.value : undefined, teamId, year, scheduleTime);
        if (!result) throw new Error('Incomplete schedule');
        if (result.warning && saved) throw new Error('Game log unavailable');
        return result;
      })();
      nbaRecentPending.set(id, request);
    }
    const recent = await request;
    if (!recent.warning) { nbaRecentCache.set(id, { time: Date.now(), data: recent }); if (nbaRecentCache.size > 100) nbaRecentCache.delete(nbaRecentCache.keys().next().value!); }
    return Response.json({ recent }, { headers });
  } catch { return saved ? Response.json({ recent: { ...saved.data, warning: 'Refresh failed. Showing saved games.' }, cached: true }, { headers }) : Response.json({ error: 'Recent games unavailable.' }, { status: 502, headers }); }
  finally { nbaRecentPending.delete(id); }
}

