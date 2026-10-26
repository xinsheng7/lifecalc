import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchF1Resource, parseF1Data } from '../../src/utils/f1Api';
import { handleF1Request } from '../../src/server/f1Proxy';
import { applyChampionshipSnapshot, type ChampionshipSnapshot } from '../../src/server/f1Championship';

function standings(season = '2025') {
  return { MRData: { StandingsTable: { season, StandingsLists: [{ season, round: '24', DriverStandings: [
    { position: '1', positionText: '1', points: '423.5', wins: '7', Driver: { driverId: 'norris', givenName: 'Lando', familyName: 'Norris', nationality: 'British' }, Constructors: [{ name: 'McLaren' }] },
  ] }] } } };
}
beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('F1 provider contract and offline behavior', () => {
  it('preserves decimal points and the published season/round', () => {
    const data = parseF1Data(standings(), 'drivers', '2025');
    expect(data.round).toBe('24');
    expect(data.standings[0]).toMatchObject({ points: 423.5, team: 'McLaren', name: 'Lando Norris' });
    expect(() => parseF1Data(standings(), 'drivers', '2024')).toThrow(/different season/);
    const invalid = standings(); invalid.MRData.StandingsTable.StandingsLists[0].DriverStandings[0].points = 'NaN';
    expect(() => parseF1Data(invalid, 'drivers', '2025')).toThrow(/Invalid/);
  });
  it('supports an unpublished season and excluded constructors', () => {
    expect(parseF1Data({ MRData: { StandingsTable: { season: '2026', StandingsLists: [] } } }, 'teams', '2026').standings).toEqual([]);
    const data = parseF1Data({ MRData: { StandingsTable: { season: '2007', StandingsLists: [{ season: '2007', round: '17', ConstructorStandings: [
      { positionText: 'E', points: '0', wins: '8', Constructor: { constructorId: 'mclaren', name: 'McLaren', nationality: 'British' } },
    ] }] } } }, 'teams', '2007');
    expect(data.standings[0].position).toBe('E');
  });
  it('deduplicates requests and returns dated saved data when the network fails', async () => {
    const fetchedAt = new Date(Date.now() - 600_000).toISOString();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(standings()), { headers: { 'X-F1-Fetched-At': fetchedAt } }));
    vi.stubGlobal('fetch', fetchMock);
    const [first, second] = await Promise.all([fetchF1Resource('2025', 'drivers'), fetchF1Resource('2025', 'drivers')]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    fetchMock.mockRejectedValue(new TypeError('Network unavailable'));
    const fallback = await fetchF1Resource('2025', 'drivers', true);
    expect(fallback).toMatchObject({ saved: true, fetchedAt, error: 'Network unavailable' });
    expect(fallback.data.standings[0].points).toBe(423.5);
  });
  it('rejects corrupt saved data instead of silently inventing a table', async () => {
    localStorage.setItem('lifecalc.f1.v2.2025.drivers', JSON.stringify({ fetchedAt: new Date().toISOString(), payload: { broken: true } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"error":"Provider busy"}', { status: 429 })));
    await expect(fetchF1Resource('2025', 'drivers')).rejects.toThrow('Provider busy');
  });
});

describe('F1 server proxy', () => {
  it('rejects arbitrary URLs and unsupported methods without making external calls', async () => {
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
    expect((await handleF1Request(new Request('http://localhost/api/f1/2025/https://example.com'))).status).toBe(400);
    expect((await handleF1Request(new Request('http://localhost/api/f1/1900/drivers'))).status).toBe(400);
    expect((await handleF1Request(new Request('http://localhost/api/f1/2025/drivers', { method: 'POST' }))).status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('sets the identifying user agent and shares a cached response timestamp', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(standings('2001'))));
    vi.stubGlobal('fetch', fetchMock);
    const [a, b] = await Promise.all([handleF1Request(new Request('http://localhost/api/f1/2001/drivers')), handleF1Request(new Request('http://localhost/api/f1/2001/drivers'))]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.jolpi.ca/ergast/f1/2001/driverstandings/?limit=100');
    expect(fetchMock.mock.calls[0][1].headers['User-Agent']).toBe('LifeCalc/0.2.0');
    expect(a.headers.get('X-F1-Fetched-At')).toBe(b.headers.get('X-F1-Fetched-At'));
    expect(await a.json()).toEqual(await b.json());
    expect((await handleF1Request(new Request('http://localhost/api/f1/2001/drivers'))).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(standings('2001'))));
    expect((await handleF1Request(new Request('http://localhost/api/f1/2001/drivers?refresh=1'))).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('completed-race championship reconciliation', () => {
  const snapshot: ChampionshipSnapshot = {
    session: { session_key: 11731, meeting_key: 1308, year: 2026, date_start: '2026-10-04T07:00:00Z', date_end: '2026-10-04T09:00:00Z', circuit_short_name: 'Kuala Lumpur' },
    drivers: [{ driver_number: 3, points_start: 163, points_current: 188, position_current: 1, session_key: 11731 }],
    teams: [{ team_name: 'Red Bull Racing', points_start: 263, points_current: 298, position_current: 1, session_key: 11731 }],
    roster: [{ driver_number: 3, first_name: 'Max', last_name: 'Verstappen', name_acronym: 'VER', team_name: 'Red Bull Racing' }],
    winnerNumber: 3, raceName: 'Bahrain Grand Prix',
  };
  function driverPayload(points = '163', wins = '0') { return { MRData: { StandingsTable: { StandingsLists: [{ DriverStandings: [
    { Driver: { permanentNumber: '3', code: 'VER' }, Constructors: [{ constructorId: 'red_bull', name: 'Red Bull' }], points, wins, position: '1', positionText: '1' },
  ] }] } } }; }
  it('updates points and the latest race win without adding the same win twice', () => {
    const baseline = driverPayload();
    const merged = applyChampionshipSnapshot(baseline, 'drivers', snapshot) as { LifeCalc: { resultDate: string } };
    expect(baseline.MRData.StandingsTable.StandingsLists[0].DriverStandings[0]).toMatchObject({ points: '188', wins: '1' });
    expect(merged.LifeCalc.resultDate).toBe(snapshot.session.date_start);
    applyChampionshipSnapshot(baseline, 'drivers', snapshot);
    expect(baseline.MRData.StandingsTable.StandingsLists[0].DriverStandings[0].wins).toBe('1');
  });
  it('normalizes constructor aliases and corrects team points and wins', () => {
    const payload = { MRData: { StandingsTable: { StandingsLists: [{ ConstructorStandings: [
      { Constructor: { constructorId: 'red_bull', name: 'Red Bull' }, points: '263', wins: '0', position: '1', positionText: '1' },
    ] }] } } };
    applyChampionshipSnapshot(payload, 'teams', snapshot);
    expect(payload.MRData.StandingsTable.StandingsLists[0].ConstructorStandings[0]).toMatchObject({ points: '298', wins: '1', Constructor: { name: 'Red Bull Racing' } });
  });
  it('does not invent wins for a baseline several races behind or regress newer standings', () => {
    const baseline = driverPayload('100');
    applyChampionshipSnapshot(baseline, 'drivers', snapshot);
    expect(baseline.MRData.StandingsTable.StandingsLists[0].DriverStandings[0].wins).toBeNull();
    expect(() => applyChampionshipSnapshot(driverPayload('200'), 'drivers', snapshot)).toThrow(/conflict/);
  });
  it('rejects incomplete identities instead of merging a partial points table', () => {
    const incomplete = { MRData: { StandingsTable: { StandingsLists: [{ DriverStandings: [] }] } } };
    expect(() => applyChampionshipSnapshot(incomplete, 'drivers', snapshot)).toThrow(/incomplete/);
  });
});
