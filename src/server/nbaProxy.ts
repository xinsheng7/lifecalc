import { NBA_TEAM_DIRECTORY as NBA_TEAMS } from '../data/nbaTeamDirectory.ts';
import { nbaMonthWindow, nbaRefreshMs, nbaSafeLogo, nbaSafeUrl, nbaWindow } from '../utils/nba.ts';
import type { NbaGame, NbaLeaderStat, NbaPlayerLeader, NbaSnapshot, NbaTeam, NbaTeamLeaders, NbaSeasonInfo, NbaSeasonType, NbaTeamStats, NbaPeriodScore } from '../types/nba.ts';
import { fetchFootballProvider, FootballProviderError } from './footballProvider.ts';

type NbaObject = Record<string, unknown>;
function nbaObject(value: unknown): NbaObject { return value && typeof value === 'object' ? value as NbaObject : {}; }
function nbaText(value: unknown) { return typeof value === 'string' && value.trim() ? value.trim() : undefined; }
function nbaNumber(value: unknown) {
  const parsed = typeof value === 'number' || typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}
function nbaPhase(value: unknown): NbaSeasonType {
  return Number(value) === 1 ? 'preseason' : Number(value) === 2 ? 'regular' : Number(value) === 3 ? 'playoffs' : 'unknown';
}
function normalizeNbaCup(competition: NbaObject, event: NbaObject): string | undefined {
  const notes = Array.isArray(competition.notes) ? competition.notes : [];
  const match = (value: unknown) => {
    const text = nbaText(value);
    return text && text.length <= 160 && /\bNBA Cup\b/i.test(text) ? text : undefined;
  };
  const fromNotes = notes.map(note => match(nbaObject(note).headline)).find(Boolean);
  if (fromNotes) return fromNotes;
  const fromGameNote = match(event.gameNote);
  if (fromGameNote) return fromGameNote;
  return nbaText(nbaObject(competition.type).abbreviation) === 'CC' ? 'NBA Cup Championship' : undefined;
}
function normalizeNbaPeriods(value: unknown, score?: number, final = false): NbaPeriodScore[] {
  if (!Array.isArray(value) || value.length > 20) return [];
  const periods = value.map((item, index) => ({ period: Number(nbaObject(item).period ?? index + 1), score: nbaNumber(nbaObject(item).value ?? nbaObject(item).displayValue) }));
  if (periods.some((item, index) => item.period !== index + 1 || item.score === undefined || !Number.isInteger(item.score)) || final && periods.length > 0 && (periods.length < 4 || periods.reduce((sum, item) => sum + (item.score ?? 0), 0) !== score)) return [];
  return periods as NbaPeriodScore[];
}
function normalizeNbaStatistics(value: unknown): NbaTeamStats {
  const stats = Array.isArray(value) ? value : [];
  const read = (names: string[], percentage = false) => {
    const entry = nbaObject(names.map(name => stats.find(item => nbaObject(item).name === name)).find(Boolean));
    const amount = nbaNumber(entry.displayValue ?? entry.value);
    return amount !== undefined && (percentage ? amount <= 100 : Number.isInteger(amount)) ? amount : undefined;
  };
  return { fieldGoalPct: read(['fieldGoalPct'], true), threePointPct: read(['threePointFieldGoalPct', 'threePointPct'], true), rebounds: read(['rebounds', 'totalRebounds']), turnovers: read(['totalTurnovers', 'turnovers']) };
}
function normalizeNbaSeason(value: unknown): NbaSeasonInfo | undefined {
  const season = nbaObject(value), name = nbaText(season.displayName), start = nbaText(season.startDate), end = nbaText(season.endDate);
  const length = Date.parse(end ?? '') - Date.parse(start ?? '');
  return name && start && end && length > 0 && length < 370 * 86_400_000 ? { name, start, end } : undefined;
}

