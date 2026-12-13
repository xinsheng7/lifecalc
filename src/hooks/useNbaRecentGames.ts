import { useEffect, useState } from 'react';
import type { NbaPlayerIdentity, NbaRecentGames } from '../types/nbaPlayers';

export type NbaRecentState = { data?: NbaRecentGames; loading?: boolean; error?: string; cached?: boolean };
const storageKey = 'lifecalc.nba.recentGames.v1';
function loadCache(): Record<string, NbaRecentState> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([, recent]) => recent && typeof recent === 'object' && Array.isArray((recent as NbaRecentGames).games) && (recent as NbaRecentGames).games.length <= 5 && Number.isFinite(Date.parse((recent as NbaRecentGames).fetchedAt))).map(([id, recent]) => [id, { data: recent as NbaRecentGames, cached: true }]));
  } catch { return {}; }
}
export function useNbaRecentGames(favorites: NbaPlayerIdentity[], enabled: boolean, revision: number) {
  const [states, setStates] = useState<Record<string, NbaRecentState>>(loadCache);
  const [retry, setRetry] = useState(0);
  const ids = favorites.map(player => player.id).sort().join(',');
  useEffect(() => {
    const controller = new AbortController();
    if (!enabled || !ids) return () => controller.abort();
    const update = (id: string, state: NbaRecentState | ((previous: NbaRecentState) => NbaRecentState)) => setStates(previous => {
      const next = { ...previous, [id]: typeof state === 'function' ? state(previous[id] ?? {}) : state };
      try { localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(Object.entries(next).flatMap(([key, value]) => value.data ? [[key, value.data]] : [])))); } catch { /* Optional cache. */ }
      return next;
    });
    for (const id of ids.split(',')) {
      queueMicrotask(() => { if (!controller.signal.aborted) update(id, previous => ({ ...previous, loading: true, error: undefined })); });
      void fetch(`/api/nba/players?id=${id}&recent=1`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)]) }).then(async response => {
        const result = await response.json() as { recent?: NbaRecentGames; cached?: boolean };
        if (!response.ok || !result.recent || !Array.isArray(result.recent.games) || result.recent.games.length > 5 || !Number.isFinite(Date.parse(result.recent.fetchedAt))) throw new Error('Unavailable');
        if (!controller.signal.aborted) update(id, { data: result.recent, cached: result.cached });
      }).catch(() => { if (!controller.signal.aborted) update(id, previous => ({ ...previous, loading: false, cached: !!previous.data, error: previous.data ? 'Refresh failed; showing saved recent games.' : 'Recent games unavailable.' })); });
    }
    return () => controller.abort();
  }, [ids, enabled, revision, retry]);
  return { states, retry: () => setRetry(value => value + 1) };
}
