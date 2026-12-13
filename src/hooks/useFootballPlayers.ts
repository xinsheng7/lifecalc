import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalStorage } from './useLocalStorage';
import { getStorageClient, PERSISTENCE_EVENT, usesLocalSqlite } from '../state/storageClient';
import { DEFAULT_FOOTBALL_PLAYERS, FOOTBALL_PLAYERS_CACHE_KEY, FOOTBALL_PLAYERS_KEY, isFootballPlayersSnapshot, moveFootballPlayer, normalizeFootballPlayers } from '../state/footballPlayers';
import type { FootballPlayer, FootballPlayerIdentity, FootballPlayersSnapshot } from '../types/footballPlayers';

function readPlayersCache(): FootballPlayersSnapshot | undefined {
  try { const value: unknown = JSON.parse(localStorage.getItem(FOOTBALL_PLAYERS_CACHE_KEY) ?? 'null'); return isFootballPlayersSnapshot(value) ? value : undefined; } catch { return undefined; }
}
export function useFootballPlayers() {
  const [favorites, save] = useLocalStorage(FOOTBALL_PLAYERS_KEY, DEFAULT_FOOTBALL_PLAYERS, normalizeFootballPlayers);
  const [ready, setReady] = useState(() => !usesLocalSqlite());
  const [snapshot, setSnapshot] = useState(readPlayersCache);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const forceRefreshRef = useRef(false);
  useEffect(() => {
    let mounted = true;
    const loaded = (event: Event) => { const detail = (event as CustomEvent<{ key: string; persisted: boolean }>).detail; if (detail?.key === FOOTBALL_PLAYERS_KEY && detail.persisted) setReady(true); };
    window.addEventListener(PERSISTENCE_EVENT, loaded);
    void getStorageClient().synchronize(FOOTBALL_PLAYERS_KEY).then(() => { if (mounted && (!usesLocalSqlite() || getStorageClient().read(FOOTBALL_PLAYERS_KEY) !== null)) setReady(true); });
    return () => { mounted = false; window.removeEventListener(PERSISTENCE_EVENT, loaded); };
  }, []);
  // Presentation order does not change the set of stats to fetch.
  const ids = favorites.map(player => player.id).sort().join(',');
  useEffect(() => {
    if (!ready) return;
    const force = forceRefreshRef.current;
    forceRefreshRef.current = false;
    const controller = new AbortController();
    if (!ids) { queueMicrotask(() => { if (!controller.signal.aborted) { setLoading(false); setError(''); } }); return () => controller.abort(); }
    queueMicrotask(() => { if (!controller.signal.aborted) { setLoading(true); setError(''); } });
    const requested = ids.split(',');
    const publish = (id: string, fresh?: FootballPlayer) => {
      if (controller.signal.aborted) return;
      setSnapshot(previous => {
        const saved = previous?.players.find(p => p.id === id);
        const player = fresh ?? (saved ? { ...saved, cached: true, error: 'Could not update this player. Showing saved stats.' } : undefined);
        const players = requested.flatMap(key => key === id ? player ? [player] : [] : previous?.players.filter(p => p.id === key) ?? []);
        const unavailable = new Set(previous?.unavailable.filter(key => requested.includes(key)) ?? []);
        if (fresh) unavailable.delete(id); else unavailable.add(id);
        const next: FootballPlayersSnapshot = { source: 'ESPN', players, unavailable: [...unavailable] };
        try { localStorage.setItem(FOOTBALL_PLAYERS_CACHE_KEY, JSON.stringify(next)); } catch { /* Optional offline cache. */ }
        return next;
      });
    };
    // Publish each card as it arrives. A slow player must not hide the other seven.
    void Promise.allSettled(requested.map(async id => {
      try {
        const response = await fetch(`/api/football/players?ids=${id}${force ? '&refresh=1' : ''}`, { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(65_000)]) });
        const value: unknown = await response.json();
        if (!response.ok || !isFootballPlayersSnapshot(value)) throw new Error('Player service unavailable');
        const player = value.players.find(p => p.id === id);
        if (!player) throw new Error('Player unavailable');
        publish(id, player);
      } catch (failure) { publish(id); throw failure; }
    })).then(results => {
      if (controller.signal.aborted) return;
      const failed = results.filter(result => result.status === 'rejected').length;
      setError(failed === requested.length ? 'Could not update player stats. Showing saved stats where available.' : failed ? 'Some player stats could not be loaded. Please try again.' : '');
      setLoading(false);
    });
    return () => controller.abort();
  }, [ids, ready, revision]);
  const toggle = useCallback((player: FootballPlayerIdentity) => {
    if (ready) void save(current => current.some(p => p.id === player.id) ? current.filter(p => p.id !== player.id) : current.length < 8 ? [...current, { id: player.id, name: player.name }] : current);
  }, [ready, save]);
  const players = favorites.flatMap(favorite => { const player = snapshot?.players.find(p => p.id === favorite.id); return player ? [player] : []; });
  const reorder = useCallback((id: string, targetId: string) => {
    if (ready) void save(current => moveFootballPlayer(current, id, targetId));
  }, [ready, save]);
  const refresh = useCallback(() => { forceRefreshRef.current = true; setRevision(value => value + 1); }, []);
  return { favorites, players: players as FootballPlayer[], ready, loading, error, toggle, reorder, refresh };
}
