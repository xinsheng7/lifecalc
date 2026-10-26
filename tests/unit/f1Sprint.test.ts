import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyChampionshipSnapshot, type ChampionshipSnapshot } from '../../src/server/f1Championship';
import { applyLatestCalendarWinner, mergeCalendarWinners } from '../../src/server/f1Calendar';
import { parseF1Data } from '../../src/utils/f1Api';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-10T15:00:00Z')); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const sprint: ChampionshipSnapshot = {
  session: { session_key: 11383, meeting_key: 1296, year: 2026, session_name: 'Sprint', date_start: '2026-10-10T09:00:00Z', date_end: '2026-10-10T10:00:00Z', circuit_short_name: 'Singapore' },
  drivers: [{ driver_number: 3, points_start: 188, points_current: 196, position_current: 1, session_key: 11383 }],
  teams: [{ team_name: 'Red Bull Racing', points_start: 298, points_current: 310, position_current: 1, session_key: 11383 }],
  roster: [{ driver_number: 3, first_name: 'Max', last_name: 'Verstappen', name_acronym: 'VER', team_name: 'Red Bull Racing' }],
  winnerNumber: 3, raceName: 'Singapore Grand Prix', winnerLaps: 20, winnerDuration: 2388.162,
};
function drivers(points = '188', wins: string | null = '1') { return { MRData: { StandingsTable: { StandingsLists: [{ DriverStandings: [
  { Driver: { permanentNumber: '3', code: 'VER' }, Constructors: [{ constructorId: 'red_bull', name: 'Red Bull Racing' }], points, wins, position: '1', positionText: '1' },
] }] } } }; }
function calendar() { return { MRData: { RaceTable: { season: '2026', Races: [{ round: '17', raceName: 'Singapore Grand Prix', date: '2026-10-11', time: '12:00:00Z', Sprint: { date: '2026-10-10', time: '09:00:00Z' }, Circuit: { circuitId: 'marina_bay', circuitName: 'Marina Bay Street Circuit', Location: { country: 'Singapore', locality: 'Marina Bay' } } }] } } }; }

