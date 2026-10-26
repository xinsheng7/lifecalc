import type { F1CircuitHistory, F1CircuitWinner } from '../types/f1Circuit.ts';

const circuitHistoryCache = new Map<string, { value: F1CircuitHistory; expires: number }>();
const circuitHistoryPending = new Map<string, Promise<F1CircuitHistory>>();
const CIRCUIT_HISTORY_TTL = 5 * 60_000;

export function parseCircuitWinners(payload: unknown, circuitId: string, now = Date.now()): F1CircuitWinner[] {
  const data = payload as { MRData?: { RaceTable?: { Races?: unknown[] } } };
  if (!Array.isArray(data?.MRData?.RaceTable?.Races)) throw new Error('Invalid circuit results response.');
  const winners: F1CircuitWinner[] = [];
  const seen = new Set<string>();
  for (const value of data.MRData.RaceTable.Races) {
    const race = value as { season?: string; round?: string; date?: string; time?: string; raceName?: string; Circuit?: { circuitId?: string }; Results?: { position?: string; positionText?: string; Driver?: { driverId?: string; givenName?: string; familyName?: string }; Constructor?: { constructorId?: string; name?: string } }[] };
    if (race?.Circuit?.circuitId !== circuitId || !/^\d{4}$/.test(race.season ?? '') || !/^\d+$/.test(race.round ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(race.date ?? '')) continue;
    const started = Date.parse(`${race.date}T${race.time ?? '23:59:59Z'}`);
    if (!Number.isFinite(started) || started > now || !Array.isArray(race.Results)) continue;
    const firstPlaces = race.Results.filter(result => result?.position === '1' && (!result.positionText || result.positionText === '1'));
    if (firstPlaces.length !== 1) continue;
    const result = firstPlaces[0], driver = result.Driver, team = result.Constructor;
    if (!driver?.driverId || !driver.givenName || !driver.familyName || seen.has(`${race.season}-${race.round}`)) continue;
    seen.add(`${race.season}-${race.round}`);
    winners.push({ season: race.season!, round: race.round!, date: race.date!, race: race.raceName ?? 'Grand Prix',
      driver: { id: driver.driverId, name: `${driver.givenName} ${driver.familyName}` },
      ...(team?.constructorId && team.name ? { team: { id: team.constructorId, name: team.name } } : {}),
    });
  }
  return winners.sort((a, b) => b.date.localeCompare(a.date) || Number(b.round) - Number(a.round)).slice(0, 5);
}

export async function getCircuitHistory(circuitId: string): Promise<F1CircuitHistory> {
  if (!/^[a-z0-9_]{1,60}$/.test(circuitId)) throw new Error('Invalid circuit.');
  const cached = circuitHistoryCache.get(circuitId);
  if (cached && cached.expires > Date.now()) return cached.value;
  const pending = circuitHistoryPending.get(circuitId);
  if (pending) return pending;
  if (circuitHistoryPending.size >= 8) throw new Error('Circuit history is busy. Please try again shortly.');
  const task = (async () => {
    const fetchPage = async (offset: number) => {
      const response = await fetch(`https://api.jolpi.ca/ergast/f1/circuits/${circuitId}/results/1/?limit=5&offset=${offset}`, {
        headers: { 'User-Agent': 'LifeCalc/0.2.0', Accept: 'application/json' }, signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) throw new Error(response.status === 429 ? 'Race history provider is busy. Please try again shortly.' : 'Race history is temporarily unavailable.');
      const payload = await response.json();
      const total = Number(payload?.MRData?.total);
      if (!Number.isSafeInteger(total) || total < 0 || total > 10_000 || !Array.isArray(payload?.MRData?.RaceTable?.Races)) throw new Error('Invalid circuit results response.');
      return { payload, total };
    };
    // Provider results are chronological. Jump to the final page instead of using the earliest wins.
    const first = await fetchPage(0);
    const latest = first.total > 5 ? await fetchPage(first.total - 5) : first;
    const value: F1CircuitHistory = { circuitId, winners: parseCircuitWinners(latest.payload, circuitId), fetchedAt: new Date().toISOString(), source: 'Jolpica' };
    if (circuitHistoryCache.size >= 150) circuitHistoryCache.delete(circuitHistoryCache.keys().next().value!);
    circuitHistoryCache.set(circuitId, { value, expires: Date.now() + CIRCUIT_HISTORY_TTL });
    return value;
  })();
  circuitHistoryPending.set(circuitId, task);
  try { return await task; } finally { circuitHistoryPending.delete(circuitId); }
}