function normalizeNbaLeaders(value: unknown, teamId: string): NbaTeamLeaders {
  const categories = Array.isArray(value) ? value : [];
  const read = (stat: NbaLeaderStat): NbaPlayerLeader[] => {
    const group = nbaObject(categories.find(category => nbaObject(category).name === stat));
    if (!Array.isArray(group.leaders) || !group.leaders.length) return [];
    const players = group.leaders.map(value => {
      const leader = nbaObject(value), athlete = nbaObject(leader.athlete);
      const id = nbaText(athlete.id), name = nbaText(athlete.fullName) ?? nbaText(athlete.displayName);
      const reportedTeam = nbaText(nbaObject(leader.team).id) ?? nbaText(nbaObject(athlete.team).id);
      const amount = typeof leader.value === 'number' || typeof leader.value === 'string' && leader.value.trim() ? Number(leader.value) : NaN;
      return id && name && Number.isInteger(amount) && amount >= 0 && (!reportedTeam || reportedTeam === teamId) ? { id, name, value: amount } : undefined;
    });
    // An incomplete category cannot establish who had the highest total.
    if (players.some(player => !player)) return [];
    const validated = players as NbaPlayerLeader[];
    const highest = Math.max(...validated.map(player => player.value));
    return [...new Map(validated.filter(player => player.value === highest).map(player => [player.id, player])).values()];
  };
  return { points: read('points'), rebounds: read('rebounds'), assists: read('assists') };
}

export function normalizeNbaScoreboard(value: unknown): NbaGame[] {
  const data = nbaObject(value);
  const leagues = Array.isArray(data.leagues) ? data.leagues : [];
  if (!leagues.some(league => nbaObject(league).id === '46' && nbaObject(league).abbreviation === 'NBA') || !Array.isArray(data.events) || data.events.length >= 1000) throw new Error('ESPN returned an incomplete NBA schedule.');
  const season = nbaText(nbaObject(nbaObject(leagues[0]).season).displayName);
  const games = data.events.map((value): NbaGame => {
    const event = nbaObject(value), competitions = event.competitions;
    const competition = nbaObject(Array.isArray(competitions) ? competitions[0] : undefined);
    const status = nbaObject(competition.status ?? event.status), type = nbaObject(status.type);
    const id = nbaText(event.id), date = nbaText(event.date), code = nbaText(type.name);
    if (!id || !date || !Number.isFinite(Date.parse(date)) || !code || !['pre', 'in', 'post'].includes(String(type.state)) || typeof type.completed !== 'boolean' || !Array.isArray(competition.competitors) || competition.competitors.length !== 2) throw new Error('ESPN returned an invalid NBA game.');
    const interrupted = /POSTPONED|CANCELED|CANCELLED|SUSPENDED|DELAYED/.test(code);
    const state: NbaGame['state'] = interrupted ? 'off' : type.completed ? 'post' : type.state === 'post' ? 'off' : type.state as 'pre' | 'in';
    const readSide = (side: string): NbaTeam => {
      const entry = nbaObject((competition.competitors as unknown[]).find(item => nbaObject(item).homeAway === side));
      const team = nbaObject(entry.team), teamId = nbaText(team.id), name = nbaText(team.displayName), abbreviation = nbaText(team.abbreviation);
      const rawScore = typeof entry.score === 'object' ? nbaObject(entry.score).value : entry.score;
      const score = rawScore !== undefined && rawScore !== null && rawScore !== '' ? Number(rawScore) : NaN;
      if (!teamId || !name || !abbreviation || ['in', 'post'].includes(state) && (!Number.isInteger(score) || score < 0)) throw new Error('ESPN returned incomplete NBA team or score data.');
      const records = Array.isArray(entry.records) ? entry.records : [];
      const overall = nbaText(nbaObject(records.find(value => nbaObject(value).name === 'overall' && nbaObject(value).type === 'total')).summary);
      const record = overall && /^\d+-\d+$/.test(overall) ? overall : undefined;
      return { id: teamId, name, abbreviation, logo: nbaSafeLogo(team.logo), ...(['in', 'post'].includes(state) ? { score, winner: entry.winner === true, periods: normalizeNbaPeriods(entry.linescores, score, state === 'post'), statistics: normalizeNbaStatistics(entry.statistics) } : {}), ...(state === 'post' ? { record, leaders: normalizeNbaLeaders(entry.leaders, teamId) } : {}) };
    };
    const home = readSide('home'), away = readSide('away');
    if (home.id === away.id) throw new Error('ESPN returned invalid NBA opponents.');
    const links = Array.isArray(event.links) ? event.links : [];
    const year = Number(nbaObject(event.season).year);
    const eventSeason = Number.isInteger(year) && year > 1946 && year < 2200 ? `${year - 1}-${String(year).slice(-2)}` : season;
    const nbaCup = normalizeNbaCup(competition, event);
    return { id, date, home, away, state, statusCode: code, status: nbaText(type.shortDetail) ?? nbaText(type.description) ?? code, timeConfirmed: competition.timeValid === true, venue: nbaText(nbaObject(competition.venue).fullName), season: eventSeason, seasonType: nbaPhase(nbaObject(event.season).type), ...(nbaCup ? { nbaCup } : {}), url: links.map(link => nbaSafeUrl(nbaObject(link).href)).find(Boolean) };
  });
  return games.filter(game => NBA_TEAMS.some(team => team.id === game.home.id || team.id === game.away.id));
}

