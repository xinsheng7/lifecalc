import { useCallback, useEffect, useRef, useState } from 'react';
import type { NbaSnapshot } from '../types/nba';
import { nbaIsStale, nbaSnapshotValid } from '../utils/nba';

const NBA_CACHE_KEY = 'lifecalc.nba.v1';
const NBA_RETRY_KEY = 'lifecalc.nba.retryAt';
const nbaMemory = new Map<boolean, NbaSnapshot>();
const nbaPending = new Map<boolean, Promise<NbaSnapshot>>();
let nbaRetryAt = 0;
function readNbaCache(season = false) {
  if (nbaMemory.has(season)) return nbaMemory.get(season);
  try { const saved: unknown = JSON.parse(localStorage.getItem(NBA_CACHE_KEY + (season ? '.season' : '')) ?? 'null'); if (nbaSnapshotValid(saved)) nbaMemory.set(season, saved); } catch { /* Storage may be unavailable. */ }
  return nbaMemory.get(season);
}
function nbaCooldown() {
  try { const saved = Number(localStorage.getItem(NBA_RETRY_KEY)); if (Number.isFinite(saved)) nbaRetryAt = Math.max(nbaRetryAt, Math.min(saved, Date.now() + 3_600_000)); } catch { /* Memory fallback. */ }
  return nbaRetryAt;
}
function saveNbaCooldown(until: number) {
  nbaRetryAt = until;
  try { localStorage.setItem(NBA_RETRY_KEY, String(until)); } catch { /* Memory fallback. */ }
}
async function loadNbaScores(force: boolean, season: boolean) {
  const now = Date.now();
  if (now < nbaCooldown()) throw new Error(`Refresh available after ${new Intl.DateTimeFormat('en-MY', { timeZone: 'Asia/Kuala_Lumpur', hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(nbaRetryAt)} MYT.`);
  const saved = readNbaCache(season);
  // Refresh legacy snapshots to populate current-phase metadata and finished-game leaders.
  const needsMetadata = saved?.currentPhase === undefined || saved?.coverage === undefined || saved?.games.some(game => !game.seasonType || game.state === 'post' && (!game.home.leaders || !game.away.leaders));
  if (!force && saved && !nbaIsStale(saved, now) && !needsMetadata) return saved;
  const pending = nbaPending.get(season); if (pending) return pending;
  const task = (async () => {
    const response = await fetch(season ? '/api/nba?range=season' : '/api/nba', { cache: 'no-store', signal: AbortSignal.timeout(season ? 60_000 : 25_000) });
    const retry = response.headers.get('retry-after');
    if (retry) {
      const delay = /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
      saveNbaCooldown(Date.now() + Math.max(60_000, Number.isFinite(delay) ? delay : 60_000));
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
    try { localStorage.setItem(NBA_CACHE_KEY + (season ? '.season' : ''), JSON.stringify(snapshot)); } catch { /* Keep the validated in-memory data. */ }
    return snapshot;
  })().catch(error => { if (nbaRetryAt <= Date.now()) saveNbaCooldown(Date.now() + 60_000); throw error; }).finally(() => { nbaPending.delete(season); });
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
    if (busy.current) return;
    const token = ++requestId.current;
    busy.current = true;
    if (mounted.current) setLoading(true);
    try { const value = await loadNbaScores(force, season); if (mounted.current && token === requestId.current) setReport({ season, snapshot: value, error: value.warning }); }
    catch (reason) { if (mounted.current && token === requestId.current) setReport(previous => ({ season, snapshot: previous.season === season ? previous.snapshot : readNbaCache(season), error: reason instanceof Error ? reason.message : 'NBA data is unavailable.' })); }
    finally { if (token === requestId.current) { busy.current = false; if (mounted.current) { setLoading(false); setNow(Date.now()); } } }
  }, [season]);
  useEffect(() => {
    mounted.current = true;
    busy.current = false;
    ++requestId.current;
    const update = () => { setNow(Date.now()); if (!document.hidden && Date.now() >= nbaCooldown()) void refresh(); };
    void refresh();
    const timer = window.setInterval(update, 30_000);
    window.addEventListener('online', update); window.addEventListener('focus', update); document.addEventListener('visibilitychange', update);
    return () => { mounted.current = false; clearInterval(timer); window.removeEventListener('online', update); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); };
  }, [refresh, season]);
  return { snapshot, loading, error, now, refresh, retryAt: nbaRetryAt };
}
