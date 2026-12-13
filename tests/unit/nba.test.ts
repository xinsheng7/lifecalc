import { describe, expect, it, vi } from 'vitest';
import { createNbaService, normalizeNbaScoreboard, normalizeNbaSummary } from '../../src/server/nbaProxy';
import { nbaDate, nbaGameStatus, nbaIsStale, nbaMytDay, nbaSnapshotValid, nbaTime, nbaWindow } from '../../src/utils/nba';
import type { NbaSnapshot } from '../../src/types/nba';

const now = Date.parse('2026-10-22T02:00:00Z');
function event(id = '1', date = '2026-10-23T01:30Z', state = 'pre', code = 'STATUS_SCHEDULED') {
  return { id, date, competitions: [{ timeValid: true, status: { type: { name: code, state, completed: state === 'post' && code === 'STATUS_FINAL', shortDetail: state === 'in' ? '8:12 - 3rd' : code === 'STATUS_FINAL' ? 'Final' : 'Scheduled' } }, competitors: [{ homeAway: 'home', team: { id: '13', displayName: 'Los Angeles Lakers', abbreviation: 'LAL' }, score: state === 'pre' ? '0' : '112' }, { homeAway: 'away', team: { id: '25', displayName: 'Oklahoma City Thunder', abbreviation: 'OKC' }, score: state === 'pre' ? '0' : '104' }] }] };
}
function board(events = [event()]) { return { leagues: [{ id: '46', abbreviation: 'NBA', season: { displayName: '2026-27' } }], events }; }
function snapshot(): NbaSnapshot { return { version: 1, source: 'ESPN', fetchedAt: new Date(now).toISOString(), refreshAt: new Date(now + 60_000).toISOString(), windowStart: '2026-10-14T16:00Z', windowEnd: '2026-11-21T16:00Z', cached: false, games: normalizeNbaScoreboard(board([event('1', '2026-10-22T01:00Z', 'in', 'STATUS_IN_PROGRESS')])) }; }