// Summary player rows are scoped to their game-time team, never to today's roster.
export function normalizeNbaSummary(value: unknown, expectedId: string): NbaGame {
  const data = nbaObject(value), header = nbaObject(data.header), boxscore = nbaObject(data.boxscore);
  if (header.id !== expectedId) throw new Error('The box score belongs to a different game.');
  const games = normalizeNbaScoreboard({ leagues: [header.league], events: [{ ...header, date: nbaObject(Array.isArray(header.competitions) ? header.competitions[0] : undefined).date }] });
  if (games.length !== 1) throw new Error('The box score does not include a followed team.');
  const game = games[0];
  for (const team of [game.home, game.away]) {
    const teams = Array.isArray(boxscore.teams) ? boxscore.teams : [];
    const statistics = nbaObject(teams.find(item => String(nbaObject(nbaObject(item).team).id) === team.id)).statistics;
    team.statistics = normalizeNbaStatistics(statistics);
    if (game.state !== 'post') continue;
    const playerTeams = Array.isArray(boxscore.players) ? boxscore.players : [];
    const playerTeam = nbaObject(playerTeams.find(item => String(nbaObject(nbaObject(item).team).id) === team.id));
    const groups = Array.isArray(playerTeam.statistics) ? playerTeam.statistics : [];
    const group = nbaObject(groups.find(item => Array.isArray(nbaObject(item).keys) && (nbaObject(item).keys as unknown[]).includes('points')));
    const keys = Array.isArray(group.keys) ? group.keys : [];
    const rows = Array.isArray(group.athletes) ? group.athletes.filter(item => nbaObject(item).didNotPlay !== true) : [];
    const leaders = {} as NbaTeamLeaders;
    for (const stat of ['points', 'rebounds', 'assists'] as const) {
      const index = keys.indexOf(stat);
      const players = rows.map(item => {
        const row = nbaObject(item), athlete = nbaObject(row.athlete), amount = index >= 0 && Array.isArray(row.stats) ? nbaNumber(row.stats[index]) : undefined;
        const id = nbaText(athlete.id), name = nbaText(athlete.fullName) ?? nbaText(athlete.displayName);
        return id && name && amount !== undefined && Number.isInteger(amount) ? { id, name, value: amount } : undefined;
      });
      const maximum = Math.max(...players.map(player => player?.value ?? -1));
      leaders[stat] = players.length && players.every(Boolean) ? [...new Map((players as NbaPlayerLeader[]).filter(player => player.value === maximum).map(player => [player.id, player])).values()] : [];
    }
    team.leaders = leaders;
  }
  return game;
}

