import { useCallback, useEffect, useRef, useState } from 'react';
import type { NbaSnapshot } from '../types/nba';
import { nbaIsStale, nbaSnapshotValid } from '../utils/nba';

const NBA_CACHE_KEY = 'lifecalc.nba.v1';
const NBA_RETRY_KEY = 'lifecalc.nba.retryAt';
const nbaMemory = new Map<boolean, NbaSnapshot>();
const nbaPending = new Map<boolean, Promise<NbaSnapshot>>();
const nbaRetryAt = new Map<boolean, number>();
const nbaLastError = new Map<boolean, string>();
const nbaRetryKey = (season: boolean) => NBA_RETRY_KEY + (season ? '.season' : '');
function readNbaCache(season = false) {
  if (nbaMemory.has(season)) return nbaMemory.get(season);
  try { const saved: unknown = JSON.parse(localStorage.getItem(NBA_CACHE_KEY + (season ? '.season' : '')) ?? 'null'); if (nbaSnapshotValid(saved)) nbaMemory.set(season, saved); } catch { /* Storage may be unavailable. */ }
  return nbaMemory.get(season);
}
function nbaCooldown(season: boolean) {
  let until = nbaRetryAt.get(season) ?? 0;
  try {
    const saved = Number(localStorage.getItem(nbaRetryKey(season)));
    if (Number.isFinite(saved)) {
      until = Math.max(until, Math.min(saved, Date.now() + 3_600_000));
      nbaRetryAt.set(season, until);
    }
  } catch { /* Memory fallback. */ }
  return until;
}
function saveNbaCooldown(season: boolean, until: number, reason?: string) {
  nbaRetryAt.set(season, until);
  if (reason) nbaLastError.set(season, reason);
  try { localStorage.setItem(nbaRetryKey(season), String(until)); } catch { /* Memory fallback. */ }
}
function clearNbaCooldown(season: boolean) {
  nbaRetryAt.delete(season);
  nbaLastError.delete(season);
  try { localStorage.removeItem(nbaRetryKey(season)); } catch { /* Memory fallback. */ }
}
async function loadNbaScores(force: boolean, season: boolean) {
  const now = Date.now();
  const saved = readNbaCache(season);
  const until = nbaCooldown(season);
  if (now < until) {
    if (!force && saved) return saved;
    const reason = nbaLastError.get(season);
    const time = new Intl.DateTimeFormat('en-MY', { timeZone: 'Asia/Kuala_Lumpur', hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(until);
    throw new Error(`${reason ? `${reason} ` : ''}Refresh available after ${time} MYT.`);
  }
  // Refresh legacy snapshots to populate current-phase metadata and finished-game leaders.
  const needsMetadata = saved?.teamCoverage !== 'league' || saved?.currentPhase === undefined || saved?.coverage === undefined || saved?.games.some(game => !game.seasonType || game.state === 'post' && (!game.home.leaders || !game.away.leaders));
  if (!force && saved && !nbaIsStale(saved, now) && !needsMetadata) return saved;
  const pending = nbaPending.get(season); if (pending) return pending;
  const task = (async () => {
    const response = await fetch(season ? '/api/nba?range=season' : '/api/nba', { cache: 'no-store', signal: AbortSignal.timeout(season ? 60_000 : 25_000) });
    const retry = response.headers.get('retry-after');
    if (retry) {
      const delay = /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
      saveNbaCooldown(season, Date.now() + Math.max(60_000, Number.isFinite(delay) ? delay : 60_000));
    }
    if (!response.ok) throw new Error('NBA scores could not be refreshed. Please try again shortly.');
    const value: unknown = await response.json();
    if (!nbaSnapshotValid(value)) throw new Error('The NBA feed is incomplete. Keeping the last validated schedule.');
    if (season && value.coverage !== 'season') throw new Error('The full season is not available. Try the 30-day range.');
    const previous = readNbaCache(season);
    if (previous && (Date.parse(value.fetchedAt) < Date.parse(previous.fetchedAt) || previous.games.some(game => Date.parse(game.date) >= Date.parse(value.windowStart) && Date.parse(game.date) < Date.parse(value.windowEnd) && !value.games.some(current => current.id === game.id)))) throw new Error('The NBA feed is older or missing games. Keeping the last validated schedule.');
    // HTTP cache age can only make the snapshot older, never fresher.
    const httpDate = Date.parse(response.headers.get('date') ?? ''), age = Number(response.headers.get('age') ?? 0);
    const effective = Math.min(Date.now(), Number.isFinite(httpDate) ? httpDate : Date.now()) - (Number.isFinite(age) && age > 0 ? age * 1000 : 0);
    const shift = Math.max(0, Date.parse(value.fetchedAt) - effective);
    const snapshot = { ...value, fetchedAt: new Date(Date.parse(value.fetchedAt) - shift).toISOString(), refreshAt: new Date(Date.parse(value.refreshAt) - shift).toISOString() };
    nbaMemory.set(season, snapshot);
    if (!snapshot.warning) clearNbaCooldown(season);
    else if (snapshot.warning) nbaLastError.set(season, snapshot.warning);
    try { localStorage.setItem(NBA_CACHE_KEY + (season ? '.season' : ''), JSON.stringify(snapshot)); } catch { /* Keep the validated in-memory data. */ }
    return snapshot;
  })().catch(error => {
    const reason = error instanceof Error ? error.message : 'NBA data is unavailable.';
    saveNbaCooldown(season, Math.max(nbaCooldown(season), Date.now() + 60_000), reason);
    throw error;
  }).finally(() => { nbaPending.delete(season); });
  nbaPending.set(season, task);
  return task;
}
export function useNbaScores(season = false) {
  const [report, setReport] = useState<{ season: boolean; snapshot?: NbaSnapshot; error?: string }>(() => ({ season, snapshot: readNbaCache(season) }));
  const snapshot = report.season === season ? report.snapshot : readNbaCache(season);
  const error = report.season === season ? report.error : undefined;
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now);
  const mounted = useRef(false), requestId = useRef(0), busy = useRef(false);
  const refresh = useCallback(async (force = false) => {
    if (busy.current) return false;
    const token = ++requestId.current;
    busy.current = true;
    if (mounted.current) setLoading(true);
    try { const value = await loadNbaScores(force, season); if (mounted.current && token === requestId.current) setReport({ season, snapshot: value, error: value.warning }); return !value.warning; }
    catch (reason) { if (mounted.current && token === requestId.current) setReport(previous => ({ season, snapshot: previous.season === season ? previous.snapshot : readNbaCache(season), error: reason instanceof Error ? reason.message : 'NBA data is unavailable.' })); return false; }
    finally { if (token === requestId.current) { busy.current = false; if (mounted.current) { setLoading(false); setNow(Date.now()); } } }
  }, [season]);
  const retryAt = nbaCooldown(season);
  useEffect(() => {
    mounted.current = true;
    busy.current = false;
    ++requestId.current;
    const update = () => { setNow(Date.now()); if (!document.hidden && Date.now() >= nbaCooldown(season)) void refresh(); };
    void refresh();
    const timer = window.setInterval(update, 30_000);
    window.addEventListener('online', update); window.addEventListener('focus', update); document.addEventListener('visibilitychange', update);
    return () => { mounted.current = false; clearInterval(timer); window.removeEventListener('online', update); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); };
  }, [refresh, season]);
  useEffect(() => {
    if (retryAt <= now) return;
    const delay = Math.max(50, retryAt - Date.now() + 50);
    const timer = window.setTimeout(() => {
      setNow(Date.now());
      if (!document.hidden) void refresh();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [retryAt, now, refresh]);
  return { snapshot, loading, error, now, refresh, retryAt };
}
