import type { PokemonGoRotationsSnapshot } from '../types/pokemonGoRotations.ts';
import {
  buildPokemonGoRotations,
  isValidPokemonGoRotationsSnapshot,
  POKEMON_GO_EVENTS_FEED_URL,
  POKEMON_GO_LEEKDUCK_EVENTS_URL,
  POKEMON_GO_LEEKDUCK_RAIDS_URL,
  POKEMON_GO_RAIDS_FEED_URL,
  POKEMON_GO_ROTATIONS_REFRESH_MS,
} from '../utils/pokemonGoRotations.ts';

export function createPokemonGoRotationsService(provider: typeof fetch = fetch, clock = Date.now) {
  let saved: PokemonGoRotationsSnapshot | undefined;
  let pending: Promise<PokemonGoRotationsSnapshot> | undefined;
  let retryAt = 0;

  const load = (now: number, force: boolean) => {
    if (saved && !force && now - Date.parse(saved.fetchedAt) < POKEMON_GO_ROTATIONS_REFRESH_MS) {
      return Promise.resolve({ ...saved, cached: true });
    }
    if (pending) return pending;

    const task = (async () => {
      const fetchedAt = new Date(now).toISOString();
      const [eventsRes, raidsRes] = await Promise.all([
        provider(POKEMON_GO_EVENTS_FEED_URL, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) }),
        provider(POKEMON_GO_RAIDS_FEED_URL, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) }),
      ]);

      if (!eventsRes.ok) throw new Error('The Pokémon GO event schedule could not be reached.');
      const rawEvents: unknown = await eventsRes.json();
      const rawRaids: unknown = raidsRes.ok ? await raidsRes.json().catch(() => []) : [];

      const { rotations, currentBosses } = buildPokemonGoRotations(rawEvents, rawRaids);
      const snapshot: PokemonGoRotationsSnapshot = {
        version: 1,
        fetchedAt,
        cached: false,
        sourceUrl: POKEMON_GO_LEEKDUCK_EVENTS_URL,
        raidsSourceUrl: POKEMON_GO_LEEKDUCK_RAIDS_URL,
        rotations,
        currentBosses,
      };
      if (!isValidPokemonGoRotationsSnapshot(snapshot)) {
        throw new Error('The Pokémon GO rotation schedule could not be validated.');
      }
      saved = snapshot;
      return snapshot;
    })().finally(() => {
      pending = undefined;
    });

    pending = task;
    return task;
  };

  return async (request: Request) => {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const url = new URL(request.url);
    const now = clock();
    if (url.pathname !== '/api/pokemon-go/rotations') return new Response('Not found', { status: 404 });
    if (request.method !== 'GET') {
      return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
    }
    if ([...url.searchParams].some(([key, value]) => key !== 'refresh' || value !== '1')) {
      return Response.json({ error: 'Invalid rotation request.' }, { status: 400, headers });
    }

    try {
      if (now < retryAt) throw new Error('The Pokémon GO schedule is temporarily unavailable.');
      const snapshot = await load(now, url.searchParams.get('refresh') === '1');
      return Response.json(snapshot, { headers });
    } catch {
      retryAt = Math.max(retryAt, now + 60_000);
      if (saved) {
        return Response.json(
          { ...saved, cached: true, warning: 'Could not refresh live rotations right now. Showing the last fetched schedule.' },
          { headers: { ...headers, 'Retry-After': '60' } },
        );
      }
      return Response.json(
        { error: 'The Pokémon GO rotation schedule is temporarily unavailable.' },
        { status: 502, headers: { ...headers, 'Retry-After': '60' } },
      );
    }
  };
}

export const handlePokemonGoRotationsRequest = createPokemonGoRotationsService();