describe('NBA Malaysia time and data presentation', () => {
  it('uses the event season and competition instead of the league’s current season type', () => {
    const regular = { ...event('regular'), season: { year: 2027, type: 2 } };
    const preseason = { ...event('preseason'), season: { year: 2027, type: 1 } };
    const playoffs = { ...event('playoffs'), season: { year: 2027, type: 3 } };
    const payload = board([regular, preseason, playoffs]);
    payload.leagues[0].season.displayName = '2025-26';
    const games = normalizeNbaScoreboard(payload);
    expect(games.map(game => game.seasonType)).toEqual(['regular', 'preseason', 'playoffs']);
    expect(games.map(game => game.season)).toEqual(['2026-27', '2026-27', '2026-27']);
    expect(normalizeNbaScoreboard(board())[0].seasonType).toBe('unknown');
  });
  it('extracts NBA Cup stage notes from scoreboard and summary feeds while ignoring non-Cup notes', () => {
    const base = event('cup-group', '2026-11-07T00:30Z', 'post', 'STATUS_FINAL');
    const groupPlay = { ...base, competitions: [{ ...base.competitions[0], notes: [{ type: 'event', headline: 'NBA Cup - Group Play' }] }] };
    const mexico = { ...event('mexico'), competitions: [{ ...event('mexico').competitions[0], notes: [{ type: 'event', headline: 'NBA Mexico City Game' }] }] };
    const championship = { ...event('cup-final'), competitions: [{ ...event('cup-final').competitions[0], type: { id: '39', abbreviation: 'CC' }, notes: [] }] };
    const games = normalizeNbaScoreboard(board([groupPlay, mexico, championship]));
    expect(games.map(game => game.nbaCup)).toEqual(['NBA Cup - Group Play', undefined, 'NBA Cup Championship']);
    const summaryGame = normalizeNbaSummary({
      header: { ...base, gameNote: 'NBA Cup - Quarterfinals', league: { id: '46', abbreviation: 'NBA' }, competitions: [{ ...base.competitions[0], date: base.date }] },
    }, 'cup-group');
    expect(summaryGame.nbaCup).toBe('NBA Cup - Quarterfinals');
    expect(nbaSnapshotValid({ ...snapshot(), games })).toBe(true);
    expect(nbaSnapshotValid({ ...snapshot(), games: [{ ...games[0], nbaCup: '   ' }] })).toBe(false);
    expect(nbaSnapshotValid({ ...snapshot(), games: [{ ...games[0], nbaCup: 'x'.repeat(161) }] })).toBe(false);
  });
  it('validates quarter totals including overtime and keeps missing or inconsistent quarters unknown', () => {
    const final = event('periods', undefined, 'post', 'STATUS_FINAL');
    const side = final.competitions[0].competitors[0];
    const payload = { ...final, competitions: [{ ...final.competitions[0], competitors: [{ ...side, linescores: [25, 25, 25, 25, 12].map((value, index) => ({ value, period: index + 1 })), statistics: [{ name: 'turnovers', displayValue: '10' }, { name: 'totalTurnovers', displayValue: '12' }, { name: 'fieldGoalPct', displayValue: '47.5' }] }, { ...final.competitions[0].competitors[1], linescores: [1, 2, 3, 4].map((value, index) => ({ value, period: index + 1 })) }] }] };
    const [game] = normalizeNbaScoreboard(board([payload]));
    expect(game.home.periods?.at(-1)).toEqual({ period: 5, score: 12 });
    expect(game.away.periods).toEqual([]);
    expect(game.home.statistics).toMatchObject({ fieldGoalPct: 47.5, turnovers: 12 });
    expect(nbaSnapshotValid({ ...snapshot(), games: [game] })).toBe(true);
    expect(nbaSnapshotValid({ ...snapshot(), games: [{ ...game, home: { ...game.home, periods: [{ period: 1, score: 112 }] } }] })).toBe(false);
  });
  it('derives leaders from the correct box-score team and named stat columns, retaining ties and skipping DNPs', () => {
    const final = { ...event('123', undefined, 'post', 'STATUS_FINAL'), season: { year: 2027, type: 2 } };
    const athlete = (id: string, stats: string[], didNotPlay = false) => ({ athlete: { id, displayName: id }, stats, didNotPlay });
    const payload = { header: { ...final, league: { id: '46', abbreviation: 'NBA' }, competitions: [{ ...final.competitions[0], date: final.date }] }, boxscore: { players: [
      { team: { id: '25' }, statistics: [{ keys: ['assists', 'points', 'rebounds'], athletes: [athlete('away-one', ['9', '20', '8']), athlete('away-two', ['9', '24', '7']), athlete('dnp', [], true)] }] },
      { team: { id: '13' }, statistics: [{ keys: ['rebounds', 'assists', 'points'], athletes: [athlete('home-one', ['12', '7', '32']), athlete('home-two', ['6', '6', '10'])] }] },
    ] } };
    const game = normalizeNbaSummary(payload, '123');
    expect(game.home.leaders?.points).toEqual([{ id: 'home-one', name: 'home-one', value: 32 }]);
    expect(game.away.leaders?.assists.map(player => player.id)).toEqual(['away-one', 'away-two']);
    expect(game.away.leaders?.points[0].id).toBe('away-two');
    expect(() => normalizeNbaSummary(payload, '456')).toThrow('different game');
    expect(() => normalizeNbaSummary({ ...payload, header: { ...payload.header, league: { id: '28', abbreviation: 'NFL' } } }, '123')).toThrow('NBA');
  });
  it('keeps only a provider-reported overall record for finished games', () => {
    const final = event('record', undefined, 'post', 'STATUS_FINAL');
    const payload = { ...final, competitions: [{ ...final.competitions[0], competitors: final.competitions[0].competitors.map(team => ({ ...team, records: [{ name: 'Home', type: 'home', summary: '8-0' }, { name: 'overall', type: 'total', summary: '1-0' }] })) }] };
    const [game] = normalizeNbaScoreboard(board([payload]));
    expect(game.home.record).toBe('1-0'); expect(game.away.record).toBe('1-0');
    const [missing] = normalizeNbaScoreboard(board([final]));
    expect(missing.home.record).toBeUndefined();
    expect(nbaSnapshotValid({ ...snapshot(), games: [game] })).toBe(true);
    expect(nbaSnapshotValid({ ...snapshot(), games: [{ ...game, home: { ...game.home, record: 'invented record' } }] })).toBe(false);
  });
  it('reads each finished team’s points, rebounds and assists leaders, including tied highest totals', () => {
    const final = event('final', undefined, 'post', 'STATUS_FINAL');
    const athlete = (id: string, name: string, value: number, team: string) => ({ athlete: { id, fullName: name }, value, team: { id: team } });
    const payload = { ...final, competitions: [{ ...final.competitions[0], competitors: final.competitions[0].competitors.map(team => ({ ...team, leaders: [
      { name: 'points', leaders: [athlete(`${team.team.id}-pts`, `${team.team.displayName} scorer`, 32, team.team.id)] },
      { name: 'rebounds', leaders: [athlete('lower', 'Lower total', 8, team.team.id), athlete('tie1', 'First rebound leader', 12, team.team.id), athlete('tie2', 'Second rebound leader', 12, team.team.id)] },
      { name: 'assists', leaders: [athlete(`${team.team.id}-ast`, `${team.team.displayName} assister`, 0, team.team.id)] },
    ] })) }] };
    const [game] = normalizeNbaScoreboard(board([payload]));
    expect(game.home.leaders?.points).toEqual([{ id: '13-pts', name: 'Los Angeles Lakers scorer', value: 32 }]);
    expect(game.away.leaders?.points[0].name).toBe('Oklahoma City Thunder scorer');
    expect(game.home.leaders?.rebounds.map(player => player.name)).toEqual(['First rebound leader', 'Second rebound leader']);
    expect(game.home.leaders?.assists[0].value).toBe(0);
    const [scheduled] = normalizeNbaScoreboard(board([{ ...payload, competitions: [{ ...payload.competitions[0], status: event().competitions[0].status }] }]));
    expect(scheduled.home.leaders).toBeUndefined();
  });
  it('keeps valid final scores when optional leaders are missing, invalid or assigned to another team', () => {
    const final = event('final', undefined, 'post', 'STATUS_FINAL');
    const payload = { ...final, competitions: [{ ...final.competitions[0], competitors: final.competitions[0].competitors.map(team => ({ ...team, leaders: [
      { name: 'points', leaders: [{ athlete: { id: 'p1', fullName: 'Wrong team player' }, value: 32, team: { id: '999' } }] },
      { name: 'rebounds', leaders: [{ athlete: { id: 'p2', fullName: 'Invalid total' }, value: -2 }] },
      { name: 'assists', leaders: [{ athlete: { id: 'p3' }, value: 7 }] },
    ] })) }] };
    const [game] = normalizeNbaScoreboard(board([payload]));
    expect(game.home.score).toBe(112);
    expect(game.home.leaders).toEqual({ points: [], rebounds: [], assists: [] });
    expect(normalizeNbaScoreboard(board([final]))[0].away.leaders).toEqual({ points: [], rebounds: [], assists: [] });
    const saved = snapshot();
    const withLeaders = { ...saved, games: [game] };
    expect(nbaSnapshotValid(saved)).toBe(true); // Existing caches remain readable.
    expect(nbaSnapshotValid(withLeaders)).toBe(true);
    expect(nbaSnapshotValid({ ...withLeaders, games: [{ ...game, home: { ...game.home, leaders: { points: null, rebounds: [], assists: [] } } }] })).toBe(false);
  });
  it('uses MYT day boundaries regardless of the machine timezone, including US daylight saving changes', () => {
    expect(nbaMytDay('2026-10-21T16:00:00Z')).toBe('2026-10-22');
    expect(nbaMytDay('2026-10-21T15:59:59Z')).toBe('2026-10-21');
    expect(nbaTime('2026-11-03T02:30Z')).toMatch(/10:30\s?am/i);
    expect(nbaDate('2026-11-03T02:30Z')).toContain('3 Nov 2026');
  });
  it('requests every UTC month needed for the inclusive 7-day history and 30-day future MYT window', () => {
    const window = nbaWindow(Date.parse('2026-11-01T00:01:00+08:00'));
    expect(new Date(window.start).toISOString()).toBe('2026-10-24T16:00:00.000Z');
    expect(new Date(window.end).toISOString()).toBe('2026-12-01T16:00:00.000Z');
    expect(window.months).toEqual(['202610', '202611', '202612']);
  });
  it('hides scheduled placeholder scores, preserves reported live/final scores and postponed states', () => {
    const games = normalizeNbaScoreboard(board([event(), event('2', undefined, 'in', 'STATUS_IN_PROGRESS'), event('3', undefined, 'post', 'STATUS_FINAL'), event('4', undefined, 'pre', 'STATUS_POSTPONED')]));
    expect(games[0].home.score).toBeUndefined();
    expect(games[1].home.score).toBe(112); expect(games[2].state).toBe('post');
    expect(games[3].state).toBe('off'); expect(games[3].home.score).toBeUndefined();
    const saved = snapshot();
    expect(nbaGameStatus(saved.games[0], saved, now)).toBe('Live · 8:12 - 3rd');
    expect(nbaGameStatus(saved.games[0], saved, now + 60_000)).toBe('Previously live · 8:12 - 3rd');
    expect(nbaGameStatus({ ...saved.games[0], state: 'pre' }, saved, now)).toBe('Awaiting status update');
    expect(nbaIsStale(saved, now + 60_000)).toBe(true);
  });
  it('rejects wrong sports, corrupt scores, missing statuses and malformed saved snapshots', () => {
    expect(() => normalizeNbaScoreboard({ ...board(), leagues: [{ id: '1', abbreviation: 'NBA' }] })).toThrow();
    const malformed = event('2', undefined, 'post', 'STATUS_FINAL'); malformed.competitions[0].competitors[0].score = '';
    expect(() => normalizeNbaScoreboard(board([malformed]))).toThrow();
    expect(() => normalizeNbaScoreboard(board([{ ...event(), competitions: [] }]))).toThrow();
    expect(nbaSnapshotValid(snapshot())).toBe(true);
    expect(nbaSnapshotValid({ ...snapshot(), games: [{ ...snapshot().games[0], home: {} }] })).toBe(false);
    expect(nbaSnapshotValid({ ...snapshot(), games: [{ ...snapshot().games[0], url: 'javascript:alert(1)' }] })).toBe(false);
    expect(nbaSnapshotValid({ ...snapshot(), games: [snapshot().games[0], snapshot().games[0]] })).toBe(false);
    expect(nbaSnapshotValid({ ...snapshot(), currentPhase: 'regular' })).toBe(true);
    expect(nbaSnapshotValid({ ...snapshot(), currentPhase: 'unknown' })).toBe(true);
    expect(nbaSnapshotValid({ ...snapshot(), currentPhase: 'invented phase' })).toBe(false);
  });
});

