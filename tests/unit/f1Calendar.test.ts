import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLatestCalendarWinner, mergeCalendarWinners } from '../../src/server/f1Calendar';
import type { ChampionshipSnapshot } from '../../src/server/f1Championship';
import { handleF1Request } from '../../src/server/f1Proxy';
import { parseF1Data } from '../../src/utils/f1Api';
import { formatRaceMilliseconds, parseRaceLaps } from '../../src/utils/f1Result';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-04T14:00:00Z')); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
function calendar(season = '2026') {
  return { MRData: { RaceTable: { season, Races: [{ season, round: '16', raceName: 'Bahrain Grand Prix in Malaysia', date: `${season}-10-04`, time: '07:00:00Z',
    Circuit: { circuitId: 'sepang', circuitName: 'Sepang International Circuit', Location: { country: 'Malaysia', locality: 'Kuala Lumpur' } } }] } } };
}
function results(season = '2026') {
  return { MRData: { RaceTable: { season, Races: [{ ...calendar(season).MRData.RaceTable.Races[0], Results: [{ position: '1', positionText: '1', status: 'Finished',
    Driver: { driverId: 'norris', permanentNumber: '1', givenName: 'Lando', familyName: 'Norris' }, Constructor: { name: 'McLaren' }, laps: '55', Time: { millis: '6434808', time: '1:47:14.808' } }] }] } } };
}
const snapshot: ChampionshipSnapshot = {
  session: { session_key: 11731, meeting_key: 1308, year: 2026, date_start: '2026-10-04T07:00:00Z', date_end: '2026-10-04T09:00:00Z', circuit_short_name: 'Kuala Lumpur' },
  drivers: [], teams: [], roster: [{ driver_number: 3, first_name: 'Max', last_name: 'Verstappen', name_acronym: 'VER', team_name: 'Red Bull Racing' }], winnerNumber: 3, raceName: 'Bahrain Grand Prix',
};

