import { describe, expect, it, vi } from 'vitest';
import { createNbaStandingsService, normalizeNbaStandings } from '../../src/server/nbaStandings';
import { NBA_STANDINGS_STATS, nbaStandingsValid } from '../../src/utils/nbaStandings';
import type { NbaStandingsView } from '../../src/types/nbaStandings';

const now = Date.parse('2026-10-27T03:00:00Z');
function fixture(view: NbaStandingsView, options: { duplicate?: boolean; wrongSeason?: boolean } = {}) {
  // Deliberately scramble the provider's columns and team order: both must be respected.
  const columns = [...NBA_STANDINGS_STATS].reverse();
  const values: Record<string, string> = { wins: '3', losses: '1', winpercent: '.750', gamesbehind: '0.5', home: '2-1', road: '1-0', vsdiv: '1-0', vsconf: '3-1', avgpointsfor: '110.0', avgpointsagainst: '107.0', differential: '+3.0', streak: 'L1', lasttengames: '3-1', pointsfor: '440', pointsagainst: '428', pointdifferential: '+12' };
  const ids = [3, 1, 2, ...Array.from({ length: 27 }, (_, i) => i + 4)];
  if (options.duplicate) ids[29] = ids[0];
  const rows = ids.map(id => ({ team: { id: String(id), displayName: `Team ${id}`, abbrev: `T${id}` }, stats: columns.map(key => values[key]) }));
  const groups = view === 'league' ? [{ name: 'League', standings: rows }] : view === 'conference' ? [{ name: 'Eastern Conference', standings: rows.slice(0, 15) }, { name: 'Western Conference', standings: rows.slice(15) }] : ['East', 'West'].map((conference, i) => ({ name: conference, children: Array.from({ length: 3 }, (_, j) => ({ name: `Group ${j + 1}`, standings: rows.slice((i * 3 + j) * 5, (i * 3 + j + 1) * 5) })) }));
  const standings = { leagueUid: 's:40~l:46', currentSeason: { displayName: '2026-27', year: 2027 }, metadata: { year: options.wrongSeason ? '2025-26' : '2026-27', seasonTypeId: '2', groupType: { league: 'League', conference: 'Conference', division: 'Division', cup: '' }[view], standingType: view === 'cup' ? 'NBA Cup' : 'Standings' }, groups: { headers: Object.fromEntries(columns.map((key, i) => [key, { i }])), groups } };
  return `<script>window['__espnfitt__'] = ${JSON.stringify({ page: { content: { standings } } })};</script>`;
}

describe('NBA standings provider', () => {
  it.each(['league', 'conference', 'division', 'cup'] as const)('keeps provider order and maps %s stats by their header', view => {
    const result = normalizeNbaStandings(fixture(view), view, now);
    expect(nbaStandingsValid(result)).toBe(true);
    expect(result.groups.flatMap(group => group.rows)).toHaveLength(30);
    expect(result.groups[0].rows[0].team.id).toBe('3');
    expect(result.groups[0].rows[0].stats).toMatchObject({ wins: '3', losses: '1', avgpointsfor: '110.0', vsconf: '3-1', pointdifferential: '+12' });
  });
  it('rejects missing teams, duplicate teams and a different current season', () => {
    expect(() => normalizeNbaStandings(fixture('conference', { duplicate: true }), 'conference', now)).toThrow();
    expect(() => normalizeNbaStandings(fixture('conference', { wrongSeason: true }), 'conference', now)).toThrow();
    expect(() => normalizeNbaStandings(fixture('league'), 'conference', now)).toThrow();
    expect(() => normalizeNbaStandings('<html></html>', 'conference', now)).toThrow();
  });
  it('deduplicates requests, caches valid tables and retains the original time on failure', async () => {
    let clock = now;
    const provider = vi.fn(async () => new Response(fixture('conference')));
    const service = createNbaStandingsService(provider, () => clock);
    const request = () => new Request('http://localhost/api/nba/standings?view=conference');
    const [a, b] = await Promise.all([service(request()), service(request())]);
    expect((await a.json()).groups).toHaveLength(2);
    expect((await b.json()).season).toBe('2026-27');
    expect(provider).toHaveBeenCalledTimes(1);
    expect((await (await service(request())).json()).cached).toBe(true);
    clock += 301_000;
    provider.mockRejectedValueOnce(new Error('Provider unavailable'));
    const stale = await service(request());
    const body = await stale.json();
    expect(body.warning).toContain('Provider unavailable');
    expect(body.fetchedAt).toBe(new Date(now).toISOString());
    expect(stale.headers.get('retry-after')).toBe('60');
    expect((await service(new Request('http://localhost/api/nba/standings?view=invalid'))).status).toBe(400);
    expect((await service(new Request('http://localhost/api/nba/standings', { method: 'POST' }))).status).toBe(405);
  });
});
