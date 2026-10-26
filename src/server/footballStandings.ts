import { FOOTBALL_COMPETITIONS } from '../data/footballCompetitions.ts';
import { fetchFootballProvider, FootballProviderError } from './footballProvider.ts';
import { normalizeFootballEvent } from './footballProxy.ts';
import type { FootballClub, FootballMatch } from '../types/football.ts';
import type { FootballForm, FootballKnockoutRound, FootballKnockoutTie, FootballStanding, FootballStandingsSnapshot, FootballZone } from '../types/footballStandings.ts';

interface TableTeam { id?: string; displayName?: string; shortDisplayName?: string; logo?: string; logos?: { href?: string }[] }
interface TableEntry { team?: TableTeam; stats?: { name?: string; value?: number }[]; note?: { description?: string } }
interface TableGroup { name?: string; standings?: { entries?: TableEntry[] }; children?: TableGroup[] }
interface TableResponse extends TableGroup { season?: { year?: number; displayName?: string; startDate?: string; endDate?: string } }
interface TableEvent {
  id?: string; date?: string; season?: { year?: number };
  competitions?: { timeValid?: boolean; competitors?: { homeAway?: string; score?: string; shootoutScore?: string; winner?: boolean; team?: TableTeam }[];
    status?: { type?: { name?: string; state?: string; completed?: boolean } }; leg?: { value?: number };
    series?: { title?: string; completed?: boolean; competitors?: { id?: string; winner?: boolean }[] }; altGameNote?: string }[];
}
interface TableBoard { events?: TableEvent[]; leagues?: { calendar?: { entries?: { label?: string; detail?: string }[] }[] }[] }

