import { afterEach, describe, expect, it, vi } from 'vitest';
import { footballCompetitionStatus, footballGroups, footballIsStale, footballMatchStatus, isFootballSnapshot, mytDay } from '../../src/utils/football';
import { footballWindow, normalizeFootballEvent } from '../../src/server/footballProxy';
import type { FootballCompetitionData, FootballMatch } from '../../src/types/football';

const now = Date.parse('2026-10-12T00:00:00Z');
const match: FootballMatch = { id: 'eng.1:1', competition: 'eng.1', date: '2026-10-11T17:00Z', timeConfirmed: true, verification: 'reported', home: { name: 'Home' }, away: { name: 'Away' }, state: 'pre', status: 'Upcoming' };
const data: FootballCompetitionData = { id: 'eng.1', fetchedAt: new Date(now).toISOString(), cached: false, stale: false, validation: 'passed', matches: [] };
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Football time and truthful statuses', () => {
  it('uses the Malaysia day rather than UTC or the browser timezone', () => {
    expect(mytDay(match.date)).toBe('2026-10-12');
    const groups = footballGroups([match, { ...match, id: '2', date: '2026-10-12T18:00Z' }], now);
    expect(groups.today).toHaveLength(1); expect(groups.upcoming).toHaveLength(1);
  });
  it('never treats the season edition as a live match', () => {
    expect(footballCompetitionStatus({ ...data, edition: '2026-27 Premier League' }, now)).toBe('No fixtures in next 30 days');
    expect(footballCompetitionStatus({ ...data, matches: [{ ...match, date: '2026-10-17T12:00Z' }] }, now)).toBe('Upcoming matches');
  });
  it('stops presenting old in-play snapshots as live', () => {
    const live = { ...match, state: 'in' as const, status: 'Live' };
    const previous = { ...data, matches: [live] };
    expect(footballIsStale(previous, now + 91_000)).toBe(true);
    expect(footballCompetitionStatus(previous, now + 91_000)).toContain('Previously live');
    expect(footballMatchStatus(live, true)).toBe('Previously live');
    expect(footballMatchStatus({ ...live, status: 'Half-time' }, false)).toBe('Half-time');
  });
  it('does not assert a fixture break from a stale or unavailable feed', () => {
    expect(footballCompetitionStatus({ ...data, stale: true }, now)).toBe('Schedule needs refresh');
    expect(footballCompetitionStatus({ ...data, fetchedAt: undefined }, now)).toBe('Data unavailable');
    expect(isFootballSnapshot({ source: 'ESPN', competitions: [{}] })).toBe(false);
  });
  it('queries all UTC months spanning the MYT coverage window at year boundaries', () => {
    const window = footballWindow(Date.parse('2027-01-01T00:00Z'));
    expect(window.months).toEqual(['202612', '202701']);
    expect(window.start).toBe(Date.parse('2026-12-24T16:00Z'));
    expect(window.end).toBe(Date.parse('2027-01-31T16:00Z'));
    // The final UTC month can contain only part of its first day in MYT.
    expect(footballWindow(Date.parse('2026-10-02T00:00Z')).months).toEqual(['202609', '202610', '202611']);
  });
});

