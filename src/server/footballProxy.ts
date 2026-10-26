// Runs in both Vite and the published Worker. No key or browser-side provider calls.
import { FOOTBALL_COMPETITIONS } from '../data/footballCompetitions.ts';
import { handleFootballTeamsRequest } from './footballTeams.ts';
import { handleFootballStandingsRequest } from './footballStandings.ts';
import { handleFootballPlayersRequest } from './footballPlayers.ts';
import { footballDataTime, footballIntervals } from '../utils/footballPolicy.ts';
import { fetchFootballProvider, FootballProviderError } from './footballProvider.ts';
import type { FootballCompetitionData, FootballMatch, FootballSnapshot, FootballTeam } from '../types/football.ts';

interface ESPNCompetitor {
  id?: string;
  homeAway?: string;
  score?: string;
  shootoutScore?: string;
  team?: { id?: string; displayName?: string; logo?: string };
}
interface ESPNEvent {
  id?: string;
  date?: string;
  week?: { number?: number };
  links?: { href?: string; rel?: string[] }[];
  competitions?: {
    timeValid?: boolean;
    status?: { displayClock?: string; type?: { name?: string; state?: string; completed?: boolean; description?: string } };
    competitors?: ESPNCompetitor[];
    venue?: { fullName?: string };
    notes?: { headline?: string }[];
    altGameNote?: string;
  }[];
}
interface ESPNScoreboard {
  leagues?: { slug?: string; logos?: { href?: string }[]; season?: { displayName?: string } }[];
  events?: ESPNEvent[];
}

export function normalizeFootballEvent(event: ESPNEvent, competition: string): FootballMatch | undefined {
  const game = event.competitions?.[0], type = game?.status?.type;
  const home = game?.competitors?.find(team => team.homeAway === 'home');
  const away = game?.competitors?.find(team => team.homeAway === 'away');
  if (typeof event.id !== 'string' || !event.id || typeof event.date !== 'string' || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(event.date) || !Number.isFinite(Date.parse(event.date))
    || typeof home?.team?.displayName !== 'string' || !home.team.displayName.trim() || typeof away?.team?.displayName !== 'string' || !away.team.displayName.trim()) return;
  const exceptional = /POSTPON|CANCEL|ABANDON|SUSPEND|DELAY/i.test(type?.name ?? '');
  const reported = typeof type?.name === 'string' && !!type.name && ['pre', 'in', 'post'].includes(type.state ?? '') && typeof type.completed === 'boolean'
    && (exceptional || (type.state === 'post' ? type.completed : !type.completed))
    && (exceptional || !['in', 'post'].includes(type.state ?? '') || [home, away].every(entry => typeof entry.score === 'string' && /^\d+$/.test(entry.score)));
  const state = !reported || exceptional ? 'other' : type?.state === 'post' ? 'post' : type?.state === 'in' ? 'in' : 'pre';
  const team = (entry: ESPNCompetitor): FootballTeam => ({
    id: typeof (entry.team?.id ?? entry.id) === 'string' && /^\d+$/.test(entry.team?.id ?? entry.id ?? '') ? entry.team?.id ?? entry.id : undefined,
    name: entry.team!.displayName!, logo: footballSafeUrl(entry.team?.logo, 'a.espncdn.com'),
    score: reported && state !== 'pre' && typeof entry.score === 'string' && /^\d+$/.test(entry.score) ? entry.score : undefined,
    penalties: typeof entry.shootoutScore === 'string' && /^\d+$/.test(entry.shootoutScore) ? entry.shootoutScore : undefined,
  });
  let status = reported ? type?.description || 'Status unavailable' : 'Status unverified';
  if (state === 'pre') status = 'Upcoming';
  if (state === 'in') status = /HALFTIME|HALF_TIME/i.test(type?.name ?? '') ? 'Half-time' : 'Live';
  if (state === 'post') status = /PEN/i.test(type?.name ?? '') ? 'Full-time · penalties' : /AET|EXTRA/i.test(type?.name ?? '') ? 'Full-time · extra time' : 'Full-time';
  const note = game?.altGameNote?.split(',').slice(1).join(',').trim();
  return {
    id: `${competition}:${event.id}`, competition, date: event.date, timeConfirmed: game?.timeValid === true,
    verification: reported ? 'reported' : 'unverified',
    home: team(home), away: team(away), state, status, clock: game?.status?.displayClock,
    stage: event.week?.number ? `Matchweek ${event.week.number}` : note || undefined,
    venue: game?.venue?.fullName, note: game?.notes?.map(note => note.headline).filter(Boolean).join(' · ') || undefined,
    link: footballSafeUrl(event.links?.find(link => link.rel?.includes('summary'))?.href, 'www.espn.com'),
  };
}

