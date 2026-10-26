import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FAVORITE_TEAMS, favoriteFootballGroups, footballClubsFromMatches, moveFavoriteTeam, normalizeFavoriteCompetitions, normalizeFavoriteTeams } from '../../src/state/footballFavorites';
import { normalizeFootballEvent } from '../../src/server/footballProxy';
import { normalizeFootballTeams } from '../../src/server/footballTeams';
import { createLifeCalcBackup, parseLifeCalcBackup } from '../../src/utils/backup';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE } from '../../src/state/defaults';
import type { FootballMatch } from '../../src/types/football';

const now = Date.parse('2026-10-12T10:00:00Z');
const fixture = (id: string, competition = 'esp.1', home = '86', date = '2026-10-15T12:00Z', state: FootballMatch['state'] = 'pre'): FootballMatch => ({
  id: `${competition}:${id}`, competition, date, state, timeConfirmed: true, status: 'Provider status', home: { id: home, name: 'Provider name can change' }, away: { id: '83', name: 'Barcelona' },
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('Football favorites', () => {
  it('uses stable defaults only for absent preferences and preserves intentionally empty lists', () => {
    expect(normalizeFavoriteTeams(null).map(team => team.id)).toEqual(['86', '83']);
    expect(normalizeFavoriteTeams([])).toEqual([]);
    expect(normalizeFavoriteCompetitions([])).toEqual([]);
    const renamed = { ...DEFAULT_FAVORITE_TEAMS[0], name: 'Renamed club' };
    expect(normalizeFavoriteTeams([renamed, renamed])).toEqual([renamed]);
    expect(normalizeFavoriteCompetitions(['eng.1', 'eng.1', 'unsupported'])).toEqual(['eng.1']);
    expect(normalizeFavoriteTeams([{ ...renamed, id: 'name-only' }])).toEqual([]);
  });
  it('reorders without mutating saved data or identities', () => {
    expect(moveFavoriteTeam(DEFAULT_FAVORITE_TEAMS, '83', -1).map(team => team.id)).toEqual(['83', '86']);
    expect(DEFAULT_FAVORITE_TEAMS.map(team => team.id)).toEqual(['86', '83']);
    expect(moveFavoriteTeam(DEFAULT_FAVORITE_TEAMS, '86', -1)).toBe(DEFAULT_FAVORITE_TEAMS);
  });
  it('prioritizes teams across competitions, sorts kickoff times and deduplicates shared matches', () => {
    const madrid = fixture('1', 'uefa.europa'), clasico = fixture('2', 'esp.1', '86', '2026-10-13T12:00Z');
    const live = fixture('3', 'uefa.champions', '86', '2026-10-12T09:00Z', 'in');
    const today = fixture('4', 'esp.1', '86', '2026-10-12T12:00Z');
    const unrelated = { ...fixture('5', 'eng.1', '10'), away: { id: '11', name: 'Other' } };
    const other = { ...unrelated, id: 'ita.1:6', competition: 'ita.1' };
    const result = fixture('7', 'esp.1', '86', '2026-10-12T01:00Z', 'post');
    const groups = favoriteFootballGroups([madrid, clasico, clasico, live, today, unrelated, other, result], new Set(['86', '83']), new Set(['eng.1']), now, true);
    expect(groups.teams.live).toEqual([live]); expect(groups.teams.today).toEqual([today]);
    expect(groups.teams.upcoming.map(match => match.id)).toEqual([clasico.id, madrid.id]);
    expect(groups.competitions.upcoming).toEqual([unrelated]); expect(groups.other.upcoming).toEqual([other]);
    expect(groups.results).toEqual([result]);
    expect(favoriteFootballGroups([other], new Set(), new Set(), now, false).other.upcoming).toEqual([]);
    expect(footballClubsFromMatches([madrid, clasico]).find(team => team.id === '86')?.competitions).toEqual(['uefa.europa', 'esp.1']);
  });
  it('retains provider identifiers in fixtures and directory mappings', () => {
    const event = { id: '12', date: '2026-10-15T12:00Z', competitions: [{ status: { type: { state: 'pre' } }, competitors: [
      { homeAway: 'home', team: { id: '86', displayName: 'Real Madrid' } }, { homeAway: 'away', team: { id: '83', displayName: 'Barcelona' } },
    ] }] };
    expect(normalizeFootballEvent(event, 'esp.1')?.home.id).toBe('86');
    expect(normalizeFootballTeams({ sports: [{ leagues: [{ teams: [{ team: { id: '86', displayName: 'Real Madrid', logos: [{ href: 'javascript:bad' }] } }] }] }] }, 'esp.1')).toEqual([{ id: '86', name: 'Real Madrid', logo: undefined, competitions: ['esp.1'] }]);
  });
  it('backs up independent empty preferences and leaves old backups without favorite changes', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, undefined, undefined, undefined, undefined, undefined, undefined, undefined, [], []);
    expect(parseLifeCalcBackup(backup).footballTeams).toEqual([]);
    expect(parseLifeCalcBackup(backup).footballCompetitions).toEqual([]);
    const old = { ...backup, schemaVersion: 9, 'lifecalc.football.favoriteTeams': undefined, 'lifecalc.football.favoriteCompetitions': undefined };
    expect(parseLifeCalcBackup(old).footballTeams).toBeNull();
    expect(() => parseLifeCalcBackup({ ...backup, 'lifecalc.football.favoriteTeams': [{ id: 'unsafe' }] })).toThrow(/favorites/);
  });
});

describe('Football team directory', () => {
  it('shares requests, merges competition mappings, caches, retains stale teams and recovers', async () => {
    vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(now);
    const { handleFootballTeamsRequest } = await import('../../src/server/footballTeams');
    const fetcher = vi.fn(async () => Response.json({ sports: [{ leagues: [{ teams: [{ team: { id: '86', displayName: 'Real Madrid' } }] }] }] }));
    vi.stubGlobal('fetch', fetcher);
    const [first, second] = await Promise.all([handleFootballTeamsRequest(), handleFootballTeamsRequest()]);
    const directory = await first.json(); expect(await second.json()).toEqual(directory);
    expect(directory.teams).toHaveLength(1); expect(directory.teams[0].competitions).toHaveLength(10);
    expect(fetcher).toHaveBeenCalledTimes(10);
    await handleFootballTeamsRequest(); expect(fetcher).toHaveBeenCalledTimes(10);
    vi.setSystemTime(now + 6 * 3600_000 + 1); fetcher.mockRejectedValue(new Error('Offline'));
    const stale = await (await handleFootballTeamsRequest()).json(); expect(stale.stale).toBe(true); expect(stale.teams).toEqual(directory.teams);
    expect(stale.unavailableCompetitions).toHaveLength(10); expect(stale.fetchedAt).toBe(directory.fetchedAt);
    fetcher.mockImplementation(async () => Response.json({ sports: [{ leagues: [{ teams: [{ team: { id: '86', displayName: 'Real Madrid' } }] }] }] }));
    vi.setSystemTime(now + 6 * 3600_000 + 60_001);
    expect((await (await handleFootballTeamsRequest()).json()).stale).toBe(false);
  });
  it('returns a clear error with no cached directory', async () => {
    vi.resetModules(); const { handleFootballTeamsRequest } = await import('../../src/server/footballTeams');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'Unavailable' })));
    expect((await handleFootballTeamsRequest()).status).toBe(502);
  });
});
