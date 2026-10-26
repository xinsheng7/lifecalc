import type { FootballCompetitionData, FootballSnapshot } from '../types/football';
import { FOOTBALL_CACHE_KEY, isFootballSnapshot } from '../utils/football';
import { footballDataTime, footballIntervals } from '../utils/footballPolicy';

export function readFootballCache(): FootballSnapshot | undefined {
  try { const saved: unknown = JSON.parse(localStorage.getItem(FOOTBALL_CACHE_KEY) ?? 'null'); return isFootballSnapshot(saved) ? saved : undefined; } catch { return undefined; }
}

export function cachedFootballSnapshot(snapshot: FootballSnapshot): FootballSnapshot {
  return { ...snapshot, competitions: snapshot.competitions.map(item => ({ ...item, cached: !!item.fetchedAt })) };
}

// A restarted proxy/Worker may have less data than this browser. Merge per
// competition, never throwing away a validated snapshot for an empty failure.
export function mergeFootballSnapshots(previous: FootballSnapshot | undefined, next: FootballSnapshot, now: number): FootballSnapshot {
  return { ...next, competitions: next.competitions.map(item => {
    const saved = previous?.competitions.find(old => old.id === item.id);
    if (!saved?.fetchedAt || saved.validation !== 'passed') return item;
    const ids = new Set(item.matches.map(match => match.id));
    const missing = saved.matches.some(match => Date.parse(match.date) >= Date.parse(next.windowStart) && Date.parse(match.date) < Date.parse(next.windowEnd) && !ids.has(match.id));
    if (!item.fetchedAt || item.validation !== 'passed' || Date.parse(item.fetchedAt) > now + 60_000 || footballDataTime(item) < footballDataTime(saved) || missing) {
      return { ...saved, cached: true, attemptedAt: item.attemptedAt ?? next.refreshAttemptAt, lastAttempt: 'failed', retryAt: item.retryAt,
        error: item.error ?? 'The new response was incomplete or older. Keeping the last validated schedule.' } satisfies FootballCompetitionData;
    }
    return item;
  }) };
}

let pending: Promise<FootballSnapshot> | undefined;
export function refreshFootballSnapshot(force = false): Promise<FootballSnapshot> {
  if (pending) return pending;
  const saved = readFootballCache(), now = Date.now();
  if (saved?.refreshRetryAt && Date.parse(saved.refreshRetryAt) > now) return Promise.resolve(cachedFootballSnapshot(saved));
  if (!force && saved && (saved.refreshError && now - Date.parse(saved.refreshAttemptAt ?? '') < 60_000 || saved.competitions.every(item => item.validation === 'passed' && item.fetchedAt &&
    (item.retryAt && Date.parse(item.retryAt) > now || now - footballDataTime(item) < footballIntervals(item.matches, now).refresh)))) return Promise.resolve(cachedFootballSnapshot(saved));
  const attemptedAt = new Date(now).toISOString();
  pending = (async () => {
    let result: FootballSnapshot;
    let refreshRetryAt: string | undefined;
    try {
      const response = await fetch('/api/football', { cache: 'no-store', signal: AbortSignal.timeout(65_000) });
      if (!response.ok && response.headers.has('retry-after')) {
        const value = response.headers.get('retry-after')!;
        const retry = /^\d+$/.test(value) ? Date.now() + Number(value) * 1000 : Date.parse(value);
        if (Number.isFinite(retry)) refreshRetryAt = new Date(Math.max(Date.now() + 60_000, retry)).toISOString();
      }
      const value: unknown = await response.json();
      if (!response.ok || !isFootballSnapshot(value)) throw new Error(response.status === 429 ? 'Provider request limit reached. Please wait before refreshing again.' : 'Could not update football data. Check your connection and try Refresh again.');
      result = mergeFootballSnapshots(saved, { ...value, refreshAttemptAt: attemptedAt, refreshError: undefined, refreshRetryAt: undefined }, Date.now());
    } catch (error) {
      if (!saved) throw error;
      result = { ...cachedFootballSnapshot(saved), refreshAttemptAt: attemptedAt, refreshRetryAt, refreshError: error instanceof Error ? error.message : 'Could not update football data.' };
    }
    try { localStorage.setItem(FOOTBALL_CACHE_KEY, JSON.stringify(result)); } catch { /* Optional cache; saved favorites use StorageClient separately. */ }
    return result;
  })().finally(() => { pending = undefined; });
  return pending;
}
