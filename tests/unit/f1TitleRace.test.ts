import { describe, expect, it } from 'vitest';
import { calculateTitleRace } from '../../src/utils/f1TitleRace';
import { parseF1Data } from '../../src/utils/f1Api';
import type { F1Data, F1Race, F1Standing } from '../../src/types/f1';

const driver = (id: string, points: number, position: string, wins: number | null = 0): F1Standing => ({ id, name: id, points, position, wins, nationality: '', team: 'Mercedes' });
const race = (round: number, date: string): F1Race => ({ round: String(round), date, time: '12:00:00Z', name: `Race ${round}`, country: 'Singapore', circuit: 'Circuit' });
const data = (rows = [driver('leader', 325, '1', 8), driver('rival', 236, '2', 3)]): F1Data => ({ season: '2026', resultDate: '2026-10-10T09:00:00Z', standings: rows, races: [] });
const calendar = (races = [race(17, '2026-10-11'), race(18, '2026-10-25'), race(19, '2026-11-01'), race(20, '2026-11-08'), race(21, '2026-11-22'), race(22, '2026-11-29'), race(23, '2026-12-06')]): F1Data => ({ season: '2026', standings: [], races });
const now = Date.parse('2026-10-10T15:00:00Z');

describe('championship title calculations', () => {
  it.each(['2025', '2026'])('uses full GP and sprint points without a fastest-lap bonus in %s', season => {
    const c = calendar([race(17, '2026-10-11')]);
    c.season = season;
    c.races[0].sprintSchedule = { date: '2026-10-10', time: '09:00:00Z' };
    const d = { ...data(), season, resultDate: '2026-10-04T07:00:00Z' };
    const title = calculateTitleRace(d, c, now);
    expect(title.points).toBe(33);
    expect(title.events.map(event => event.points)).toEqual([8, 25]);
  });
  it('calculates the Singapore sprint title picture and the earliest optimistic clinch', () => {
    const rows = [325, 236, 221, 197, 196, 189, 128].map((points, i) => driver(String(i), points, String(i + 1), i === 0 ? 8 : 0));
    const c = calendar();
    c.races[0].sprintSchedule = { date: '2026-10-10', time: '09:00:00Z' };
    const result = calculateTitleRace(data(rows), c, now);
    expect(result).toMatchObject({ grandsPrix: 7, sprints: 0, points: 175, clinched: false, awaitingStandings: false });
    expect(result.drivers.filter(row => row.status !== 'eliminated')).toHaveLength(6);
    expect(result.drivers.at(-1)).toMatchObject({ maximum: 303, status: 'eliminated' });
    expect(result.earliest?.race.round).toBe('18');
    expect(result.latest?.race.round).toBe('23');
    expect(result.events.map(event => event.pointsAfter)).toEqual([150, 125, 100, 75, 50, 25, 0]);
  });
  it('counts future sprints and does not remove points merely because a session has started', () => {
    const c = calendar([race(17, '2026-10-11')]);
    c.races[0].sprintSchedule = { date: '2026-10-10', time: '09:00:00Z' };
    const d = { ...data(), resultDate: '2026-10-04T07:00:00Z' };
    const before = calculateTitleRace(d, c, Date.parse('2026-10-09T12:00:00Z'));
    const after = calculateTitleRace(d, c, now);
    expect(before).toMatchObject({ grandsPrix: 1, sprints: 1, points: 33, awaitingStandings: false });
    expect(after).toMatchObject({ grandsPrix: 1, sprints: 1, points: 33, awaitingStandings: true });
    expect(after.events[0].kind).toBe('sprint');
  });
  it('eliminates an equal points ceiling only when race-win countback is decisive', () => {
    const c = calendar([race(17, '2026-10-11')]);
    const lost = calculateTitleRace(data([driver('leader', 100, '1', 3), driver('rival', 75, '2', 1)]), c, now);
    expect(lost.drivers[1].status).toBe('eliminated');
    expect(lost.clinched).toBe(true);
    const tiedWins = calculateTitleRace(data([driver('leader', 100, '1', 3), driver('rival', 75, '2', 2)]), c, now);
    expect(tiedWins.drivers[1].status).toBe('tie');
    expect(tiedWins.clinched).toBe(false);
    const unknown = calculateTitleRace(data([driver('leader', 100, '1', null), driver('rival', 75, '2', 0)]), c, now);
    expect(unknown.drivers[1].status).toBe('tie');
  });
  it('does not crown a champion on unresolved season-ending countback', () => {
    const d = { ...data([driver('leader', 100, '1', 3), driver('rival', 100, '2', 3)]), resultDate: '2026-12-06T12:00:00Z' };
    const result = calculateTitleRace(d, calendar([race(23, '2026-12-06')]), now);
    expect(result).toMatchObject({ points: 0, clinched: false, completed: 1 });
    expect(result.earliest).toBeUndefined();
    expect(result.drivers[1].status).toBe('tie');
  });
  it('uses confirmed provider round when result date is absent and excludes disqualified drivers', () => {
    const d = { ...data([driver('leader', 100, '1'), driver('rival', 90, '2'), driver('excluded', 150, 'D')]), resultDate: undefined, round: '17' };
    const result = calculateTitleRace(d, calendar([race(17, '2026-10-11'), race(18, '2026-10-25')]), now);
    expect(result).toMatchObject({ completed: 1, grandsPrix: 1, points: 25 });
    expect(result.drivers).toHaveLength(2);
  });
  it('requires compatible calendar, scoring era, and a standings cutoff', () => {
    expect(calculateTitleRace(data(), { ...calendar(), season: '2025' }).unavailable).toBeTruthy();
    expect(calculateTitleRace({ ...data(), season: '2024' }, { ...calendar(), season: '2024' }).unavailable).toContain('2025');
    expect(calculateTitleRace({ ...data(), resultDate: undefined, round: undefined }, calendar()).unavailable).toContain('confirmed');
  });
  it('preserves scheduled sprints without requiring published winners', () => {
    const payload = { MRData: { RaceTable: { season: '2026', Races: [{ round: '17', raceName: 'Singapore Grand Prix', date: '2026-10-11', Sprint: { date: '2026-10-10', time: '09:00:00Z' }, Circuit: { circuitName: 'Marina Bay', Location: { country: 'Singapore' } } }] } } };
    const parsed = parseF1Data(payload, 'calendar', '2026');
    expect(parsed.races[0].sprintSchedule).toEqual({ date: '2026-10-10', time: '09:00:00Z' });
    expect(parsed.races[0].sprint).toBeUndefined();
    payload.MRData.RaceTable.Races[0].Sprint.date = 'invalid';
    expect(() => parseF1Data(payload, 'calendar', '2026')).toThrow('Invalid scheduled sprint date');
  });
});
