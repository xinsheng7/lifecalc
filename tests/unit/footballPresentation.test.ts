import { describe, expect, it } from 'vitest';
import type { FootballMatch } from '../../src/types/football';
import { footballCalendarDate, footballFriendlyDate, footballLateNight, footballMatchStatus, footballResult, footballResultSummary, footballStartsIn } from '../../src/utils/football';

const now = Date.parse('2026-10-12T07:00Z'); // Monday 3 pm in Malaysia.
const fixture: FootballMatch = { id: 'esp.1:1', competition: 'esp.1', date: '2026-10-13T19:00Z', timeConfirmed: true,
  state: 'pre', status: 'Upcoming', verification: 'reported', home: { id: '1', name: 'Home' }, away: { id: '2', name: 'Away' } };

describe('beginner match labels', () => {
  it('keeps player history dates explicit with weekday and includes the year across Malaysia year boundaries', () => {
    expect(footballCalendarDate('2026-10-04T12:00Z', now)).toBe('Sun 4 Oct');
    expect(footballCalendarDate('2026-10-11T19:00Z', now)).toBe('Mon 12 Oct');
    expect(footballCalendarDate('2025-12-31T15:59Z', now)).toBe('Wed, 31 Dec 2025');
    expect(footballCalendarDate('2025-12-31T16:00Z', now)).toBe('Thu 1 Jan');
  });
  it('uses weekday, date (year only across boundaries) and Malaysia time without repeating MYT', () => {
    expect(footballFriendlyDate('2026-10-12T07:00Z', now)).toBe('Mon 12 Oct, 3:00 pm');
    expect(footballFriendlyDate('2026-10-12T19:00Z', now)).toBe('Tue 13 Oct, 3:00 am');
    expect(footballFriendlyDate(fixture.date, now)).toBe('Wed 14 Oct, 3:00 am');
    expect(footballFriendlyDate('2026-12-31T16:00Z', Date.parse('2026-12-31T15:59Z'))).toBe('Fri, 1 Jan 2027, 12:00 am');
    expect(footballFriendlyDate('2027-01-15T07:00Z', now)).toBe('Fri, 15 Jan 2027, 3:00 pm');
    expect(footballFriendlyDate('2027-01-15T07:00Z', now, false)).toBe('Fri, 15 Jan 2027');
  });
  it('marks midnight through 5:59 am, but never an unconfirmed time', () => {
    expect(footballLateNight({ ...fixture, date: '2026-10-12T16:00Z' })).toBe(true);
    expect(footballLateNight({ ...fixture, date: '2026-10-12T21:59Z' })).toBe(true);
    expect(footballLateNight({ ...fixture, date: '2026-10-12T22:00Z' })).toBe(false);
    expect(footballLateNight({ ...fixture, timeConfirmed: false })).toBe(false);
  });
  it('only counts down to future confirmed starts and keeps past starts unverified', () => {
    expect(footballStartsIn(fixture, now)).toBe('1 d 12 h');
    expect(footballStartsIn({ ...fixture, date: '2026-10-12T12:00Z' }, now)).toBe('0 d 5 h');
    expect(footballStartsIn({ ...fixture, date: '2026-10-12T07:42Z' }, now)).toBe('42 m');
    expect(footballStartsIn({ ...fixture, date: '2026-10-12T07:09:32Z' }, now)).toBe('9 m 32 s');
    expect(footballStartsIn({ ...fixture, date: '2026-10-12T07:01Z' }, now)).toBe('1 m 0 s');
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
