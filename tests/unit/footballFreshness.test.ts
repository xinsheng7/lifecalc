import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOOTBALL_COMPETITIONS } from '../../src/data/footballCompetitions';
import { footballFreshness, footballIsStale, footballMatchIsStale, isFootballSnapshot } from '../../src/utils/football';
import { footballIntervals } from '../../src/utils/footballPolicy';
import { mergeFootballSnapshots } from '../../src/state/footballCache';
import type { FootballCompetitionData, FootballMatch, FootballSnapshot } from '../../src/types/football';

const now = Date.parse('2026-10-12T10:00Z');
const iso = (time = now) => new Date(time).toISOString();
const fixture: FootballMatch = { id: 'esp.1:1', competition: 'esp.1', date: iso(now + 86400_000), timeConfirmed: true, verification: 'reported', state: 'pre', status: 'Upcoming', home: { id: '86', name: 'Real Madrid' }, away: { id: '83', name: 'Barcelona' } };
const competition = (id = 'esp.1'): FootballCompetitionData => ({ id, fetchedAt: iso(), validation: 'passed', cached: false, stale: false, matches: [{ ...fixture, competition: id, id: `${id}:1` }] });
const snapshot = (): FootballSnapshot => ({ source: 'ESPN', checkedAt: iso(), windowStart: iso(now - 7 * 86400_000), windowEnd: iso(now + 31 * 86400_000), competitions: FOOTBALL_COMPETITIONS.map(item => competition(item.id)) });
function board(url: string) {
  const id = url.split('/soccer/')[1].split('/')[0];
  return { leagues: [{ slug: id }], events: [{ id: '1', date: fixture.date, competitions: [{ timeValid: true, status: { type: { name: 'STATUS_SCHEDULED', state: 'pre', completed: false } }, competitors: [
    { homeAway: 'home', score: '0', team: { id: '86', displayName: 'Real Madrid' } }, { homeAway: 'away', score: '0', team: { id: '83', displayName: 'Barcelona' } },
  ] }] }] };
}
beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(now); localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); localStorage.clear(); });

describe('Football freshness separates age, validation and attempts', () => {
  it('keeps valid cached data fresh after a failed attempt, then expires by its own clock', () => {
    const saved = { ...competition(), cached: true, lastAttempt: 'failed' as const, error: 'HTTP 503' };
    expect(footballFreshness(saved, now + 301_000)).toBe('Cached');
    expect(footballIsStale(saved, now + 301_000)).toBe(false);
    expect(footballFreshness(saved, now + 900_000)).toBe('Stale');
    expect(footballFreshness({ ...saved, validation: undefined }, now)).toBe('Unverified');
    expect(footballFreshness({ ...saved, fetchedAt: undefined }, now)).toBe('Unavailable');
  });
  it('ages live, upcoming and completed data independently, including mixed competitions', () => {
    const live = { ...fixture, state: 'in' as const, date: iso(now - 1000), home: { ...fixture.home, score: '1' }, away: { ...fixture.away, score: '0' } };
    const final = { ...live, state: 'post' as const, status: 'Full-time' };
    const mixed = { ...competition(), matches: [live, final, fixture] };
    expect(footballIntervals([live], now).refresh).toBe(60_000);
    expect(footballFreshness(mixed, now + 90_000)).toBe('Stale');
    expect(footballFreshness(mixed, now + 90_000, fixture)).toBe('Updated');
    expect(footballFreshness(mixed, now + 90_000, final)).toBe('Updated');
    expect(footballFreshness(mixed, now + 21600_000, final)).toBe('Stale');
    expect(footballMatchIsStale(mixed, now + 90_000, live)).toBe(true);
    expect(footballFreshness(mixed, now, { ...fixture, verification: undefined })).toBe('Unverified');
    expect(footballFreshness(mixed, now, { ...fixture, date: iso(now - 1) })).toBe('Unverified');
    expect(footballIntervals([{ ...fixture, date: iso(now + 1800_000) }], now).refresh).toBe(60_000);
  });
  it('uses the older HTTP cache time and rejects future or corrupt verification claims', () => {
    expect(footballFreshness({ ...competition(), providerResponseAt: iso(now - 900_000) }, now)).toBe('Stale');
    const future = snapshot(); future.competitions[0].fetchedAt = iso(now + 120_000);
    expect(isFootballSnapshot(future)).toBe(false);
    const incomplete = snapshot(); incomplete.competitions[0].matches[0].verification = undefined;
    expect(isFootballSnapshot(incomplete)).toBe(false);
    const missingScores = snapshot(); missingScores.competitions[0].matches[0].state = 'post';
    expect(isFootballSnapshot(missingScores)).toBe(false);
    const legacy = snapshot(); legacy.competitions.forEach(item => { delete item.validation; item.matches.forEach(match => { delete match.verification; }); });
    expect(isFootballSnapshot(legacy)).toBe(true); // Usable, explicitly unverified migration path.
    expect(footballFreshness(legacy.competitions[0], now)).toBe('Unverified');
  });
  it('merges each competition without losing browser data after a cold-server partial response', () => {
    const saved = snapshot(), next = snapshot();
    next.competitions[0] = { ...next.competitions[0], fetchedAt: undefined, validation: 'failed', matches: [], error: 'Offline' };
    next.competitions[1] = { ...next.competitions[1], matches: [] }; // Suspicious empty success.
    next.competitions[2] = { ...next.competitions[2], fetchedAt: iso(now + 60_000) };
    const merged = mergeFootballSnapshots(saved, next, now + 60_000);
    expect(merged.competitions[0].matches).toEqual(saved.competitions[0].matches);
    expect(merged.competitions[0].fetchedAt).toBe(iso());
    expect(merged.competitions[1].error).toContain('incomplete');
    expect(merged.competitions[2].fetchedAt).toBe(iso(now + 60_000));
    expect(saved.competitions.every(item => !item.error)).toBe(true);
  });
});

