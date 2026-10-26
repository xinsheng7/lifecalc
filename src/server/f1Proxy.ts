// Shared by the local Vite server and the published Worker.
import { applyChampionshipSnapshot, getChampionshipSnapshot } from './f1Championship.ts';
import { addCalendarWinners } from './f1Calendar.ts';
import { getCircuitHistory } from './f1CircuitHistory.ts';
const cache = new Map<string, { body: string; fetchedAt: string; expires: number }>();
const pending = new Map<string, Promise<Response>>();
const TTL = 60_000;

export async function handleF1Request(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const match = /^\/api\/f1\/(\d{4})\/(drivers|teams|calendar)$/.exec(url.pathname);
  if (request.method !== 'GET') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: { Allow: 'GET' } });
  const circuit = /^\/api\/f1\/circuits\/([a-z0-9_]{1,60})\/winners$/.exec(url.pathname);
  if (circuit) {
    try { return Response.json(await getCircuitHistory(circuit[1]), { headers: { 'Cache-Control': 'no-store' } }); }
    catch (error) { return Response.json({ error: error instanceof Error && error.name !== 'TimeoutError' ? error.message : 'Race history is temporarily unavailable.' }, { status: 502 }); }
  }
  if (!match || Number(match[1]) < 1950 || Number(match[1]) > new Date().getUTCFullYear() + 1) {
    return Response.json({ error: 'Invalid F1 season or resource.' }, { status: 400 });
  }
  const key = url.pathname;
  const refresh = url.searchParams.get('refresh') === '1';
  const saved = cache.get(key);
  const respond = (entry: NonNullable<typeof saved>) => new Response(entry.body, { headers: {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-F1-Fetched-At': entry.fetchedAt,
  } });
  if (!refresh && saved && saved.expires > Date.now()) return respond(saved);
  const existing = pending.get(key);
  if (existing) return (await existing).clone();
  if (pending.size >= 8) return Response.json({ error: 'F1 data is busy. Please try again shortly.' }, { status: 503 });
  const task = (async () => {
    const endpoint = { drivers: 'driverstandings/', teams: 'constructorstandings/', calendar: '' }[match[2]];
    // Check current points while Jolpica resolves the driver/team identities.
    const championship = Number(match[1]) >= 2023 && Number(match[1]) === new Date().getUTCFullYear() && match[2] !== 'calendar'
      ? getChampionshipSnapshot(match[1], refresh).catch(() => undefined) : undefined;
    try {
      const upstream = await fetch(`https://api.jolpi.ca/ergast/f1/${match[1]}/${endpoint}?limit=100`, {
        headers: { 'User-Agent': 'LifeCalc/0.2.0', Accept: 'application/json' }, signal: AbortSignal.timeout(12_000), cache: 'no-store',
      });
      if (!upstream.ok) return Response.json({ error: upstream.status === 429
        ? 'The F1 provider is busy. Please wait a few minutes and retry.' : 'The F1 provider is unavailable. Please try again later.' },
      { status: upstream.status === 429 ? 429 : 502 });
      let data = await upstream.json();
      if (!data?.MRData) throw new Error('Invalid provider response');
      if (match[2] === 'calendar') data = await addCalendarWinners(data, match[1], refresh);
      if (Number(match[1]) >= 2023 && Number(match[1]) === new Date().getUTCFullYear() && match[2] !== 'calendar') {
        try {
          const snapshot = await championship;
          if (!snapshot) throw new Error('Latest championship data unavailable.');
          data = applyChampionshipSnapshot(data, match[2] as 'drivers' | 'teams', snapshot);
        } catch {
          data.LifeCalc = { source: 'Jolpica', warning: 'Latest race or sprint standings could not be verified. These Jolpica points may be behind the latest completed session.' };
        }
      }
      const entry = { body: JSON.stringify(data), fetchedAt: new Date().toISOString(), expires: Date.now() + TTL };
      if (cache.size >= 150) cache.delete(cache.keys().next().value!);
      cache.set(key, entry);
      return respond(entry);
    } catch {
      return Response.json({ error: 'Unable to reach the F1 provider. Check your connection and retry.' }, { status: 502 });
    }
  })();
  pending.set(key, task);
  try { return (await task).clone(); } finally { pending.delete(key); }
}