function tableClub(team: TableTeam | undefined, competition: string): FootballClub | undefined {
  if (!team || typeof team.id !== 'string' || !/^\d+$/.test(team.id) || !team.displayName?.trim() || /^(TBD|TBC)$/i.test(team.displayName)) return;
  const logo = team.logo ?? team.logos?.[0]?.href;
  return { id: team.id, name: team.displayName.trim(), competitions: [competition],
    logo: typeof logo === 'string' && /^https:\/\/a\.espncdn\.com\//.test(logo) ? logo : undefined };
}
function tableEntries(group: TableGroup): TableEntry[] {
  // Prefer the overall / league-phase table rather than combining separate groups.
  return group.standings?.entries ?? group.children?.flatMap(tableEntries) ?? [];
}
function tableZone(description: string | undefined): { zone?: FootballZone; zoneLabel?: string } {
  if (!description) return {};
  if (/relegat/i.test(description)) return { zone: 'relegation', zoneLabel: 'Relegated' };
  if (/conference/i.test(description)) return { zone: 'conference', zoneLabel: 'Conference League' };
  if (/europa/i.test(description)) return { zone: 'europa', zoneLabel: 'Europa League' };
  if (/champions/i.test(description)) return { zone: 'champions', zoneLabel: 'Champions League' };
  return {};
}
export function normalizeFootballStandings(input: TableResponse, competition: string): FootballStanding[] {
  const entries = tableEntries(input);
  if (!entries.length) return [];
  const rows = entries.map(entry => {
    const team = tableClub(entry.team, competition);
    const stat = (name: string) => entry.stats?.find(item => item.name === name)?.value;
    const values = ['rank', 'gamesPlayed', 'wins', 'ties', 'losses', 'pointDifferential', 'points'].map(stat);
    if (!team || values.some(value => !Number.isSafeInteger(value))) throw new Error('Incomplete table');
    const [position, played, won, drawn, lost, goalDifference, points] = values as number[];
    if (position < 1 || played < 0 || won < 0 || drawn < 0 || lost < 0 || played !== won + drawn + lost) throw new Error('Invalid table');
    const zone = competition === 'uefa.champions' && entries.length === 36
      ? position <= 8 ? { zone: 'champions' as const, zoneLabel: 'Round of 16' } : position <= 24 ? { zone: 'playoffs' as const, zoneLabel: 'Playoffs' } : { zone: 'eliminated' as const, zoneLabel: 'Eliminated' }
      : tableZone(entry.note?.description);
    return { team, shortName: entry.team?.shortDisplayName?.trim() || team.name, position, played, won, drawn, lost, goalDifference, points, form: [] as FootballForm[], ...zone };
  }).sort((a, b) => a.position - b.position);
  if (new Set(rows.map(row => row.team.id)).size !== rows.length || rows.some((row, index) => row.position !== index + 1)) throw new Error('Invalid ranks');
  return rows;
}

const tableRoundDefinitions = [
  { id: 'playoffs', name: 'Playoffs', pattern: /play.?off/i, size: 8 },
  { id: 'round16', name: 'Round of 16', pattern: /(?:round|rd) of 16/i, size: 8 },
  { id: 'quarter', name: 'Quarter-finals', pattern: /quarter/i, size: 4 },
  { id: 'semi', name: 'Semi-finals', pattern: /semi/i, size: 2 },
  { id: 'final', name: 'Final', pattern: /(?:^|,\s*)final$/i, size: 1 },
];
function tableEventRound(event: TableEvent) {
  const game = event.competitions?.[0];
  return tableRoundDefinitions.find(round => round.pattern.test(game?.series?.title ?? game?.altGameNote ?? ''));
}
export function footballStandingsRounds(events: TableEvent[], competition: string, now: number) {
  const knockout = events.filter(event => !!tableEventRound(event));
  const begun = knockout.filter(event => ['in', 'post'].includes(normalizeFootballEvent(event, competition)?.state ?? ''));
  const current = begun.map(event => tableRoundDefinitions.findIndex(round => round.id === tableEventRound(event)?.id));
  const currentIndex = current.length ? Math.max(...current) : -1;
  const rounds: FootballKnockoutRound[] = tableRoundDefinitions.map(round => {
    const ties = new Map<string, TableEvent[]>();
    for (const event of knockout.filter(item => tableEventRound(item)?.id === round.id)) {
      const ids = event.competitions?.[0]?.competitors?.map(item => item.team?.id).filter(Boolean).sort();
      // Unknown opponents are separate games, never invented rank-based pairings.
      const key = ids?.length === 2 ? ids.join(':') : event.id;
      if (key) ties.set(key, [...(ties.get(key) ?? []), event]);
    }
    const normalized: FootballKnockoutTie[] = [...ties.entries()].map(([id, legs]) => {
      legs.sort((a, b) => Date.parse(a.date ?? '') - Date.parse(b.date ?? ''));
      const first = legs[0].competitions?.[0];
      const participants = [...(first?.competitors ?? [])].sort((a, b) => a.homeAway === b.homeAway ? 0 : a.homeAway === 'home' ? -1 : 1);
      const completed = legs.filter(event => event.competitions?.[0]?.status?.type?.completed === true);
      const scoringLegs = legs.filter(event => ['in', 'post'].includes(normalizeFootballEvent(event, competition)?.state ?? ''));
      const playing = scoringLegs.some(event => event.competitions?.[0]?.status?.type?.state === 'in');
      const deciding = legs.at(-1)?.competitions?.[0];
      const settled = deciding?.series?.completed === true || round.id === 'final' && deciding?.status?.type?.completed === true;
      const shootout = settled && deciding?.competitors?.some(item => item.shootoutScore !== undefined);
      const teams = participants.map(item => {
        const team = tableClub(item.team, competition);
        const scores = scoringLegs.map(leg => leg.competitions?.[0]?.competitors?.find(entry => entry.team?.id === item.team?.id)?.score);
        const valid = scores.length > 0 && scores.every(score => typeof score === 'string' && /^\d+$/.test(score));
        const winner = settled && (deciding?.series?.competitors?.find(entry => entry.id === team?.id)?.winner ?? deciding?.competitors?.find(entry => entry.team?.id === team?.id)?.winner);
        return { team, shortName: item.team?.shortDisplayName || team?.name || 'TBD', score: valid ? String(scores.reduce((sum, score) => sum + Number(score), 0)) : undefined, winner };
      });
      while (teams.length < 2) teams.push({ team: undefined, shortName: 'TBD', score: undefined, winner: undefined });
      const penalties = shootout ? ` · penalties ${deciding?.competitors?.find(item => item.team?.id === teams[0].team?.id)?.shootoutScore}–${deciding?.competitors?.find(item => item.team?.id === teams[1].team?.id)?.shootoutScore}` : '';
      return { id: `${round.id}:${id}`, teams, label: (playing ? completed.length ? 'Live total' : 'Live score' : !completed.length ? 'Not played yet' : round.id === 'final' ? 'Final score' : completed.length > 1 ? 'Total over both legs' : '1st leg score') + penalties };
    });
    while (normalized.length < round.size) normalized.push({ id: `${round.id}:tbd:${normalized.length}`, teams: [{ shortName: 'TBD' }, { shortName: 'TBD' }], label: 'Match not set yet' });
    return { id: round.id, name: round.name, ties: normalized };
  });
  const upcoming = knockout.filter(event => Date.parse(event.date ?? '') > now).sort((a, b) => Date.parse(a.date!) - Date.parse(b.date!))[0];
  return { rounds, knockoutStarted: begun.length > 0, currentRound: currentIndex >= 0 ? tableRoundDefinitions[currentIndex].id : undefined,
    knockoutMonth: upcoming?.date ? new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(upcoming.date)) : undefined };
}

