import { useCallback, useEffect, useState } from 'react';
import type { PokemonGoRotationsSnapshot } from '../types/pokemonGoRotations';
import { isValidPokemonGoRotationsSnapshot, POKEMON_GO_ROTATIONS_REFRESH_MS } from '../utils/pokemonGoRotations';

const ROTATIONS_CACHE_KEY = 'lifecalc.pokemonGoRotations.v1';
let memory: PokemonGoRotationsSnapshot | undefined;
let pending: Promise<PokemonGoRotationsSnapshot> | undefined;
let retryAt = 0;

function readSavedRotations(): PokemonGoRotationsSnapshot | undefined {
  if (memory) return memory;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(ROTATIONS_CACHE_KEY) ?? 'null');
    if (isValidPokemonGoRotationsSnapshot(saved)) memory = { ...saved, cached: true };
  } catch {
    // Public rotation cache storage is optional.
  }
  return memory;
}

async function fetchRotations(force: boolean): Promise<PokemonGoRotationsSnapshot> {
  if (pending) return pending;
  if (Date.now() < retryAt) {
    throw new Error('Rotation refresh is temporarily paused. Try again in a moment.');
  }
  pending = (async () => {
    const response = await fetch(`/api/pokemon-go/rotations${force ? '?refresh=1' : ''}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });
    const delay = Number(response.headers.get('Retry-After'));
    if (delay > 0) retryAt = Date.now() + Math.min(Math.max(delay * 1000, 60_000), 3_600_000);
    if (!response.ok) {
      throw new Error('Could not load Pokémon GO rotations right now.');
    }
    const value: unknown = await response.json();
    if (!isValidPokemonGoRotationsSnapshot(value)) {
      throw new Error('The rotation schedule could not be verified.');
    }
    memory = value;
    try {
      localStorage.setItem(ROTATIONS_CACHE_KEY, JSON.stringify(value));
    } catch {
      // Keep in memory when localStorage is full.
    }
    return value;
  })().catch(error => {
    retryAt = Math.max(retryAt, Date.now() + 60_000);
    if (error instanceof TypeError || error instanceof DOMException) {
      throw new Error('Could not reach the Pokémon GO schedule. Check your connection and try again.');
    }
    throw error;
  }).finally(() => {
    pending = undefined;
  });
  return pending;
}

export function usePokemonGoRotations() {
  const [snapshot, setSnapshot] = useState<PokemonGoRotationsSnapshot | undefined>(readSavedRotations);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(Date.now);
  const [revision, setRevision] = useState(0);

  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    let active = true;
    let busy = false;

    const update = async (force = false) => {
      if (busy || (document.hidden && !force)) return;
      busy = true;
      setLoading(true);
      try {
        const result = await fetchRotations(force);
        if (active) {
          setSnapshot(result);
          setError(result.warning);
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : 'The rotation schedule is unavailable.');
        }
      } finally {
        busy = false;
        if (active) {
          setLoading(false);
          setNow(Date.now());
        }
      }
    };

    void update(revision > 0);

    const check = () => {
      setNow(Date.now());
      if (
        !document.hidden
        && Date.now() >= retryAt
        && (!memory || Date.now() - Date.parse(memory.fetchedAt) >= POKEMON_GO_ROTATIONS_REFRESH_MS)
      ) {
        void update();
      }
    };

    const timer = window.setInterval(check, 60_000);
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [revision]);

  return { snapshot, loading, error, now, refresh, retryAt };
}