describe('Football proxy validation, rate limits and concurrency', () => {
  async function setup() {
    const { handleFootballRequest } = await import('../../src/server/footballProxy');
    const fetcher = vi.fn(async (url: string) => Response.json(board(url)));
    vi.stubGlobal('fetch', fetcher);
    const request = async () => await (await handleFootballRequest(new Request('http://localhost/api/football'))).json() as FootballSnapshot;
    return { fetcher, request };
  }
  it('shares concurrent requests, records only real attempts, and reuses unchanged valid data', async () => {
    const { fetcher, request } = await setup();
    const [first, shared] = await Promise.all([request(), request()]);
    expect(shared).toEqual(first); expect(fetcher).toHaveBeenCalledTimes(20);
    expect(first.competitions.every(item => item.validation === 'passed' && item.lastAttempt === 'success')).toBe(true);
    vi.setSystemTime(now + 30_000);
    const cached = await request();
    expect(cached.checkedAt).not.toBe(first.checkedAt); // Response generation is not a provider check.
    expect(cached.competitions.every(item => item.fetchedAt === iso() && item.attemptedAt === iso() && item.cached)).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(20);
  });
  it.each(['missing status', 'missing score', 'malformed event', 'empty response', 'wrong league', 'second month failure'])(
    'retains the complete validated schedule on %s without invalidating other competitions', async reason => {
      const { fetcher, request } = await setup(); const first = await request();
      vi.setSystemTime(now + 301_000);
      fetcher.mockImplementation(async (url: string) => {
        const value = board(url);
        if (!url.includes('/esp.1/')) return Response.json(value);
        if (reason === 'second month failure') return url.includes('202611') ? new Response('', { status: 503 }) : Response.json(value);
        if (reason === 'missing status') delete (value.events[0].competitions[0] as { status?: unknown }).status;
        if (reason === 'missing score') { value.events[0].competitions[0].status.type = { name: 'STATUS_FULL_TIME', state: 'post', completed: true }; delete (value.events[0].competitions[0].competitors[0] as { score?: string }).score; }
        if (reason === 'malformed event') value.events[0].date = 'invalid';
        if (reason === 'empty response') value.events = [];
        if (reason === 'wrong league') value.leagues[0].slug = 'wrong';
        return Response.json(value);
      });
      const next = await request(), old = first.competitions.find(item => item.id === 'esp.1')!, fallback = next.competitions.find(item => item.id === 'esp.1')!;
      expect(fallback.matches).toEqual(old.matches); expect(fallback.fetchedAt).toBe(old.fetchedAt);
      expect(fallback.lastAttempt).toBe('failed'); expect(fallback.error).toBeTruthy();
      expect(footballFreshness(fallback, Date.now())).toBe('Cached');
      expect(next.competitions.filter(item => item.id !== 'esp.1').every(item => item.fetchedAt === iso(Date.now()) && !item.error)).toBe(true);
      const calls = fetcher.mock.calls.length; await request(); expect(fetcher).toHaveBeenCalledTimes(calls);
      vi.setSystemTime(now + 362_000); fetcher.mockImplementation(async url => Response.json(board(url)));
      const recovered = await request();
      expect(recovered.competitions.find(item => item.id === 'esp.1')?.error).toBeUndefined();
    });
  it('respects Retry-After across competitions, preserves data and does not retry on every click', async () => {
    const { fetcher, request } = await setup(); await request();
    vi.setSystemTime(now + 301_000); fetcher.mockClear();
    fetcher.mockImplementation(async () => new Response('', { status: 429, headers: { 'Retry-After': '120' } }));
    const limited = await request();
    expect(fetcher.mock.calls.length).toBeLessThanOrEqual(4);
    expect(limited.competitions.every(item => item.lastAttempt === 'failed' && item.fetchedAt === iso() && footballFreshness(item, Date.now()) === 'Cached')).toBe(true);
    const count = fetcher.mock.calls.length; await request(); vi.setSystemTime(now + 420_000); await request();
    expect(fetcher).toHaveBeenCalledTimes(count);
    vi.setSystemTime(now + 422_000); fetcher.mockImplementation(async url => Response.json(board(url)));
    expect((await request()).competitions.every(item => item.lastAttempt === 'success')).toBe(true);
  });
  it('uses Date and Age headers without treating them as match-update timestamps', async () => {
    const { fetcher, request } = await setup();
    fetcher.mockImplementation(async url => Response.json(board(url), { headers: { Date: new Date(now - 900_000).toUTCString(), Age: '900' } }));
    const result = await request();
    expect(result.competitions[0].fetchedAt).toBe(iso());
    expect(result.competitions[0].providerResponseAt).toBe(iso(now - 900_000));
    expect(footballFreshness(result.competitions[0], now)).toBe('Stale');
  });
  it('shares the rate-limit cooldown with the team directory and honors HTTP-date Retry-After', async () => {
    const { fetcher, request } = await setup();
    fetcher.mockImplementation(async () => new Response('', { status: 429, headers: { 'Retry-After': new Date(now + 180_000).toUTCString() } }));
    await request(); const calls = fetcher.mock.calls.length;
    const { handleFootballTeamsRequest } = await import('../../src/server/footballTeams');
    expect((await handleFootballTeamsRequest()).status).toBe(502);
    expect(fetcher).toHaveBeenCalledTimes(calls);
    vi.setSystemTime(now + 181_000); fetcher.mockImplementation(async url => Response.json(board(url)));
    expect((await request()).competitions.every(item => item.validation === 'passed')).toBe(true);
  });
  it('bounds provider concurrency even when schedules and directories load together', async () => {
    const { fetchFootballProvider } = await import('../../src/server/footballProvider');
    const releases: (() => void)[] = []; let active = 0, peak = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      active++; peak = Math.max(peak, active);
      await new Promise<void>(resolve => releases.push(resolve));
      active--; return Response.json({});
    }));
    const pending = Array.from({ length: 10 }, (_, index) => fetchFootballProvider(`https://site.api.espn.com/test/${index}`));
    expect(active).toBe(4);
    for (let round = 0; round < 3; round++) { releases.splice(0).forEach(release => release()); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
    await Promise.all(pending); expect(peak).toBe(4);
  });
});

