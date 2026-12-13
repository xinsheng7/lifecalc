import { useCallback, useEffect, useState } from 'react';
import type { BadmintonResultsSnapshot } from '../types/badmintonResults';
import { BADMINTON_RESULTS_REFRESH_MS, badmintonResultsValid } from '../utils/badmintonResults';

const BADMINTON_RESULTS_CACHE = 'lifecalc.badminton.results.v1';
const badmintonResultsMemory = new Map<string, BadmintonResultsSnapshot>();
const badmintonResultsPending = new Map<string, Promise<BadmintonResultsSnapshot>>();
const badmintonResultsRetry = new Map<string, number>();
function readResults(id: string) {
  if (!badmintonResultsMemory.has(id)) {
    try {
      const entries: unknown = JSON.parse(localStorage.getItem(BADMINTON_RESULTS_CACHE) ?? '[]');
      if (Array.isArray(entries)) for (const value of entries.slice(-6)) if (value?.tournamentId && badmintonResultsValid(value, value.tournamentId)) badmintonResultsMemory.set(value.tournamentId, { ...value, cached: true });
    } catch { /* The last public result report is optional. */ }
  }
  return badmintonResultsMemory.get(id);
}
function loadResults(id: string, force = false) {
  const current = badmintonResultsPending.get(id); if (current) return current;
  if ((badmintonResultsRetry.get(id) ?? 0) > Date.now()) return Promise.reject(new Error('Results could not be refreshed. Please try again shortly.'));
  const task = (async () => {
    const response = await fetch(`/api/badminton/results?id=${encodeURIComponent(id)}${force ? '&refresh=1' : ''}`, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    const body: unknown = await response.json();
    if (!response.ok) throw new Error(body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' ? body.error : 'Results are temporarily unavailable.');
    if (!badmintonResultsValid(body, id)) throw new Error('The result report could not be verified.');
    const previous = readResults(id);
    if (previous && (Date.parse(body.sourceUpdatedAt) < Date.parse(previous.sourceUpdatedAt) || Date.parse(body.fetchedAt) < Date.parse(previous.fetchedAt))) throw new Error('An older report was returned. Keeping the saved results.');
    if (body.warning) badmintonResultsRetry.set(id, Date.now() + 60_000);
    badmintonResultsMemory.delete(id); badmintonResultsMemory.set(id, body);
    while (badmintonResultsMemory.size > 6) badmintonResultsMemory.delete(badmintonResultsMemory.keys().next().value!);
    try { localStorage.setItem(BADMINTON_RESULTS_CACHE, JSON.stringify([...badmintonResultsMemory.values()])); } catch { /* In-memory fallback. */ }
    return body;
  })().catch(error => {
    badmintonResultsRetry.set(id, Date.now() + 60_000);
    if (error instanceof TypeError || error instanceof DOMException) throw new Error('Results could not be refreshed. Check your connection and try again shortly.');
    throw error;
  }).finally(() => badmintonResultsPending.delete(id));
  badmintonResultsPending.set(id, task); return task;
}

export function useBadmintonResults(id: string, revision: number) {
  const [report, setReport] = useState(() => readResults(id));
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [manual, setManual] = useState(0);
  const [now, setNow] = useState(Date.now);
  const refresh = useCallback(() => setManual(value => value + 1), []);
  useEffect(() => {
    let active = true, busy = false;
    const update = async (force = false) => {
      if (busy || document.hidden && !force) return;
      busy = true; setLoading(true);
      try { const value = await loadResults(id, force); if (active) { setReport(value); setError(value.warning); } }
      catch (reason) { if (active) setError(reason instanceof Error ? reason.message : 'Results unavailable.'); }
      finally { busy = false; if (active) { setLoading(false); setNow(Date.now()); } }
    };
    void update(manual > 0 || revision > 0);
    const check = () => { setNow(Date.now()); const saved = readResults(id); if (!document.hidden && Date.now() >= (badmintonResultsRetry.get(id) ?? 0) && (!saved || Date.now() - Date.parse(saved.fetchedAt) >= BADMINTON_RESULTS_REFRESH_MS)) void update(); };
    const timer = window.setInterval(check, 60_000);
    window.addEventListener('online', check); window.addEventListener('focus', check); document.addEventListener('visibilitychange', check);
    return () => { active = false; clearInterval(timer); window.removeEventListener('online', check); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, [id, manual, revision]);
  return { report: report?.tournamentId === id ? report : undefined, error, loading, refresh, retryAt: badmintonResultsRetry.get(id) ?? 0, now };
}
