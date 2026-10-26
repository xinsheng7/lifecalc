import { describe, expect, it } from 'vitest';
import { isRaceInSession, selectFeaturedRace } from '../../src/utils/f1RaceStatus';
import { mergeCalendarSessions } from '../../src/server/f1Calendar';
import { parseF1Data } from '../../src/utils/f1Api';
import type { F1Race, F1Resource } from '../../src/types/f1';

const start = Date.parse('2026-10-11T12:00:00Z');
const race: F1Race = { round: '17', name: 'Singapore Grand Prix', circuit: 'Marina Bay', country: 'Singapore', date: '2026-10-11', time: '12:00:00Z', session: { start: '2026-10-11T12:00:00Z', end: '2026-10-11T14:00:00Z', cancelled: false } };
function resource(now: number): F1Resource { return { fetchedAt: new Date(now).toISOString(), saved: false, data: { season: '2026', standings: [], races: [race] } }; }

describe('featured Grand Prix handoff', () => {
  const us: F1Race = { ...race, round: '18', name: 'United States Grand Prix', date: '2026-10-25', time: '19:00:00Z', session: undefined };
  const winner = { name: 'Winner', team: 'Team', source: 'Jolpica' };
  it('keeps a started race with no result, including missing metadata and a passed scheduled end', () => {
    for (const current of [race, { ...race, session: undefined }]) {
      for (const time of [start - 1, start, start + 1_000, start + 10_800_000])
        expect(selectFeaturedRace([us, current], time)).toBe(current);
    }
  });
  it('advances only after the Grand Prix result arrives; a sprint result is not completion', () => {
    expect(selectFeaturedRace([{ ...race, sprint: { date: '2026-10-10', winner } }, us], start)).toMatchObject({ round: '17' });
    expect(selectFeaturedRace([{ ...race, winner }, us], start + 7_200_000)).toBe(us);
    expect(selectFeaturedRace([{ ...race, winner }], start + 7_200_000)).toBeUndefined();
  });
  it('does not resurrect an older missing result after a newer race is completed', () => {
    const older = { ...race, round: '16', date: '2026-10-04', session: undefined };
    expect(selectFeaturedRace([older, { ...race, winner }, us], start + 7_200_000)).toBe(us);
  });
  it('excludes cancelled, invalid and sprint-only events', () => {
    expect(selectFeaturedRace([{ ...race, session: { ...race.session!, cancelled: true } }, { ...race, session: undefined, date: 'invalid' }, { ...race, kind: 'sprint' }, us], start)).toBe(us);
  });
});

describe('scheduled race activity', () => {
  it('starts exactly at the session boundary and stops at its end', () => {
    for (const [time, active] of [[start - 1, false], [start, true], [start + 60_000, true], [start + 7_200_000, false]] as const)
      expect(isRaceInSession(race, time, resource(time))).toBe(active);
  });
  it('does not call missing, cancelled, completed, stale or failed sessions live', () => {
    expect(isRaceInSession({ ...race, session: undefined }, start, resource(start))).toBe(false);
    expect(isRaceInSession({ ...race, session: { ...race.session!, cancelled: true } }, start, resource(start))).toBe(false);
    expect(isRaceInSession({ ...race, winner: { name: 'Winner', team: '', source: 'Jolpica' } }, start, resource(start))).toBe(false);
    expect(isRaceInSession(race, start, resource(start - 120_001))).toBe(false);
    expect(isRaceInSession(race, start, resource(start), 'Offline')).toBe(false);
    expect(isRaceInSession(race, start, { ...resource(start), error: 'Offline' })).toBe(false);
  });
  it('matches session date, season and circuit, rejects ambiguous sessions and excludes sprints', () => {
    const make = () => ({ MRData: { RaceTable: { season: '2026', Races: [{ round: '17', raceName: race.name, date: race.date, time: race.time, Circuit: { circuitId: 'marina_bay', circuitName: race.circuit, Location: { country: race.country } } }] } } });
    const session = { session_key: 123, meeting_key: 123, year: 2026, session_name: 'Race', date_start: race.session!.start, date_end: race.session!.end, circuit_short_name: 'Singapore' };
    const data = make(); mergeCalendarSessions(data, [session]);
    expect(parseF1Data(data, 'calendar', '2026').races[0].session).toEqual(race.session);
    for (const sessions of [[{ ...session, year: 2025 }], [{ ...session, circuit_short_name: 'Suzuka' }], [{ ...session, session_name: 'Sprint' }], [session, session], [{ ...session, date_end: 'invalid' }]]) {
      const unmatched = make(); mergeCalendarSessions(unmatched, sessions);
      expect(parseF1Data(unmatched, 'calendar', '2026').races[0].session).toBeUndefined();
    }
  });
});