export function footballStandingForms(rows: FootballStanding[], matches: FootballMatch[]) {
  const finished = matches.filter(match => match.state === 'post' && match.verification === 'reported').sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return rows.map(row => ({ ...row, form: finished.filter(match => match.home.id === row.team.id || match.away.id === row.team.id).slice(-5).map(match => {
    const home = Number(match.home.score), away = Number(match.away.score);
    return home === away ? 'D' as const : (match.home.id === row.team.id ? home > away : away > home) ? 'W' as const : 'L' as const;
  }) }));
}
const tableServerCache = new Map<string, { snapshot: FootballStandingsSnapshot; expires: number }>();
const tableServerPending = new Map<string, Promise<FootballStandingsSnapshot>>();
const tableServerFailures = new Map<string, number>();
async function loadFootballTable(competition: string): Promise<FootballStandingsSnapshot> {
  const now = Date.now(), saved = tableServerCache.get(competition);
  if (saved && now < saved.expires) return { ...saved.snapshot, cached: true };
  if (now < (tableServerFailures.get(competition) ?? 0)) {
    if (saved) return { ...saved.snapshot, cached: true, error: "Couldn't update the table. Showing the last saved table." };
    throw new Error('Retry later');
  }
  try {
    const response = await fetchFootballProvider(`https://site.api.espn.com/apis/v2/sports/soccer/${competition}/standings`);
    const raw: TableResponse = await response.json();
    if (!raw || typeof raw !== 'object' || !raw.season || !Number.isInteger(raw.season.year)) throw new Error('Missing season');
    const rows = normalizeFootballStandings(raw, competition);
    const snapshot: FootballStandingsSnapshot = { source: 'ESPN', competition, fetchedAt: new Date(now).toISOString(), season: raw.season.displayName ?? '', rows, matches: [], rounds: [], knockoutStarted: false };
    if (rows.length) {
      try {
        const start = Date.parse(raw.season.startDate ?? ''), end = Date.parse(raw.season.endDate ?? '');
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 370 * 86400_000) throw new Error('Missing season dates');
        const years = [...new Set([new Date(start).getUTCFullYear(), new Date(end - 86400_000).getUTCFullYear()])];
        const boards = await Promise.all(years.map(async year => {
          const board: TableBoard = await (await fetchFootballProvider(`https://site.api.espn.com/apis/site/v2/sports/soccer/${competition}/scoreboard?dates=${year}&limit=1000`)).json();
          if (!Array.isArray(board.events)) throw new Error('Missing fixtures');
          return board;
        }));
        const events = [...new Map(boards.flatMap(board => board.events ?? []).filter(event => Date.parse(event.date ?? '') >= start && Date.parse(event.date ?? '') < end).map(event => [event.id, event])).values()];
        snapshot.matches = events.map(event => normalizeFootballEvent(event, competition)).filter((match): match is FootballMatch => !!match);
        // Champions League form is league-phase form, not qualifying / knockout games.
        const leagueIds = new Set(events.filter(event => !tableEventRound(event) && (competition !== 'uefa.champions' || /league phase/i.test(event.competitions?.[0]?.altGameNote ?? ''))).map(event => `${competition}:${event.id}`));
        snapshot.rows = footballStandingForms(rows, snapshot.matches.filter(match => leagueIds.has(match.id)));
        if (competition === 'uefa.champions') {
          Object.assign(snapshot, footballStandingsRounds(events, competition, now));
          if (!snapshot.knockoutMonth) {
            const detail = boards.flatMap(board => board.leagues?.[0]?.calendar?.flatMap(item => item.entries ?? []) ?? []).find(entry => /play.?off/i.test(entry.label ?? ''))?.detail;
            const month = detail?.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/)?.[1];
            if (month) snapshot.knockoutMonth = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(month), 1)));
          }
        }
      } catch { snapshot.supplementaryUnavailable = true; }
    }
    tableServerCache.set(competition, { snapshot, expires: now + (snapshot.supplementaryUnavailable ? 60_000 : 15 * 60_000) });
    tableServerFailures.delete(competition);
    return snapshot;
  } catch (error) {
    tableServerFailures.set(competition, Date.now() + Math.max(60_000, error instanceof FootballProviderError ? error.retryMs ?? 0 : 0));
    if (saved) return { ...saved.snapshot, cached: true, error: "Couldn't update the table. Showing the last saved table." };
    throw error;
  }
}
export async function handleFootballStandingsRequest(request: Request): Promise<Response> {
  const competition = new URL(request.url).searchParams.get('league') ?? '';
  const headers = { 'Cache-Control': 'no-store' };
  if (!FOOTBALL_COMPETITIONS.some(item => item.id === competition)) return Response.json({ error: 'Unknown league.' }, { status: 400, headers });
  try {
    if (!tableServerPending.has(competition)) tableServerPending.set(competition, loadFootballTable(competition).finally(() => tableServerPending.delete(competition)));
    return Response.json(await tableServerPending.get(competition), { headers });
  } catch { return Response.json({ error: "Couldn't load the table. Try again" }, { status: 502, headers }); }
}