function footballSafeUrl(value: string | undefined, hostname: string) {
  try { const url = new URL(value ?? ''); return url.protocol === 'https:' && url.hostname === hostname ? url.href : undefined; } catch { return undefined; }
}

const footballServerCache = new Map<string, FootballCompetitionData>();
let footballPending: Promise<FootballSnapshot> | undefined;
const footballFailures = new Map<string, { attemptedAt: string; retryAt: string; error: string; count: number }>();

export function footballWindow(now: number) {
  // Start/end at midnight in MYT; UTC months include the preceding day at the boundary.
  const local = new Date(now + 8 * 3600_000);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 8 * 3600_000;
  const start = midnight - 7 * 86400_000, end = midnight + 31 * 86400_000;
  const months: string[] = [];
  const startDate = new Date(start);
  const cursor = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), 1));
  while (cursor.getTime() < end) {
    months.push(`${cursor.getUTCFullYear()}${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return { start, end, months };
}

async function footballLoadCompetition(id: string, now: number, window: ReturnType<typeof footballWindow>): Promise<FootballCompetitionData> {
  const saved = footballServerCache.get(id);
  const failure = footballFailures.get(id);
  const fallback = () => saved ? { ...saved, cached: true, ...failure, lastAttempt: 'failed' as const }
    : { id, cached: false, stale: false, validation: 'failed' as const, ...failure, lastAttempt: 'failed' as const, matches: [] };
  if (failure && Date.parse(failure.retryAt) > now) return fallback();
  // Refresh checks the provider once the short cache expires; rapid clicks share cached work.
  if (saved?.fetchedAt && now - footballDataTime(saved) < footballIntervals(saved.matches, now).refresh) return { ...saved, cached: true };
  const attemptedAt = new Date().toISOString();
  try {
    const boards: ESPNScoreboard[] = [];
    const responseTimes: number[] = [];
    for (const month of window.months) {
      const response = await fetchFootballProvider(`https://site.api.espn.com/apis/site/v2/sports/soccer/${id}/scoreboard?dates=${month}&limit=1000`);
      const receivedAt = Date.now(), providerDate = Date.parse(response.headers.get('date') ?? '');
      const age = Number(response.headers.get('age') ?? 0);
      responseTimes.push(Math.min(receivedAt, Number.isFinite(providerDate) ? providerDate : receivedAt, receivedAt - (Number.isFinite(age) && age >= 0 ? age * 1000 : 0)));
      const board = await response.json() as ESPNScoreboard;
      if (!Array.isArray(board.events) || !Array.isArray(board.leagues) || !board.leagues.some(league => league.slug === id)) throw new Error('ESPN response did not pass schedule validation.');
      if (board.events.length >= 1000) throw new Error('Incomplete provider schedule');
      boards.push(board);
    }
    const league = (boards[window.months.indexOf(new Date(now).toISOString().slice(0, 7).replace('-', ''))] ?? boards[0]).leagues!.find(league => league.slug === id)!;
    const normalized = boards.flatMap(board => board.events!.map(event => normalizeFootballEvent(event, id)));
    if (normalized.some(match => !match || match.verification !== 'reported')) throw new Error('ESPN returned incomplete fixtures or missing status/score fields. Retaining saved data.');
    const matches = [...new Map(normalized
      .filter((match): match is FootballMatch => !!match && Date.parse(match.date) >= window.start && Date.parse(match.date) < window.end)
      .map(match => [match.id, match])).values()].sort((a, b) => a.date.localeCompare(b.date));
    const ids = new Set(matches.map(match => match.id));
    if (saved?.matches.some(match => Date.parse(match.date) >= window.start && Date.parse(match.date) < window.end && !ids.has(match.id))) throw new Error('ESPN omitted previously reported fixtures. Retaining the last complete schedule.');
    const nearest = matches.find(match => match.state === 'in') ?? matches.find(match => match.state === 'pre' && Date.parse(match.date) >= now) ?? matches.at(-1);
    const data: FootballCompetitionData = { id, logo: footballSafeUrl(league.logos?.[0]?.href, 'a.espncdn.com'),
      edition: league.season?.displayName, stage: nearest?.stage, fetchedAt: new Date().toISOString(), attemptedAt, lastAttempt: 'success', validation: 'passed',
      providerResponseAt: new Date(Math.min(...responseTimes)).toISOString(), cached: false, stale: false, matches };
    footballServerCache.set(id, data);
    footballFailures.delete(id);
    return data;
  } catch (error) {
    const count = (failure?.count ?? 0) + 1;
    const delay = Math.max(error instanceof FootballProviderError ? error.retryMs ?? 0 : 0, Math.min(900_000, 60_000 * 2 ** Math.min(count - 1, 4)));
    const next = { count, attemptedAt, retryAt: new Date(Date.now() + delay).toISOString(), error: error instanceof Error ? error.message : 'Could not update this competition.' };
    footballFailures.set(id, next);
    return saved ? { ...saved, ...next, cached: true, lastAttempt: 'failed' }
      : { id, ...next, cached: false, stale: false, validation: 'failed', lastAttempt: 'failed', matches: [] };
  }
}