describe('Browser request sharing and stable failure persistence', () => {
  it('shares requests and preserves successful timestamps across failure, navigation and reload cache reads', async () => {
    const { refreshFootballSnapshot, readFootballCache } = await import('../../src/state/footballCache');
    const fetcher = vi.fn(async () => Response.json(snapshot())); vi.stubGlobal('fetch', fetcher);
    const [first, shared] = await Promise.all([refreshFootballSnapshot(true), refreshFootballSnapshot(true)]);
    expect(first).toEqual(shared); expect(fetcher).toHaveBeenCalledTimes(1);
    await refreshFootballSnapshot(); expect(fetcher).toHaveBeenCalledTimes(1);
    vi.setSystemTime(now + 301_000); fetcher.mockRejectedValue(new Error('Network offline'));
    const failed = await refreshFootballSnapshot(true);
    expect(failed.refreshError).toContain('offline'); expect(failed.refreshAttemptAt).toBe(iso(Date.now()));
    expect(failed.competitions.every(item => item.fetchedAt === iso() && footballFreshness(item, Date.now()) === 'Cached')).toBe(true);
    expect(readFootballCache()).toEqual(failed);
    vi.resetModules(); const reloaded = await import('../../src/state/footballCache');
    expect((await reloaded.refreshFootballSnapshot()).refreshError).toContain('offline'); expect(fetcher).toHaveBeenCalledTimes(2);
    vi.setSystemTime(now + 901_000);
    expect(footballFreshness(reloaded.readFootballCache()!.competitions[0], Date.now())).toBe('Stale');
    fetcher.mockImplementation(async () => Response.json({ ...snapshot(), checkedAt: iso(Date.now()), competitions: snapshot().competitions.map(item => ({ ...item, fetchedAt: iso(Date.now()) })) }));
    expect((await reloaded.refreshFootballSnapshot(true)).refreshError).toBeUndefined();
  });
  it('honors an API Retry-After even on manual refresh and after reload', async () => {
    const { refreshFootballSnapshot } = await import('../../src/state/footballCache');
    const fetcher = vi.fn(async () => Response.json(snapshot())); vi.stubGlobal('fetch', fetcher);
    await refreshFootballSnapshot(true);
    fetcher.mockImplementation(async () => new Response('{}', { status: 429, headers: { 'Retry-After': '120' } }));
    const limited = await refreshFootballSnapshot(true);
    expect(limited.refreshRetryAt).toBe(iso(now + 120_000));
    await refreshFootballSnapshot(true); expect(fetcher).toHaveBeenCalledTimes(2);
    vi.resetModules(); const reloaded = await import('../../src/state/footballCache');
    await reloaded.refreshFootballSnapshot(true); expect(fetcher).toHaveBeenCalledTimes(2);
    vi.setSystemTime(now + 121_000); await reloaded.refreshFootballSnapshot(true); expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
