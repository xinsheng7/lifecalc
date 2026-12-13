import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeNbaRecentGames } from '../../src/server/nbaRecentGames';
import { handleNbaPlayersRequest } from '../../src/server/nbaPlayers';
import { nbaRecentMatchup, nbaRecentPointsLabel, nbaTeamResult } from '../../src/utils/nbaRecentGames';

const event = (id: string, date: string, completed = true) => ({ id, date, seasonType: { type: 2 }, competitions: [{ status: { type: { state: completed ? 'post' : 'pre', completed } }, competitors: [{ id: '20', homeAway: 'home', team: { abbreviation: 'PHI' }, score: { displayValue: '110' } }, { id: '5', homeAway: 'away', team: { abbreviation: 'CLE', displayName: 'Cleveland Cavaliers' }, score: { displayValue: '100' } }] }] });
const schedule = { team: { id: '20' }, season: { year: 2027 }, events: [event('1', '2026-10-20T23:00:00Z'), event('2', '2026-10-22T23:00:00Z'), event('3', '2026-10-24T23:00:00Z'), event('4', '2026-10-26T23:00:00Z'), event('5', '2026-10-28T23:00:00Z'), event('6', '2026-10-30T23:00:00Z'), event('7', '2026-11-02T23:00:00Z', false)] };
const log = { filters: [{ name: 'season', value: '2027' }], labels: ['MIN', 'PTS'], seasonTypes: [{ displayName: '2026-27 Regular Season', categories: [{ events: [{ eventId: '2', stats: ['30', '0'] }, { eventId: '3', stats: ['30', '14'] }, { eventId: '4', stats: ['DNP', ''] }, { eventId: '6', stats: ['32', '28'] }] }] }, { displayName: '2026-27 Preseason', categories: [{ events: [{ eventId: '5', stats: ['30', '40'] }] }] }] };

describe('NBA recent team games', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('matches the last five completed team games, preserves zero points, DNP and unknown, and excludes preseason', () => {
    const result = normalizeNbaRecentGames(schedule, log, '20', 2027, 0);
    expect(result?.games.map(game => [game.id, game.status, game.points])).toEqual([['2', 'played', 0], ['3', 'played', 14], ['4', 'dnp', undefined], ['5', 'unknown', undefined], ['6', 'played', 28]]);
    expect(result?.games[4]).toMatchObject({ matchup: 'vs CLE', score: '110–100', result: 'W' });
    const loss = { ...event('8', '2026-10-31T23:00:00Z'), competitions: [{ status: { type: { state: 'post', completed: true } }, competitors: [{ id: '20', homeAway: 'away', team: { abbreviation: 'PHI' }, score: { displayValue: '98' } }, { id: '18', homeAway: 'home', team: { abbreviation: 'NY', displayName: 'New York Knicks' }, score: { displayValue: '110' } }] }] };
    expect(normalizeNbaRecentGames({ ...schedule, events: [...schedule.events, loss] }, log, '20', 2027, 0)?.games.at(-1)).toMatchObject({ opponent: 'New York Knicks', matchup: '@ NY', score: '98–110', result: 'L' });
    const missingScore = { ...loss, competitions: [{ ...loss.competitions[0], competitors: [{ ...loss.competitions[0].competitors[0], score: { displayValue: '' } }, loss.competitions[0].competitors[1]] }] };
    expect(normalizeNbaRecentGames({ ...schedule, events: [...schedule.events, missingScore] }, log, '20', 2027, 0)?.games.at(-1)?.result).toBeUndefined();
  });
  it('does not infer DNP if the log is unavailable or belongs to another season', () => {
    const absent = normalizeNbaRecentGames(schedule, undefined, '20', 2027, 0);
    expect(absent?.games.every(game => game.status === 'unknown')).toBe(true);
    expect(absent?.warning).toBeTruthy();
    const wrongYear = normalizeNbaRecentGames(schedule, { ...log, filters: [{ name: 'season', value: '2026' }] }, '20', 2027, 0);
    expect(wrongYear?.games.every(game => game.status === 'unknown')).toBe(true);
  });
  it('derives team W/L from the game score, never from player points', () => {
    expect(nbaTeamResult('98–93', 'W')).toBe('W');
    expect(nbaTeamResult('98–110')).toBe('L');
    expect(nbaTeamResult('100-100')).toBeUndefined();
    expect(nbaTeamResult('–110')).toBeUndefined();
    expect(nbaRecentMatchup({ matchup: '@ NY', opponent: 'New York Knicks' })).toBe('@ New York Knicks');
    expect(nbaRecentPointsLabel({ id: '1', date: '2026-10-31T00:00:00Z', opponent: 'Knicks', matchup: 'vs NY', status: 'played', points: 20 })).toBe('20 PTS');
    expect(nbaRecentPointsLabel({ id: '1', date: '2026-10-31T00:00:00Z', opponent: 'Knicks', matchup: 'vs NY', status: 'dnp' })).toBe('Did not play');
  });
  it('rejects a mismatched team or season and tolerates fewer than five games', () => {
    expect(normalizeNbaRecentGames(schedule, log, '9', 2027)).toBeUndefined();
    expect(normalizeNbaRecentGames(schedule, log, '20', 2026)).toBeUndefined();
    expect(normalizeNbaRecentGames({ ...schedule, events: schedule.events.slice(0, 2) }, log, '20', 2027)?.games).toHaveLength(2);
  });
  it('serves recent games separately and reuses the successful cache', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      const payload = url.includes('/gamelog?') ? log : url.includes('/schedule?') ? schedule : { athlete: { id: '987654', team: { id: '20' } }, season: { year: 2027 }, league: { slug: 'nba' } };
      return Response.json(payload);
    });
    vi.stubGlobal('fetch', fetchMock);
    const request = () => new Request('http://localhost/api/nba/players?id=987654&recent=1');
    const first = await handleNbaPlayersRequest(request());
    expect(first.status).toBe(200);
    expect((await first.json()).recent.games[4]).toMatchObject({ points: 28, status: 'played' });
    const second = await handleNbaPlayersRequest(request());
    expect((await second.json()).cached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
