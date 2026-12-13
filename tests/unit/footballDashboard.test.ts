import { describe, expect, it } from 'vitest';
import { footballDashboard } from '../../src/state/footballDashboard';
import { footballCompetitionStatus, footballFreshness, footballFreshnessDetail, footballFreshnessWarning, footballMatchStatus, footballSeason } from '../../src/utils/football';
import { favoriteFootballGroups } from '../../src/state/footballFavorites';
import type { FootballCompetitionData, FootballMatch } from '../../src/types/football';

const now = Date.parse('2026-10-12T10:00Z');
const fixture: FootballMatch = { id: 'esp.1:1', competition: 'esp.1', date: '2026-10-14T12:00Z', timeConfirmed: true, verification: 'reported', state: 'pre', status: 'Upcoming', home: { id: '86', name: 'Real Madrid' }, away: { id: '83', name: 'Barcelona' } };
const data: FootballCompetitionData = { id: 'esp.1', fetchedAt: new Date(now).toISOString(), cached: false, stale: false, validation: 'passed', matches: [fixture] };

describe('Football overview and freshness', () => {
  it('distinguishes updated, cached, stale and unavailable for each competition', () => {
    expect(footballFreshness(data, now)).toBe('Updated');
    expect(footballFreshness({ ...data, cached: true }, now)).toBe('Cached');
    expect(footballFreshness(data, now + 901_000)).toBe('Stale');
    expect(footballFreshness({ ...data, error: 'Failed', cached: true }, now)).toBe('Cached');
    expect(footballFreshness(undefined, now)).toBe('Unavailable');
    expect(footballFreshness({ ...data, fetchedAt: undefined }, now)).toBe('Unavailable');
    expect(footballFreshnessDetail(data, now)).toContain('Mon, 12 Oct 2026, 6:00 pm');
    expect(footballFreshnessDetail(data, now, fixture, true)).toBe('Updated · checked 6:00 pm');
    expect(footballFreshnessDetail({ ...data, fetchedAt: '2026-10-11T10:00Z' }, now, fixture, true)).toContain('11 Oct 2026');
  });
  it('never infers live or completed results when a cached kickoff passes', () => {
    const past = { ...fixture, date: '2026-10-12T08:00Z' };
    expect(footballMatchStatus(past, false, now)).toBe('Status unverified');
    expect(footballFreshness(data, now, past)).toBe('Unverified');
    expect(past.state).toBe('pre');
    expect(footballDashboard([past], new Set(['86']), new Set(), now).results).toEqual([]);
    const live = { ...past, state: 'in' as const, status: 'Live' };
    expect(footballMatchStatus(live, false, now)).toBe('LIVE');
    expect(footballMatchStatus(live, true, now)).toBe('Previously live');
    expect(footballFreshness({ ...data, matches: [live] }, now + 91_000, live)).toBe('Stale');
    const final = { ...past, state: 'post' as const, status: 'Full-time' };
    expect(footballMatchStatus(final, true, now)).toBe('Finished');
  });
  it('labels a favorite highlight separately from an earlier overall fixture', () => {
    const earlier = { ...fixture, id: 'eng.1:2', competition: 'eng.1', date: '2026-10-13T12:00Z', home: { id: '10', name: 'Other' }, away: { id: '11', name: 'Other' } };
    const dashboard = footballDashboard([earlier, fixture], new Set(['86']), new Set(['eng.1']), now);
    expect(dashboard.next).toEqual(fixture);
    expect(dashboard.nextLabel).toBe('Next match for your teams');
    expect(footballDashboard([earlier, fixture], new Set(), new Set(['esp.1']), now).nextLabel).toBe('Next match from your leagues');
    const overall = footballDashboard([fixture, earlier], new Set(), new Set(), now);
    expect(overall.next).toEqual(earlier);
    expect(overall.nextLabel).toBe('Next match');
  });
  it('prioritizes favorite results within each MYT day while newer days stay first', () => {
    const result = (id: string, date: string, favorite: boolean): FootballMatch => ({ ...fixture, id, date, competition: 'eng.1', state: 'post', status: 'Full-time', home: { id: favorite ? '86' : '10', name: 'Team' }, away: { id: '11', name: 'Team' } });
    const newest = result('newest', '2026-10-12T17:00Z', false); // 13 Oct in MYT.
    const favorite = result('favorite', '2026-10-12T01:00Z', true);
    const newerFavorite = result('newer-favorite', '2026-10-12T03:00Z', true);
    const sameDayOther = result('same-day-other', '2026-10-12T14:00Z', false);
    const oldFavorite = result('old-favorite', '2026-10-08T14:00Z', true);
    const matches = [oldFavorite, sameDayOther, favorite, newest, newerFavorite];
    const expected = ['newest', 'newer-favorite', 'favorite', 'same-day-other', 'old-favorite'];
    expect(footballDashboard(matches, new Set(['86']), new Set(['eng.1']), now).results.map(match => match.id)).toEqual(expected);
    expect(favoriteFootballGroups(matches, new Set(['86']), new Set(['eng.1']), now, true).results.map(match => match.id)).toEqual(expected);
    expect(matches[0]).toBe(oldFavorite); // Saved/provider input is never reordered in place.
  });
  it('shows only exceptional freshness warnings and concise provider-derived seasons', () => {
    expect(footballFreshnessWarning(data, now, fixture)).toBeUndefined();
    expect(footballFreshnessWarning({ ...data, cached: true }, now, fixture)).toBeUndefined();
    expect(footballFreshnessWarning({ ...data, error: 'Partial', cached: true }, now, fixture)).toBeUndefined();
    expect(footballFreshnessWarning(undefined, now, fixture)).toBe('Unavailable');
    expect(footballSeason('2026-27 English Premier League')).toBe('2026-27');
    expect(footballSeason('2026 / 2027 UEFA Champions League')).toBe('2026/2027');
    expect(footballSeason('2024 European Championship')).toBe('2024');
    expect(footballSeason()).toBe('Season unavailable');
    expect(footballCompetitionStatus({ ...data, matches: [{ ...fixture, date: '2026-10-12T01:00Z', state: 'post', status: 'Full-time' }] }, now)).toBe('Results today');
  });
  it('orders compact previews by live, today and next kickoff, keeps every fixture available and deduplicates', () => {
    const fixtures = Array.from({ length: 13 }, (_, index) => ({ ...fixture, id: `esp.1:${index + 1}`, date: new Date(now + (index + 1) * 86400_000).toISOString() }));
    const live = { ...fixture, id: 'esp.1:live', state: 'in' as const, date: '2026-10-11T15:00Z' };
    const today = { ...fixture, id: 'esp.1:today', date: '2026-10-12T12:00Z' };
    const old = { ...fixture, id: 'esp.1:old', date: '2026-10-10T12:00Z' };
    const result = { ...old, id: 'esp.1:result', state: 'post' as const, status: 'Full-time' };
    const other = { ...fixture, id: 'eng.1:other', competition: 'eng.1', home: { id: '10', name: 'Other' }, away: { id: '11', name: 'Other' } };
    const dashboard = footballDashboard([...fixtures, fixtures[0], live, today, old, result, other], new Set(['86', '83']), new Set(['eng.1']), now);
    expect(dashboard.teams.slice(0, 3).map(match => match.id)).toEqual([live.id, today.id, fixtures[0].id]);
    expect(dashboard.teams).toHaveLength(16);
    expect(dashboard.today).toContain(live); // Still live after midnight in MYT.
    expect(dashboard.next).toEqual(today);
    expect(dashboard.todayHighlights.map(match => match.id)).toEqual([live.id, today.id]);
    expect(dashboard.previews.teams.some(match => [live.id, today.id].includes(match.id))).toBe(false);
    expect(dashboard.results).toEqual([result]);
    expect(dashboard.needsConfirmation).toEqual([old]);
    expect(dashboard.following).toEqual([other]);
    const abandoned = { ...old, id: 'esp.1:abandoned', state: 'other' as const, status: 'Abandoned' };
    const reported = footballDashboard([abandoned], new Set(['86']), new Set(), now);
    expect(reported.needsConfirmation).toEqual([]);
    expect(reported.otherStatuses).toEqual([abandoned]);
  });
  it('keeps today’s results out of earlier-result previews without removing them from the full list', () => {
    const result = (id: string, date: string) => ({ ...fixture, id: `esp.1:${id}`, date, state: 'post' as const, status: 'Full-time' });
    const yesterday = result('yesterday', '2026-10-11T15:59Z');
    const today = result('midnight', '2026-10-11T16:00Z');
    const laterToday = result('morning', '2026-10-12T02:00Z');
    const original = [yesterday, today, laterToday];
    const dashboard = footballDashboard(original, new Set(['86']), new Set(), now);
    expect(dashboard.previews.results).toEqual([yesterday]);
    expect(dashboard.results).toHaveLength(3);
    expect(dashboard.today).toHaveLength(2);
    expect(original).toEqual([yesterday, today, laterToday]);
  });
});
