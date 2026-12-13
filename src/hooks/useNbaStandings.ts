import { useCallback, useEffect, useRef, useState } from 'react';
import { nbaStandingsValid } from '../utils/nbaStandings';
import type { NbaStandingsSnapshot, NbaStandingsView } from '../types/nbaStandings';

const nbaStandingsMemory = new Map<NbaStandingsView, NbaStandingsSnapshot>();
const nbaStandingsPending = new Map<NbaStandingsView, Promise<NbaStandingsSnapshot>>();
let nbaStandingsRetryAt = 0;
function readNbaStandings(view: NbaStandingsView, season?: string) {
  let saved = nbaStandingsMemory.get(view);
  if (!saved) {
    try { const raw: unknown = JSON.parse(localStorage.getItem(`lifecalc.nba.standings.v1.${view}`) ?? 'null'); if (nbaStandingsValid(raw) && raw.view === view) { saved = raw; nbaStandingsMemory.set(view, raw); } } catch { /* Storage may be unavailable. */ }
  }
  return saved && (!season || saved.season === season) ? saved : undefined;
}
async function loadNbaStandings(view: NbaStandingsView, season?: string, force = false) {
  const saved = readNbaStandings(view, season), now = Date.now();
  if (!force && saved && Date.parse(saved.refreshAt) > now) return saved;
  if (now < nbaStandingsRetryAt) throw new Error('Standings refresh is temporarily unavailable. Please try again shortly.');
  let pending = nbaStandingsPending.get(view);
  if (!pending) {
    pending = (async () => {
      const response = await fetch(`/api/nba/standings?view=${view}`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
      const retry = response.headers.get('retry-after');
      if (retry) {
        const delay = /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
        nbaStandingsRetryAt = Date.now() + Math.max(60_000, Number.isFinite(delay) ? delay : 60_000);
      }
      if (!response.ok) throw new Error('Standings could not be refreshed. Please try again shortly.');
      const value: unknown = await response.json();
      if (!nbaStandingsValid(value) || value.view !== view) throw new Error('The standings feed is incomplete.');
      const previous = readNbaStandings(view);
      if (previous && (value.seasonYear < previous.seasonYear || value.seasonYear === previous.seasonYear && Date.parse(value.fetchedAt) < Date.parse(previous.fetchedAt))) throw new Error('The standings feed is older than the saved table.');
      // Only age a response using HTTP headers; never make cached data appear newer.
      const date = Date.parse(response.headers.get('date') ?? ''), age = Number(response.headers.get('age') ?? 0);
      const effective = Math.min(Date.now(), Number.isFinite(date) ? date : Date.now()) - (Number.isFinite(age) && age > 0 ? age * 1000 : 0);
      const shift = Math.max(0, Date.parse(value.fetchedAt) - effective);
      const result = { ...value, fetchedAt: new Date(Date.parse(value.fetchedAt) - shift).toISOString(), refreshAt: new Date(Date.parse(value.refreshAt) - shift).toISOString() };
      nbaStandingsMemory.set(view, result);
      try { localStorage.setItem(`lifecalc.nba.standings.v1.${view}`, JSON.stringify(result)); } catch { /* Keep in memory. */ }
      return result;
    })().finally(() => nbaStandingsPending.delete(view));
    nbaStandingsPending.set(view, pending);
  }
  const result = await pending;
  if (season && result.season !== season) throw new Error('The standings and score feeds report different seasons. Try refreshing shortly.');
  return result;
}
export function useNbaStandings(view: NbaStandingsView, season?: string) {
  const [snapshot, setSnapshot] = useState(() => readNbaStandings(view, season));
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(() => { const saved = readNbaStandings(view, season); return !saved || Date.parse(saved.refreshAt) <= Date.now(); });
  const [now, setNow] = useState(Date.now);
  const mounted = useRef(false);
  const refresh = useCallback(async (force = false) => {
    if (mounted.current) setLoading(true);
    try { const result = await loadNbaStandings(view, season, force); if (mounted.current) { setSnapshot(result); setError(result.warning); } }
    catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : 'Standings are unavailable.'); }
    finally { if (mounted.current) { setLoading(false); setNow(Date.now()); } }
  }, [view, season]);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    void loadNbaStandings(view, season).then(result => {
      if (active) { setSnapshot(result); setError(result.warning); }
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : 'Standings are unavailable.');
    }).finally(() => {
      if (active) { setLoading(false); setNow(Date.now()); }
    });
    const update = () => { setNow(Date.now()); if (!document.hidden && Date.now() >= nbaStandingsRetryAt) void refresh(); };
    const timer = window.setInterval(update, 30_000);
    window.addEventListener('online', update); window.addEventListener('focus', update); document.addEventListener('visibilitychange', update);
    return () => { active = false; mounted.current = false; clearInterval(timer); window.removeEventListener('online', update); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); };
  }, [refresh, view, season]);
  return { snapshot, loading, error, now, retryAt: nbaStandingsRetryAt, refresh };
}