async function footballLoadSnapshot(): Promise<FootballSnapshot> {
  const now = Date.now(), window = footballWindow(now);
  const competitions: FootballCompetitionData[] = [];
  // Four at a time bounds provider traffic; each competition's monthly requests are sequential.
  for (let index = 0; index < FOOTBALL_COMPETITIONS.length; index += 4) {
    competitions.push(...await Promise.all(FOOTBALL_COMPETITIONS.slice(index, index + 4).map(competition => footballLoadCompetition(competition.id, now, window))));
  }
  return { source: 'ESPN', checkedAt: new Date().toISOString(), windowStart: new Date(window.start).toISOString(), windowEnd: new Date(window.end).toISOString(), competitions };
}

export async function handleFootballRequest(request: Request): Promise<Response> {
  const headers = { 'Cache-Control': 'no-store' };
  if (request.method !== 'GET') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
  if (new URL(request.url).pathname === '/api/football/teams') return handleFootballTeamsRequest();
  if (new URL(request.url).pathname === '/api/football/standings') return handleFootballStandingsRequest(request);
  if (new URL(request.url).pathname === '/api/football/players') return handleFootballPlayersRequest(request);
  if (new URL(request.url).pathname !== '/api/football') return Response.json({ error: 'Unknown football resource.' }, { status: 404, headers });
  if (!footballPending) footballPending = footballLoadSnapshot().finally(() => { footballPending = undefined; });
  const snapshot = await footballPending;
  if (snapshot.competitions.every(competition => !competition.fetchedAt)) {
    const retryAt = Math.min(...snapshot.competitions.map(item => Date.parse(item.retryAt ?? '')).filter(Number.isFinite));
    return Response.json({ error: 'Football schedules are temporarily unavailable. Please try Refresh again later.' }, { status: 502, headers: { ...headers, 'Retry-After': String(Number.isFinite(retryAt) ? Math.max(60, Math.ceil((retryAt - Date.now()) / 1000)) : 60) } });
  }
  return Response.json(snapshot, { headers });
}