describe('NBA proxy', () => {
  it.each([
    [{ type: 1 }, 'preseason'],
    [{ type: 2 }, 'regular'],
    [{ id: '3' }, 'playoffs'],
    [undefined, 'unknown'],
    [{ type: 4 }, 'unknown'],
  ])('reports the API current phase %j independently of individual game types', async (type, expected) => {
    const provider = async (url: string) => Response.json({
      ...board([{ ...event(), season: { year: 2027, type: 1 } }]),
      leagues: [{ id: '46', abbreviation: 'NBA', season: { type: url.includes('202610') ? type : { type: 3 } } }],
    });
    const data = await (await createNbaService(provider, () => now)(new Request('http://localhost/api/nba'))).json();
    expect(data.currentPhase).toBe(expected);
    expect(data.games[0].seasonType).toBe('preseason');
    expect(nbaSnapshotValid(data)).toBe(true);
  });
  it('updates the current phase on refresh and retains the reported phase if the provider fails', async () => {
    let time = now, phase = 2;
    const provider = vi.fn(async () => Response.json({ ...board(), leagues: [{ id: '46', abbreviation: 'NBA', season: { type: { type: phase } } }] }));
    const serve = createNbaService(provider, () => time), request = new Request('http://localhost/api/nba');
    expect((await (await serve(request)).json()).currentPhase).toBe('regular');
    time += 301_000; phase = 3;
    const updated = await (await serve(request)).json();
    expect(updated.currentPhase).toBe('playoffs');
    time += 301_000; provider.mockRejectedValue(new Error('Offline'));
    const saved = await (await serve(request)).json();
    expect(saved.currentPhase).toBe('playoffs');
    expect(saved.fetchedAt).toBe(updated.fetchedAt);
    expect(saved.warning).toBe('Offline');
  });
  it('shares box-score requests and retains validated details with the original timestamp on failure', async () => {
    let time = now;
    const final = event('123', undefined, 'post', 'STATUS_FINAL');
    const provider = vi.fn(async () => Response.json({ header: { ...final, league: { id: '46', abbreviation: 'NBA' }, competitions: [{ ...final.competitions[0], date: final.date }] } }));
    const serve = createNbaService(provider, () => time), request = new Request('http://localhost/api/nba/game?id=123');
    const [a, b] = await Promise.all([serve(request), serve(request)]);
    const saved = await a.json();
    expect(b.status).toBe(200); expect(nbaSnapshotValid(saved)).toBe(true); expect(provider).toHaveBeenCalledTimes(1);
    time += 301_000; provider.mockRejectedValue(new Error('Box score offline'));
    const fallback = await (await serve(request)).json();
    expect(fallback.games).toEqual(saved.games); expect(fallback.fetchedAt).toBe(saved.fetchedAt);
    expect(fallback.warning).toContain('offline');
    expect((await serve(new Request('http://localhost/api/nba/game?id=not-a-game'))).status).toBe(400);
  });
  it('loads all published season months using provider boundaries and ignores old neighboring-month season metadata', async () => {
    const provider = vi.fn(async (url: string) => {
      const old = url.includes('202609');
      return Response.json({ ...board(), leagues: [{ id: '46', abbreviation: 'NBA', season: old ? { displayName: '2025-26', startDate: '2025-10-01T07:00Z', endDate: '2026-06-27T06:59Z', type: { id: '3' } } : { displayName: '2026-27', startDate: '2026-09-30T07:00Z', endDate: '2027-06-26T06:59Z', type: { type: url.includes('202610') ? 2 : 1 } } }] });
    });
    const serve = createNbaService(provider, () => now);
    const rolling = await (await serve(new Request('http://localhost/api/nba'))).json();
    expect(rolling.seasonInfo.name).toBe('2026-27');
    expect(rolling.currentPhase).toBe('regular');
    expect(rolling.windowStart).toBe('2026-09-21T16:00:00.000Z');
    const all = await (await serve(new Request('http://localhost/api/nba?range=season'))).json();
    expect(all.coverage).toBe('season'); expect(all.seasonInfo.name).toBe('2026-27');
    expect(all.currentPhase).toBe('regular');
    expect(all.windowEnd).toBe('2027-06-26T06:59:00.001Z');
    expect(nbaSnapshotValid(all)).toBe(true);
    expect(provider.mock.calls).toHaveLength(10);
    expect(provider.mock.calls.some(([url]) => url.includes('202706'))).toBe(true);
  });
  it('does not claim full-season coverage when season boundaries are unavailable', async () => {
    const serve = createNbaService(async () => Response.json(board()), () => now);
    const result = await serve(new Request('http://localhost/api/nba?range=season'));
    expect(result.status).toBe(502); expect((await result.json()).error).toContain('season boundaries');
  });
  it('deduplicates a game between two followed teams and shares month loads across requests', async () => {
    const provider = vi.fn(async () => Response.json(board()));
    const serve = createNbaService(provider, () => now), request = new Request('http://localhost/api/nba');
    const [a, b] = await Promise.all([serve(request), serve(request)]);
    const data = await a.json();
    expect(b.status).toBe(200); expect(data.games).toHaveLength(1); expect(nbaSnapshotValid(data)).toBe(true);
    expect(provider).toHaveBeenCalledTimes(3);
    expect(provider.mock.calls.every(call => String(call[0]).includes('limit=1000'))).toBe(true);
    await serve(request); expect(provider).toHaveBeenCalledTimes(3);
  });
  it('retains original data and timestamps when the provider fails or omits an existing game', async () => {
    let time = now;
    const provider = vi.fn(async () => Response.json(board()));
    const serve = createNbaService(provider, () => time), request = new Request('http://localhost/api/nba');
    const initial = await (await serve(request)).json();
    time += 301_000;
    provider.mockImplementation(async () => Response.json(board([])));
    const saved = await (await serve(request)).json();
    expect(saved.games).toEqual(initial.games); expect(saved.fetchedAt).toBe(initial.fetchedAt);
    expect(saved.warning).toContain('omitted'); expect(saved.cached).toBe(true);
    time += 301_000; provider.mockRejectedValue(new Error('Offline'));
    const offline = await (await serve(request)).json();
    expect(offline.games).toEqual(initial.games); expect(offline.fetchedAt).toBe(initial.fetchedAt);
  });
  it('fails clearly without any cache, honors retry cooldown and recovers', async () => {
    let time = now;
    const provider = vi.fn(async () => new Response('', { status: 429, headers: { 'Retry-After': '120' } }));
    const serve = createNbaService(provider, () => time), request = new Request('http://localhost/api/nba');
    expect((await serve(request)).status).toBe(502);
    const count = provider.mock.calls.length;
    const retry = await serve(request); expect(retry.status).toBe(502); expect(retry.headers.get('retry-after')).toBe('120');
    expect(provider).toHaveBeenCalledTimes(count);
    time += 121_000; provider.mockImplementation(async () => Response.json(board()));
    expect((await serve(request)).status).toBe(200);
    expect((await serve(new Request('http://localhost/api/nba', { method: 'POST' }))).status).toBe(405);
  });
  it('applies upstream HTTP age without claiming a fresh live score', async () => {
    const provider = vi.fn(async () => Response.json(board([event('1', '2026-10-22T01:00Z', 'in', 'STATUS_IN_PROGRESS')]), { headers: { Date: new Date(now).toUTCString(), Age: '180' } }));
    const data = await (await createNbaService(provider, () => now)(new Request('http://localhost/api/nba'))).json();
    expect(data.fetchedAt).toBe(new Date(now - 180_000).toISOString());
    expect(nbaIsStale(data, now)).toBe(true);
  });
});