interface NbaMonth { games: NbaGame[]; fetchedAt: number; refreshAt: number; seasonInfo?: NbaSeasonInfo; currentPhase: NbaSeasonType; }
export function createNbaService(provider: (url: string) => Promise<Response> = fetchFootballProvider, clock: () => number = Date.now) {
  const months = new Map<string, NbaMonth>(), pending = new Map<string, Promise<NbaMonth>>();
  const details = new Map<string, NbaSnapshot>(), detailPending = new Map<string, Promise<NbaSnapshot>>();
  let retryAt = 0;
  const loadMonth = (month: string): Promise<NbaMonth> => {
    const now = clock(), saved = months.get(month);
    if (saved && saved.refreshAt > now) return Promise.resolve(saved);
    const active = pending.get(month); if (active) return active;
    const task = (async () => {
      const response = await provider(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${month}&limit=1000`);
      if (!response.ok) {
        const value = response.headers.get('retry-after');
        const retry = value && /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value ?? '') - clock();
        if (response.status === 429 || response.status === 503) retryAt = clock() + Math.max(60_000, Number.isFinite(retry) ? retry : 60_000);
        throw new Error(`ESPN returned HTTP ${response.status}.`);
      }
      const raw = await response.json();
      const games = normalizeNbaScoreboard(raw);
      const rawLeagues = nbaObject(raw).leagues;
      const league = nbaObject(Array.isArray(rawLeagues) ? rawLeagues.find(value => nbaObject(value).id === '46' && nbaObject(value).abbreviation === 'NBA') : undefined);
      const seasonInfo = normalizeNbaSeason(league.season);
      const seasonType = nbaObject(league.season).type, phase = nbaObject(seasonType);
      const currentPhase = nbaPhase(phase.type ?? phase.id ?? seasonType);
      // A previously published game disappearing is not a reported cancellation.
      if (saved?.games.some(game => !games.some(current => current.id === game.id))) throw new Error('ESPN omitted previously reported games. Keeping the last complete schedule.');
      const responseDate = Date.parse(response.headers.get('date') ?? ''), age = Number(response.headers.get('age') ?? 0);
      const retrieved = clock(), fetchedAt = Math.min(retrieved, Number.isFinite(responseDate) ? responseDate : retrieved) - (Number.isFinite(age) && age > 0 ? age * 1000 : 0);
      const result = { games, fetchedAt, refreshAt: fetchedAt + nbaRefreshMs(games, retrieved), seasonInfo, currentPhase };
      months.set(month, result);
      for (const key of months.keys()) if (months.size > 18 && key !== month) months.delete(key);
      return result;
    })().finally(() => pending.delete(month));
    pending.set(month, task); return task;
  };
  const loadMonths = async (list: string[], concurrency = 3): Promise<NbaMonth[]> => {
    const results = new Array<NbaMonth>(list.length);
    let next = 0;
    const worker = async () => {
      while (next < list.length) {
        const index = next++;
        results[index] = await loadMonth(list[index]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
    return results;
  };
  return async (request: Request): Promise<Response> => {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const url = new URL(request.url);
    if (!['/api/nba', '/api/nba/game'].includes(url.pathname)) return new Response('Not found', { status: 404 });
    if (request.method !== 'GET') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { ...headers, Allow: 'GET' } });
    const now = clock();
    if (url.pathname === '/api/nba/game') {
      const id = url.searchParams.get('id') ?? '';
      if (!/^\d{1,15}$/.test(id)) return new Response(JSON.stringify({ error: 'Invalid NBA game ID.' }), { status: 400, headers });
      try {
        const saved = details.get(id);
        if (saved && Date.parse(saved.refreshAt) > now) return Response.json(saved, { headers });
        if (now < retryAt) throw new Error('Box score refresh is temporarily unavailable.');
        let task = detailPending.get(id);
        if (!task) {
          task = (async () => {
            const response = await provider(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${id}`);
            if (!response.ok) throw new Error(`Box score returned HTTP ${response.status}.`);
            const game = normalizeNbaSummary(await response.json(), id);
            const responseDate = Date.parse(response.headers.get('date') ?? ''), age = Number(response.headers.get('age') ?? 0);
            const fetched = Math.min(clock(), Number.isFinite(responseDate) ? responseDate : clock()) - (Number.isFinite(age) && age > 0 ? age * 1000 : 0);
            const result: NbaSnapshot = { version: 1, teamCoverage: 'league', source: 'ESPN', fetchedAt: new Date(fetched).toISOString(), refreshAt: new Date(fetched + nbaRefreshMs([game], clock())).toISOString(), windowStart: game.date, windowEnd: new Date(Date.parse(game.date) + 1).toISOString(), games: [game], cached: fetched < now - 1000 };
            details.set(id, result);
            for (const key of details.keys()) if (details.size > 40 && key !== id) details.delete(key);
            return result;
          })().finally(() => detailPending.delete(id));
          detailPending.set(id, task);
        }
        return Response.json(await task, { headers });
      } catch (error) {
        if (error instanceof FootballProviderError && error.retryMs) retryAt = Math.max(retryAt, clock() + error.retryMs);
        const message = error instanceof Error ? error.message : 'Box score unavailable.';
        const saved = details.get(id);
        return Response.json(saved ? { ...saved, cached: true, warning: message } : { error: message }, { status: saved ? 200 : 502, headers });
      }
    }
    const coverage = url.searchParams.get('range') === 'season' ? 'season' : '30';
    const currentMonth = nbaMonthWindow(now, now + 1).months[0];
    let window = nbaWindow(now, 30), seasonInfo: NbaSeasonInfo | undefined;
    let warning: string | undefined, values: NbaMonth[];
    try {
      if (now < retryAt) throw new Error('ESPN is temporarily unavailable. Please retry after the cooldown.');
      if (coverage === 'season') {
        const month = await loadMonth(currentMonth);
        seasonInfo = month.seasonInfo;
        if (!seasonInfo) throw new Error('ESPN has not supplied season boundaries. Try the 30-day range.');
        window = nbaMonthWindow(Date.parse(seasonInfo.start), Date.parse(seasonInfo.end) + 1);
      }
      values = await loadMonths(window.months);
    } catch (error) {
      if (error instanceof FootballProviderError && error.retryMs) retryAt = Math.max(retryAt, clock() + error.retryMs);
      retryAt = Math.max(retryAt, clock() + 60_000);
      warning = error instanceof Error ? error.message : 'NBA data is temporarily unavailable.';
      if (coverage === 'season' && !seasonInfo) return Response.json({ error: warning }, { status: 502, headers: { ...headers, 'Retry-After': '60' } });
      const saved = window.months.map(month => months.get(month));
      if (saved.some(value => !value)) return new Response(JSON.stringify({ error: warning }), { status: 502, headers: { ...headers, 'Retry-After': String(Math.max(1, Math.ceil((retryAt - clock()) / 1000))) } });
      values = saved as NbaMonth[];
    }
    const fetchedAt = Math.min(...values.map(value => value.fetchedAt));
    const games = [...new Map(values.flatMap(value => value.games).map(game => [game.id, game])).values()].filter(game => Date.parse(game.date) >= window.start && Date.parse(game.date) < window.end).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    seasonInfo ??= values.map(value => value.seasonInfo).find(value => value && Date.parse(value.start) <= now && Date.parse(value.end) >= now);
    // Historical and future months may report another phase. Use today's month only.
    const currentPhase = months.get(currentMonth)?.currentPhase ?? 'unknown';
    const snapshot: NbaSnapshot = { version: 1, source: 'ESPN', fetchedAt: new Date(fetchedAt).toISOString(), refreshAt: new Date(Math.min(...values.map(value => value.refreshAt))).toISOString(), windowStart: new Date(window.start).toISOString(), windowEnd: new Date(window.end).toISOString(), games, cached: !!warning || fetchedAt < now - 1000, warning, seasonInfo, currentPhase, coverage };
    return new Response(JSON.stringify(snapshot), { headers: { ...headers, ...(warning ? { 'Retry-After': String(Math.max(1, Math.ceil((retryAt - clock()) / 1000))) } : {}) } });
  };
}
export const handleNbaRequest = createNbaService();