describe('ESPN football normalization', () => {
  const event = { id: '123', date: match.date, competitions: [{ timeValid: true, status: { type: { name: 'STATUS_SCHEDULED', state: 'pre', completed: false } }, competitors: [
    { homeAway: 'away', score: '0', team: { displayName: 'Away' } }, { homeAway: 'home', score: '0', team: { displayName: 'Home' } },
  ] }] };
  it('finds home/away by field and hides provider placeholder zero scores for fixtures', () => {
    const normalized = normalizeFootballEvent(event, 'eng.1')!;
    expect(normalized.home.name).toBe('Home'); expect(normalized.home.score).toBeUndefined();
    expect(normalized.state).toBe('pre');
  });
  it('preserves postponed and extra-time status without calling every post-state match full-time', () => {
    const postponed = structuredClone(event); postponed.competitions[0].status.type = { name: 'STATUS_POSTPONED', state: 'post', completed: false };
    expect(normalizeFootballEvent(postponed, 'eng.1')?.state).toBe('other');
    const final = { ...event, competitions: [{ ...event.competitions[0], status: { type: { name: 'STATUS_FINAL_AET', state: 'post', completed: true } } }] };
    expect(normalizeFootballEvent(final, 'eng.1')?.status).toBe('Full-time · extra time');
  });
  it('rejects malformed events and unsafe provider links', () => {
    expect(normalizeFootballEvent({ id: 'bad' }, 'eng.1')).toBeUndefined();
    expect(normalizeFootballEvent({ ...event, links: [{ rel: ['summary'], href: 'javascript:alert(1)' }] }, 'eng.1')?.link).toBeUndefined();
  });
  it('requires explicit verification fields and timezone, and does not assume an omitted kickoff confirmation', () => {
    const missing = { ...event, competitions: [{ ...event.competitions[0], timeValid: undefined, status: { type: { name: 'STATUS_SCHEDULED', state: 'pre' } } }] };
    expect(normalizeFootballEvent(missing, 'eng.1')).toMatchObject({ verification: 'unverified', timeConfirmed: false, state: 'other' });
    expect(normalizeFootballEvent({ ...event, date: '2026-10-12T17:00' }, 'eng.1')).toBeUndefined();
    const cancelled = { ...event, competitions: [{ ...event.competitions[0], status: { type: { name: 'STATUS_CANCELLED', state: 'post', completed: false, description: 'Cancelled' } }, competitors: event.competitions[0].competitors.map(team => ({ ...team, score: undefined })) }] };
    expect(normalizeFootballEvent(cancelled, 'eng.1')).toMatchObject({ verification: 'reported', state: 'other', status: 'Cancelled' });
  });
});

describe('Football proxy caching and errors', () => {
  it('shares requests, reuses cache, labels stale fallback and recovers', async () => {
    vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(now);
    const { handleFootballRequest } = await import('../../src/server/footballProxy');
    const fetcher = vi.fn(async (url: string) => {
      const id = url.split('/soccer/')[1].split('/')[0];
      return Response.json({ leagues: [{ slug: id, season: { displayName: 'Provider edition' } }], events: [] });
    });
    vi.stubGlobal('fetch', fetcher);
    const request = () => handleFootballRequest(new Request('http://localhost/api/football'));
    const [first, shared] = await Promise.all([request(), request()]);
    expect(first.status).toBe(200); expect(await shared.json()).toEqual(await first.json());
    expect(fetcher).toHaveBeenCalledTimes(20);
    const cached = await (await request()).json();
    expect(cached.competitions.every((item: FootballCompetitionData) => item.cached)).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(20);
    vi.setSystemTime(now + 3601_000);
    fetcher.mockRejectedValue(new Error('Offline'));
    const stale = await (await request()).json();
    expect(stale.competitions.every((item: FootballCompetitionData) => item.cached && item.error)).toBe(true);
    expect(stale.competitions[0].fetchedAt).toBe(cached.competitions[0].fetchedAt);
    fetcher.mockImplementation(async (url: string) => Response.json({ leagues: [{ slug: url.split('/soccer/')[1].split('/')[0] }], events: [] }));
    vi.setSystemTime(now + 3662_000);
    const recovered = await (await request()).json();
    expect(recovered.competitions.every((item: FootballCompetitionData) => !item.stale && !item.error)).toBe(true);
  });
  it('returns an honest error with no cache, validates responses and restricts methods', async () => {
    vi.resetModules();
    const { handleFootballRequest } = await import('../../src/server/footballProxy');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ events: [] })));
    expect((await handleFootballRequest(new Request('http://localhost/api/football'))).status).toBe(502);
    expect((await handleFootballRequest(new Request('http://localhost/api/football', { method: 'POST' }))).status).toBe(405);
    expect((await handleFootballRequest(new Request('http://localhost/api/football/arbitrary'))).status).toBe(404);
  });
});