describe('Grand Prix winners', () => {
  it('joins published winners by season, round, date and circuit, preserving the host country', () => {
    const data = parseF1Data(mergeCalendarWinners(calendar(), results()), 'calendar', '2026');
    expect(data.races[0]).toMatchObject({ circuitId: 'sepang', country: 'Malaysia', winner: { id: 'norris', name: 'Lando Norris', team: 'McLaren', source: 'Jolpica', laps: 55, time: '1:47:14.808' } });
    expect(() => mergeCalendarWinners(calendar(), results('2025'))).toThrow(/season/);
    for (const mismatch of ['round', 'date', 'circuit']) {
      const data = results();
      if (mismatch === 'round') data.MRData.RaceTable.Races[0].round = '15';
      if (mismatch === 'date') data.MRData.RaceTable.Races[0].date = '2026-10-03';
      if (mismatch === 'circuit') data.MRData.RaceTable.Races[0].Circuit.circuitId = 'bahrain';
      expect(parseF1Data(mergeCalendarWinners(calendar(), data), 'calendar', '2026').races[0].winner).toBeUndefined();
    }
  });
  it('rejects future results, disqualified winners and ambiguous first places', () => {
    const future = calendar('2027');
    expect(parseF1Data(mergeCalendarWinners(future, results('2027')), 'calendar', '2027').races[0].winner).toBeUndefined();
    const disqualified = results(); disqualified.MRData.RaceTable.Races[0].Results[0].positionText = 'D';
    expect(parseF1Data(mergeCalendarWinners(calendar(), disqualified), 'calendar', '2026').races[0].winner).toBeUndefined();
    const duplicate = results(); duplicate.MRData.RaceTable.Races[0].Results.push(duplicate.MRData.RaceTable.Races[0].Results[0]);
    expect(parseF1Data(mergeCalendarWinners(calendar(), duplicate), 'calendar', '2026').races[0].winner).toBeUndefined();
  });
  it('uses the latest completed race winner even when Jolpica has not updated', () => {
    const data = mergeCalendarWinners(calendar(), results());
    expect(applyLatestCalendarWinner(data, snapshot, [{ driverId: 'max_verstappen', permanentNumber: '3', givenName: 'Max', familyName: 'Verstappen' }])).toBe(true);
    expect(parseF1Data(data, 'calendar', '2026').races[0].winner).toMatchObject({ id: 'max_verstappen', name: 'Max Verstappen', team: 'Red Bull Racing', source: 'OpenF1' });
    expect(parseF1Data(data, 'calendar', '2026').races[0].winner?.laps).toBeUndefined();
    expect(parseF1Data(data, 'calendar', '2026').races[0].winner?.time).toBeUndefined();
  });
  it('converts OpenF1 race seconds to a precise total time without using session end time', () => {
    const data = calendar();
    applyLatestCalendarWinner(data, { ...snapshot, winnerLaps: 55, winnerDuration: 6434.808 }, []);
    expect(parseF1Data(data, 'calendar', '2026').races[0].winner).toMatchObject({ laps: 55, time: '1:47:14.808' });
    expect(formatRaceMilliseconds(3_599_999.6)).toBe('1:00:00.000');
    expect(formatRaceMilliseconds(60_007)).toBe('0:01:00.007');
  });
  it('preserves Jolpica timing for the same winner when the latest source omits it', () => {
    const data = mergeCalendarWinners(calendar(), results());
    const sameDriver = { ...snapshot, roster: [{ ...snapshot.roster[0], first_name: 'Lando', last_name: 'Norris', team_name: 'McLaren' }] };
    applyLatestCalendarWinner(data, sameDriver, [{ driverId: 'norris', permanentNumber: '3', givenName: 'Lando', familyName: 'Norris' }]);
    expect(parseF1Data(data, 'calendar', '2026').races[0].winner).toMatchObject({ laps: 55, time: '1:47:14.808', source: 'OpenF1' });
  });
  it('keeps missing or invalid statistics pending while retaining the winner', () => {
    const result = results();
    result.MRData.RaceTable.Races[0].Results[0].laps = '-1';
    result.MRData.RaceTable.Races[0].Results[0].Time = { millis: 'NaN', time: '+3.123' };
    const winner = parseF1Data(mergeCalendarWinners(calendar(), result), 'calendar', '2026').races[0].winner;
    expect(winner).toMatchObject({ name: 'Lando Norris', laps: undefined, time: undefined });
    for (const invalid of [null, '', 0, -1, 1.5, [], Infinity]) expect(parseRaceLaps(invalid)).toBeUndefined();
    for (const invalid of [null, '', 0, -1, [], Infinity]) expect(formatRaceMilliseconds(invalid)).toBeUndefined();
    const fallback = results(); fallback.MRData.RaceTable.Races[0].Results[0].Time.millis = '';
    expect(parseF1Data(mergeCalendarWinners(calendar(), fallback), 'calendar', '2026').races[0].winner?.time).toBe('1:47:14.808');
  });
  it('does not attach a latest-session winner to a cancelled, future or mismatched circuit/season', () => {
    for (const session of [{ ...snapshot.session, is_cancelled: true }, { ...snapshot.session, year: 2025 },
      { ...snapshot.session, circuit_short_name: 'Sakhir' }, { ...snapshot.session, date_end: '2026-10-05T09:00:00Z' },
      { ...snapshot.session, date_start: '2026-09-26T07:00:00Z' }]) {
      expect(applyLatestCalendarWinner(calendar(), { ...snapshot, session }, [])).toBe(false);
    }
  });
  it('keeps a historical calendar available if the result provider fails, with a visible warning', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => url.includes('/results/1/') ? new Response('Unavailable', { status: 503 }) : Response.json(calendar('2000'))));
    const response = await handleF1Request(new Request('http://localhost/api/f1/2000/calendar?refresh=1'));
    expect(response.status).toBe(200);
    const data = parseF1Data(await response.json(), 'calendar', '2000');
    expect(data.races).toHaveLength(1);
    expect(data.races[0].winner).toBeUndefined();
    expect(data.warning).toMatch(/winners could not be loaded/);
  });
  it('fetches all historical race winners in one position-one request and retains them in the calendar', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => { calls.push(url); return Response.json(url.includes('/results/1/') ? results('2000') : calendar('2000')); }));
    const response = await handleF1Request(new Request('http://localhost/api/f1/2000/calendar?refresh=1'));
    const data = parseF1Data(await response.json(), 'calendar', '2000');
    expect(calls).toContain('https://api.jolpi.ca/ergast/f1/2000/results/1/?limit=100');
    expect(calls).toHaveLength(2);
    expect(data.races[0].winner?.name).toBe('Lando Norris');
  });
});
