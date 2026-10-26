import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeFootballStandings, footballStandingForms, footballStandingsRounds } from '../../src/server/footballStandings';
import { footballTableLegend, isFootballTable, visibleFootballStandings } from '../../src/utils/footballStandings';
import type { FootballMatch } from '../../src/types/football';

const season = { year: 2026, displayName: '2026–27', startDate: '2026-07-01T00:00Z', endDate: '2027-07-01T00:00Z' };
const entry = (rank: number, id = String(rank), description?: string) => ({ team: { id, displayName: `Team ${id}`, shortDisplayName: `T${id}` }, note: { description }, stats: Object.entries({ rank, gamesPlayed: 6, wins: 3, ties: 2, losses: 1, pointDifferential: 5, points: 11 }).map(([name, value]) => ({ name, value })) });
const raw = (size = 20) => ({ season, children: [{ standings: { entries: Array.from({ length: size }, (_, index) => entry(index + 1, undefined, index < 4 ? 'Champions League' : index === 4 ? 'Europa League' : index >= size - 3 ? 'Relegation' : undefined)) } }] });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); });

describe('Football standings', () => {
  it('validates provider stats, retains short names and uses reported domestic zones', () => {
    const rows = normalizeFootballStandings(raw(), 'eng.1');
    expect(rows).toHaveLength(20);
    expect(rows[0]).toMatchObject({ shortName: 'T1', played: 6, points: 11, goalDifference: 5, zone: 'champions' });
    expect(footballTableLegend(rows).map(group => group.text)).toEqual(['1–4: Champions League', '5: Europa League', '18–20: Relegated']);
    const bad = raw(); bad.children[0].standings.entries[0].stats.pop();
    expect(() => normalizeFootballStandings(bad, 'eng.1')).toThrow();
    const duplicate = raw(); duplicate.children[0].standings.entries[1].team.id = '1';
    expect(() => normalizeFootballStandings(duplicate, 'eng.1')).toThrow();
    expect(normalizeFootballStandings({ season, children: [] }, 'esp.1')).toEqual([]);
  });
  it('shows top six plus favorite teams and immediate neighbours without duplicate rows', () => {
    const rows = normalizeFootballStandings(raw(), 'eng.1');
    expect(visibleFootballStandings(rows, new Set(['6', '15', '20']), false).map(row => row.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 14, 15, 16, 19, 20]);
    expect(visibleFootballStandings(rows, new Set(), true)).toHaveLength(20);
    const ucl = normalizeFootballStandings(raw(36), 'uefa.champions');
    expect(footballTableLegend(ucl).map(group => group.text)).toEqual(['1–8: Round of 16', '9–24: Playoffs', '25–36: Eliminated']);
  });
  it('derives form in chronological order, ignoring scheduled and unverified games', () => {
    const rows = normalizeFootballStandings(raw(), 'eng.1');
    const games: FootballMatch[] = Array.from({ length: 7 }, (_, index) => ({ id: String(index), competition: 'eng.1', date: `2026-10-0${index + 1}T10:00Z`, timeConfirmed: true, verification: 'reported', state: 'post', status: 'Finished', home: { id: '1', name: 'Team 1', score: String(index % 3) }, away: { id: '2', name: 'Team 2', score: '1' } }));
    games.push({ ...games[0], id: 'unverified', date: '2026-10-09T10:00Z', verification: 'unverified' });
    games.push({ ...games[0], id: 'pre', date: '2026-10-10T10:00Z', state: 'pre' });
    expect(footballStandingForms(rows, games.reverse())[0].form).toEqual(['W', 'L', 'D', 'W', 'L']);
  });
  it('combines two legs by team ID despite swapped home/away, with honest TBD future rounds', () => {
    const leg = (id: string, a: string, b: string, scoreA: string, scoreB: string, completed = false) => ({ id, date: `2027-02-${id}T20:00Z`, competitions: [{ series: { title: 'Knockout Round Playoffs', completed, competitors: [{ id: '1', winner: true }, { id: '2', winner: false }] }, status: { type: { name: 'STATUS_FULL_TIME', state: 'post', completed: true } }, competitors: [{ homeAway: 'home', team: { id: a, displayName: `Team ${a}` }, score: scoreA }, { homeAway: 'away', team: { id: b, displayName: `Team ${b}` }, score: scoreB }] }] });
    const result = footballStandingsRounds([leg('17', '1', '2', '2', '0'), leg('24', '2', '1', '1', '1', true)], 'uefa.champions', Date.parse('2027-02-25'));
    expect(result).toMatchObject({ knockoutStarted: true, currentRound: 'playoffs' });
    expect(result.rounds.map(round => round.ties.length)).toEqual([8, 8, 4, 2, 1]);
    expect(result.rounds[0].ties[0].teams.map(team => [team.team?.id, team.score, team.winner])).toEqual([['1', '3', true], ['2', '1', false]]);
    expect(result.rounds[1].ties[0].teams).toEqual([{ shortName: 'TBD' }, { shortName: 'TBD' }]);
    expect(footballStandingsRounds([], 'uefa.champions', Date.now()).knockoutStarted).toBe(false);
    const live = leg('17', '1', '2', '1', '0');
    live.competitions[0].status.type = { name: 'STATUS_IN_PROGRESS', state: 'in', completed: false };
    const current = footballStandingsRounds([live], 'uefa.champions', Date.parse('2027-02-17T20:30Z'));
    expect(current.rounds[0].ties[0]).toMatchObject({ label: 'Live score', teams: [{ score: '1' }, { score: '0' }] });
  });
  it('loads both calendar years, filters the season, caches, and retains the timestamp on failure', async () => {
    vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-12T07:40Z'));
    let fail = false;
    const fetcher = vi.fn(async (url: string) => {
      if (fail) return new Response('{}', { status: 500 });
      if (url.includes('/standings')) return Response.json(raw(36));
      return Response.json({ events: [], leagues: [{ calendar: [{ entries: [{ label: 'Knockout Round Playoffs', detail: 'Feb 15-Mar 7' }] }] }] });
    });
    vi.stubGlobal('fetch', fetcher);
    const { handleFootballStandingsRequest } = await import('../../src/server/footballStandings');
    const request = () => handleFootballStandingsRequest(new Request('https://example.com/api/football/standings?league=uefa.champions'));
    const first = await (await request()).json();
    expect(first.knockoutMonth).toBe('February');
    expect(first.rows).toHaveLength(36);
    expect(isFootballTable(first, 'uefa.champions')).toBe(true);
    await request(); expect(fetcher).toHaveBeenCalledTimes(3);
    fail = true; vi.setSystemTime(new Date('2026-10-12T08:00Z'));
    const fallback = await (await request()).json();
    expect(fallback.fetchedAt).toBe(first.fetchedAt);
    expect(fallback.rows).toHaveLength(36);
    expect(fallback.error).toContain("Couldn't update");
    expect((await handleFootballStandingsRequest(new Request('https://example.com/api/football/standings?league=invalid'))).status).toBe(400);
  });
  it('rejects invalid browser payloads instead of rendering corrupt table rows', () => {
    const table = { source: 'ESPN', competition: 'eng.1', fetchedAt: '2026-10-12T07:40Z', season: '2026–27', rows: normalizeFootballStandings(raw(), 'eng.1'), matches: [], rounds: [], knockoutStarted: false };
    expect(isFootballTable(table, 'eng.1')).toBe(true);
    expect(isFootballTable({ ...table, rows: [{ ...table.rows[0], points: '11' }] }, 'eng.1')).toBe(false);
    expect(isFootballTable(table, 'esp.1')).toBe(false);
  });
});
