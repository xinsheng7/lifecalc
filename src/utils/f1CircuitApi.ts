import type { F1CircuitHistory } from '../types/f1Circuit';

const historyCache = new Map<string, { data: F1CircuitHistory; expires: number }>();
const historyRequests = new Map<string, Promise<F1CircuitHistory>>();
export function fetchCircuitHistory(circuitId: string): Promise<F1CircuitHistory> {
  const saved = historyCache.get(circuitId);
  if (saved && saved.expires > Date.now()) return Promise.resolve(saved.data);
  const pending = historyRequests.get(circuitId);
  if (pending) return pending;
  const request = (async () => {
    const response = await fetch(`/api/f1/circuits/${encodeURIComponent(circuitId)}/winners`, { signal: AbortSignal.timeout(20_000) });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error ?? 'Recent winners could not be loaded.');
    if (data?.circuitId !== circuitId || !Array.isArray(data.winners) || data.source !== 'Jolpica') throw new Error('Recent winners could not be verified.');
    historyCache.set(circuitId, { data, expires: Date.now() + 5 * 60_000 });
    return data as F1CircuitHistory;
  })();
  historyRequests.set(circuitId, request);
  void request.finally(() => historyRequests.delete(circuitId)).catch(() => {});
  return request;
}
