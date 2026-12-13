import { fetchFootballProvider, FootballProviderError } from './footballProvider.ts';
import { nbaSafeLogo } from '../utils/nba.ts';
import { NBA_STANDINGS_STATS, nbaStandingsValid } from '../utils/nbaStandings.ts';
import type { NbaStandingRow, NbaStandingsGroup, NbaStandingsSnapshot, NbaStandingsStat, NbaStandingsView } from '../types/nbaStandings.ts';

type NbaStandingsObject = Record<string, unknown>;
function nbaStandingsObject(value: unknown): NbaStandingsObject { return value && typeof value === 'object' ? value as NbaStandingsObject : {}; }
function nbaStandingsText(value: unknown) { return typeof value === 'string' && value.trim() ? value.trim() : undefined; }

export function normalizeNbaStandings(html: string, view: NbaStandingsView, fetchedAt: number): NbaStandingsSnapshot {
  const match = html.match(/window\[['"]__espnfitt__['"]\]\s*=\s*({[\s\S]*?});\s*<\/script>/);
  if (!match) throw new Error('ESPN standings data is unavailable.');
  const data = nbaStandingsObject(JSON.parse(match[1]));
  const page = nbaStandingsObject(nbaStandingsObject(nbaStandingsObject(data.page).content).standings);
  const current = nbaStandingsObject(page.currentSeason), meta = nbaStandingsObject(page.metadata);
  const season = nbaStandingsText(current.displayName), seasonYear = Number(current.year);
  const expectedGroup = { league: 'League', conference: 'Conference', division: 'Division', cup: undefined }[view];
  if (page.leagueUid !== 's:40~l:46' || !season || meta.year !== season || meta.seasonTypeId !== '2' || expectedGroup && meta.groupType !== expectedGroup || (view === 'cup' ? meta.standingType !== 'NBA Cup' : meta.standingType !== 'Standings')) throw new Error('ESPN returned a different season or standings view.');
  const source = nbaStandingsObject(page.groups), headers = nbaStandingsObject(source.headers);
  if (!Array.isArray(source.groups)) throw new Error('ESPN returned an incomplete standings table.');
  const readRows = (items: unknown): NbaStandingRow[] => {
    if (!Array.isArray(items)) throw new Error('ESPN did not return the complete standings.');
    return items.map(item => {
      const entry = nbaStandingsObject(item), rawTeam = nbaStandingsObject(entry.team);
      const id = nbaStandingsText(rawTeam.id), name = nbaStandingsText(rawTeam.displayName), abbreviation = nbaStandingsText(rawTeam.abbrev);
      if (!id || !name || !abbreviation || !Array.isArray(entry.stats)) throw new Error('ESPN returned an incomplete team entry.');
      const stats: NbaStandingRow['stats'] = {};
      for (const stat of NBA_STANDINGS_STATS) {
        const position = nbaStandingsObject(headers[stat]).i;
        if (typeof position !== 'number' || !Number.isInteger(position) || position < 0 || position >= entry.stats.length) continue;
        const value = nbaStandingsText(entry.stats[position]);
        if (value) stats[stat as NbaStandingsStat] = value;
      }
      return { team: { id, name, abbreviation, logo: nbaSafeLogo(rawTeam.logo) }, stats };
    });
  };
  const groups: NbaStandingsGroup[] = [];
  for (const item of source.groups) {
    const group = nbaStandingsObject(item), name = nbaStandingsText(group.name);
    if (!name) throw new Error('ESPN returned an unnamed group.');
    if (Array.isArray(group.children)) {
      for (const item of group.children) {
        const sub = nbaStandingsObject(item), subName = nbaStandingsText(sub.name);
        if (!subName) throw new Error('ESPN returned an unnamed group.');
        groups.push({ name: subName, conference: name, rows: readRows(sub.standings) });
      }
    } else groups.push({ name, rows: readRows(group.standings) });
  }
  const result: NbaStandingsSnapshot = { version: 1, source: 'ESPN', view, season, seasonYear, fetchedAt: new Date(fetchedAt).toISOString(), refreshAt: new Date(fetchedAt + 300_000).toISOString(), groups, cached: false };
  if (!nbaStandingsValid(result)) throw new Error('ESPN returned incomplete or invalid NBA standings.');
  return result;
}

export function createNbaStandingsService(provider: (url: string) => Promise<Response> = fetchFootballProvider, clock: () => number = Date.now) {
  const cached = new Map<NbaStandingsView, NbaStandingsSnapshot>();
  const pending = new Map<NbaStandingsView, Promise<NbaStandingsSnapshot>>();
  let retryAt = 0;
  const paths: Record<NbaStandingsView, string> = { league: '/nba/standings/_/group/league', conference: '/nba/standings', division: '/nba/standings/_/group/division', cup: '/nba/standings/_/view/nba-cup' };
  return async (request: Request): Promise<Response> => {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (new URL(request.url).pathname !== '/api/nba/standings') return new Response('Not found', { status: 404 });
    if (request.method !== 'GET') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
    const view = new URL(request.url).searchParams.get('view') ?? 'conference';
    if (!Object.hasOwn(paths, view)) return Response.json({ error: 'Invalid standings view' }, { status: 400, headers });
    const selected = view as NbaStandingsView, now = clock(), saved = cached.get(selected);
    if (saved && Date.parse(saved.refreshAt) > now) return Response.json({ ...saved, cached: true }, { headers });
    try {
      if (now < retryAt) throw new Error('ESPN standings are temporarily unavailable.');
      let task = pending.get(selected);
      if (!task) {
        task = (async () => {
          const response = await provider(`https://www.espn.com${paths[selected]}`);
          if (!response.ok) {
            const rawRetry = response.headers.get('retry-after');
            const delay = rawRetry && /^\d+$/.test(rawRetry) ? Number(rawRetry) * 1000 : Date.parse(rawRetry ?? '') - clock();
            if (response.status === 429 || response.status === 503) retryAt = clock() + Math.max(60_000, Number.isFinite(delay) ? delay : 60_000);
            throw new Error(`ESPN returned HTTP ${response.status}.`);
          }
          const responseDate = Date.parse(response.headers.get('date') ?? ''), age = Number(response.headers.get('age') ?? 0);
          const fetched = Math.min(clock(), Number.isFinite(responseDate) ? responseDate : clock()) - (Number.isFinite(age) && age > 0 ? age * 1000 : 0);
          const next = normalizeNbaStandings(await response.text(), selected, fetched);
          // Never replace a complete table with an older or different season accidentally.
          if (saved && (Date.parse(next.fetchedAt) < Date.parse(saved.fetchedAt) || next.seasonYear < saved.seasonYear)) throw new Error('ESPN returned older standings.');
          cached.set(selected, next);
          return next;
        })().finally(() => pending.delete(selected));
        pending.set(selected, task);
      }
      return Response.json(await task, { headers });
    } catch (error) {
      if (error instanceof FootballProviderError && error.retryMs) retryAt = Math.max(retryAt, clock() + error.retryMs);
      retryAt = Math.max(retryAt, clock() + 60_000);
      const warning = error instanceof Error ? error.message : 'NBA standings are unavailable.';
      const resultHeaders = { ...headers, 'Retry-After': String(Math.max(1, Math.ceil((retryAt - clock()) / 1000))) };
      return Response.json(saved ? { ...saved, cached: true, warning } : { error: warning }, { status: saved ? 200 : 502, headers: resultHeaders });
    }
  };
}
export const handleNbaStandingsRequest = createNbaStandingsService();