describe('completed sprint reconciliation', () => {
  it('updates both championships without counting sprint victories as GP wins or adding points twice', () => {
    const payload = drivers();
    const merged = applyChampionshipSnapshot(payload, 'drivers', sprint) as { LifeCalc: { raceName: string } };
    expect(payload.MRData.StandingsTable.StandingsLists[0].DriverStandings[0]).toMatchObject({ points: '196', wins: '1' });
    expect(merged.LifeCalc.raceName).toBe('Singapore Grand Prix · Sprint');
    applyChampionshipSnapshot(payload, 'drivers', sprint);
    expect(payload.MRData.StandingsTable.StandingsLists[0].DriverStandings[0]).toMatchObject({ points: '196', wins: '1' });
    const teams = { MRData: { StandingsTable: { StandingsLists: [{ ConstructorStandings: [{ Constructor: { constructorId: 'red_bull', name: 'Red Bull Racing' }, points: '298', wins: '1', position: '1', positionText: '1' }] }] } } };
    applyChampionshipSnapshot(teams, 'teams', sprint);
    expect(teams.MRData.StandingsTable.StandingsLists[0].ConstructorStandings[0]).toMatchObject({ points: '310', wins: '1' });
  });
  it('reconciles an archive behind the previous GP while keeping unknown win totals unknown', () => {
    const previousRace = { ...sprint, session: { ...sprint.session, session_name: 'Race', session_key: 11731 }, drivers: [{ ...sprint.drivers[0], points_start: 163, points_current: 188 }], teams: [{ ...sprint.teams[0], points_start: 263, points_current: 298 }] };
    const payload = drivers('163', '0');
    applyChampionshipSnapshot(payload, 'drivers', { ...sprint, previousRace });
    expect(payload.MRData.StandingsTable.StandingsLists[0].DriverStandings[0]).toMatchObject({ points: '196', wins: '1' });
    const unknown = drivers('188', null);
    applyChampionshipSnapshot(unknown, 'drivers', sprint);
    expect(unknown.MRData.StandingsTable.StandingsLists[0].DriverStandings[0].wins).toBeNull();
  });
  it('shows a sprint outcome before Sunday without declaring the Grand Prix finished', () => {
    const payload = calendar();
    expect(applyLatestCalendarWinner(payload, sprint, [{ driverId: 'max_verstappen', permanentNumber: '3', givenName: 'Max', familyName: 'Verstappen' }])).toBe(true);
    const parsed = parseF1Data(payload, 'calendar', '2026');
    expect(parsed.races[0].winner).toBeUndefined();
    expect(parsed.races[0].sprint).toMatchObject({ date: '2026-10-10', time: '09:00:00.000Z', winner: { name: 'Max Verstappen', laps: 20, time: '0:39:48.162' } });
    const cancelled = calendar();
    expect(applyLatestCalendarWinner(cancelled, { ...sprint, session: { ...sprint.session, is_cancelled: true } }, [])).toBe(false);
  });
  it('merges published sprint winners separately and rejects incomplete or future sessions', () => {
    const payload = calendar();
    const race = payload.MRData.RaceTable.Races[0];
    const results = { MRData: { RaceTable: { season: '2026', Races: [{ ...race, SprintResults: [{ position: '1', Driver: { driverId: 'max_verstappen', givenName: 'Max', familyName: 'Verstappen' }, Constructor: { name: 'Red Bull Racing' }, laps: '20', Time: { time: '39:48.162' } }] }] } } };
    mergeCalendarWinners(payload, results, 'sprint');
    expect(parseF1Data(payload, 'calendar', '2026').races[0]).toMatchObject({ sprint: { winner: { name: 'Max Verstappen' } } });
    expect(parseF1Data(payload, 'calendar', '2026').races[0].winner).toBeUndefined();
    const future = calendar();
    vi.setSystemTime(new Date('2026-10-10T08:00:00Z'));
    mergeCalendarWinners(future, results, 'sprint');
    expect(parseF1Data(future, 'calendar', '2026').races[0].sprint).toBeUndefined();
  });
  it('selects the latest completed points session and keeps GP-only callers separate', async () => {
    vi.resetModules();
    const { getChampionshipSnapshot } = await import('../../src/server/f1Championship');
    const gpSession = { ...sprint.session, session_key: 11731, session_name: 'Race', date_start: '2026-10-04T07:00:00Z', date_end: '2026-10-04T09:00:00Z' };
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      const url = new URL(input);
      const sessionKey = Number(url.searchParams.get('session_key'));
      if (url.pathname.endsWith('/sessions')) return Response.json(url.searchParams.has('session_name') ? [gpSession] : [gpSession, sprint.session,
        { ...sprint.session, session_name: 'Sprint Qualifying', session_key: 11379, date_end: '2026-10-10T14:00:00Z' },
        { ...sprint.session, session_name: 'Race', session_key: 11388, date_end: '2026-10-11T14:00:00Z' }]);
      if (url.pathname.endsWith('/championship_drivers')) return Response.json(sprint.drivers.map(row => ({ ...row, session_key: sessionKey })));
      if (url.pathname.endsWith('/championship_teams')) return Response.json(sprint.teams.map(row => ({ ...row, session_key: sessionKey })));
      if (url.pathname.endsWith('/drivers')) return Response.json(sprint.roster);
      if (url.pathname.endsWith('/session_result')) return Response.json([{ driver_number: 3, position: 1, number_of_laps: 20, duration: 2388.162 }]);
      return Response.json([{ meeting_name: 'Singapore Grand Prix' }]);
    }));
    const latest = await getChampionshipSnapshot('2026', true);
    expect(latest.session.session_key).toBe(11383);
    expect(latest.previousRace?.session.session_key).toBe(11731);
    expect((await getChampionshipSnapshot('2026', false, 'race')).session.session_key).toBe(11731);
  }, 15_000);
});
