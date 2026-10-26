import { describe, expect, it } from 'vitest';
import type { FootballMatch } from '../../src/types/football';
import { footballCalendarDate, footballFriendlyDate, footballLateNight, footballMatchStatus, footballResult, footballResultSummary, footballStartsIn } from '../../src/utils/football';

const now = Date.parse('2026-10-12T07:00Z'); // Monday 3 pm in Malaysia.
const fixture: FootballMatch = { id: 'esp.1:1', competition: 'esp.1', date: '2026-10-13T19:00Z', timeConfirmed: true,
  state: 'pre', status: 'Upcoming', verification: 'reported', home: { id: '1', name: 'Home' }, away: { id: '2', name: 'Away' } };

describe('beginner match labels', () => {
  it('keeps player history dates explicit and includes the year across Malaysia year boundaries', () => {
    expect(footballCalendarDate('2026-10-04T12:00Z', now)).toBe('4 Oct');
    expect(footballCalendarDate('2026-10-11T19:00Z', now)).toBe('12 Oct');
    expect(footballCalendarDate('2025-12-31T15:59Z', now)).toBe('31 Dec 2025');
    expect(footballCalendarDate('2025-12-31T16:00Z', now)).toBe('1 Jan');
  });
  it('uses Malaysia calendar days across midnight and year boundaries', () => {
    expect(footballFriendlyDate('2026-10-12T07:00Z', now)).toBe('Today 3:00 pm');
    expect(footballFriendlyDate('2026-10-12T19:00Z', now)).toBe('Tomorrow 3:00 am');
    expect(footballFriendlyDate(fixture.date, now)).toBe('Wed 3:00 am');
    expect(footballFriendlyDate('2026-12-31T16:00Z', Date.parse('2026-12-31T15:59Z'))).toBe('Tomorrow 12:00 am');
    expect(footballFriendlyDate('2027-01-15T07:00Z', now)).toBe('15 Jan 2027 3:00 pm');
  });
  it('marks midnight through 5:59 am, but never an unconfirmed time', () => {
    expect(footballLateNight({ ...fixture, date: '2026-10-12T16:00Z' })).toBe(true);
    expect(footballLateNight({ ...fixture, date: '2026-10-12T21:59Z' })).toBe(true);
    expect(footballLateNight({ ...fixture, date: '2026-10-12T22:00Z' })).toBe(false);
    expect(footballLateNight({ ...fixture, timeConfirmed: false })).toBe(false);
  });
  it('only counts down to future confirmed starts and keeps past starts unverified', () => {
    expect(footballStartsIn(fixture, now)).toBe('Starts in 1 day');
    expect(footballStartsIn({ ...fixture, date: '2026-10-12T12:00Z' }, now)).toBe('Starts in 5 hours');
    expect(footballStartsIn({ ...fixture, date: '2026-10-12T07:42Z' }, now)).toBe('Starts in 42 min');
    expect(footballStartsIn({ ...fixture, date: '2026-10-12T07:09:32Z' }, now)).toBe('Starts in 9 min 32 sec');
    expect(footballStartsIn({ ...fixture, date: '2026-10-12T07:01Z' }, now)).toBe('Starts in 1 min 0 sec');
    expect(footballStartsIn({ ...fixture, timeConfirmed: false }, now)).toBeUndefined();
    expect(footballStartsIn(fixture, Date.parse(fixture.date))).toBeUndefined();
    expect(footballMatchStatus(fixture, false, Date.parse(fixture.date) + 1)).toBe('Status unverified');
    expect(footballMatchStatus(fixture, false, now)).toBe('Coming up');
  });
  it('uses the favorite team perspective and resolves penalty shootouts', () => {
    const final = { ...fixture, state: 'post' as const, home: { ...fixture.home, score: '2' }, away: { ...fixture.away, score: '1' } };
    expect(footballResult(final, new Set(['1']))).toMatchObject({ winner: 'home', tag: 'Won', favoriteName: 'Home' });
    expect(footballResult(final, new Set(['2']))).toMatchObject({ tag: 'Lost', favoriteName: 'Away' });
    expect(footballResult(final)?.tag).toBeUndefined();
    const draw = { ...final, away: { ...final.away, score: '2' } };
    expect(footballResult(draw)).toMatchObject({ winner: 'draw', tag: 'Draw' });
    expect(footballResult({ ...draw, home: { ...draw.home, penalties: '3' }, away: { ...draw.away, penalties: '4' } }, new Set(['2']))).toMatchObject({ winner: 'away', tag: 'Won' });
    expect(footballResult(fixture)).toBeUndefined();
  });
  it('summarizes the winner with the winning score first and distinguishes draws from penalties', () => {
    const final = { ...fixture, state: 'post' as const, home: { ...fixture.home, score: '0' }, away: { ...fixture.away, score: '3' } };
    expect(footballResultSummary(final)).toBe('Away won 3–0');
    const draw = { ...final, home: { ...final.home, score: '3' } };
    expect(footballResultSummary(draw)).toBe('Draw 3–3');
    expect(footballResultSummary({ ...draw, home: { ...draw.home, penalties: '4' }, away: { ...draw.away, penalties: '2' } })).toBe('Home won on penalties');
    expect(footballResultSummary(fixture)).toBeUndefined();
    expect(footballResultSummary({ ...final, away: { ...final.away, score: undefined } })).toBeUndefined();
  });
});
