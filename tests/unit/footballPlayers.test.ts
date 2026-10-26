import { describe, expect, it } from 'vitest';
import { normalizeFootballPlayer, normalizePlayerMatches } from '../../src/server/footballPlayers';
import { DEFAULT_FOOTBALL_PLAYERS, isFootballPlayer, isFootballPlayersSnapshot, moveFootballPlayer, normalizeFootballPlayers, playerContribution, playerScoredRecently } from '../../src/state/footballPlayers';
import { createLifeCalcBackup, parseLifeCalcBackup } from '../../src/utils/backup';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE } from '../../src/state/defaults';

const now = Date.parse('2026-10-13T12:00Z');
const profile = { athlete: { id: '231388', displayName: 'Kylian Mbappé', position: { name: 'Forward' }, team: { id: '86', displayName: 'Real Madrid', logos: [{ href: 'https://a.espncdn.com/team.png' }] }, links: [{ rel: ['stats', 'desktop'], href: 'https://www.espn.com/soccer/player/stats/_/id/231388' }] }, season: { year: 2026, abbreviation: '2026-27' }, league: { slug: 'esp.1', shortName: 'LALIGA' } };
const roster = { season: { year: 2026 }, team: { id: '86' }, athletes: [{ id: '231388', statistics: { splits: { categories: [{ stats: [{ name: 'totalGoals', value: 7 }, { name: 'goalAssists', value: 0 }] }] } } }] };
const log = { names: ['goalAssists', 'totalGoals'], filters: [{ name: 'season', value: '2026' }, { name: 'team', value: '86' }, { name: 'league', value: 'esp.1' }], events: { a: { gameDate: '2026-10-12T14:00Z', opponent: { displayName: 'Villarreal' }, team: { id: '86' }, homeTeamId: '102', homeTeamScore: '1', awayTeamScore: '2', gameResult: 'W' }, b: { gameDate: '2026-10-10T14:00Z', opponent: { displayName: 'Elche' }, team: { id: '86' }, gameResult: 'D' } }, seasonTypes: [{ categories: [{ type: 'event', events: [{ eventId: 'b', stats: ['0', '0'] }, { eventId: 'a', stats: ['0', '1'] }] }] }] };

describe('My Players source normalization', () => {
  it('moves a saved identity in either direction without changing membership or mutating the original', () => {
    const original = DEFAULT_FOOTBALL_PLAYERS.map(p => ({ ...p }));
    const moved = moveFootballPlayer(original, original[4].id, original[0].id);
    expect(moved).toEqual([original[4], ...original.slice(0, 4)]);
    expect(moveFootballPlayer(moved, original[4].id, original[3].id)).toEqual(original);
    expect(original).toEqual(DEFAULT_FOOTBALL_PLAYERS);
    expect(moveFootballPlayer(original, 'missing', original[0].id)).toBe(original);
    expect(moveFootballPlayer(original, original[0].id, 'missing')).toBe(original);
    expect(moveFootballPlayer(original, original[0].id, original[0].id)).toBe(original);
    expect(moveFootballPlayer([], 'missing', 'also-missing')).toEqual([]);
  });
  it('keeps reported zeroes, joins stats by name and makes result scores relative to the player team', () => {
    const player = normalizeFootballPlayer(profile, roster, log, now)!;
    expect(player.goals).toBe(7); expect(player.assists).toBe(0); expect(player.photo).toBeUndefined(); expect(player.availability).toBeUndefined();
    expect(player.matches?.map(m => m.id)).toEqual(['a', 'b']);
    expect(player.matches?.[0]).toMatchObject({ goals: 1, assists: 0, score: '2–1', result: 'Won' });
    expect(isFootballPlayer(player)).toBe(true); expect(playerScoredRecently(player, now)).toBe(true);
  });
  it('never turns missing, invalid or mismatched stats into zeroes, form dots or a badge', () => {
    const player = normalizeFootballPlayer(profile, { ...roster, season: { year: 2025 } }, { ...log, names: ['goalAssists'] }, now)!;
    expect(player.goals).toBeUndefined(); expect(player.assists).toBeUndefined();
    expect(player.matches?.[0].goals).toBeUndefined(); expect(playerContribution(player.matches![0])).toBeUndefined();
    expect(playerScoredRecently(player, now)).toBe(false);
    expect(normalizePlayerMatches({ ...log, filters: [] }, '86', 2026, 'esp.1', now)).toBeUndefined();
    expect(normalizePlayerMatches({ ...log, events: { ...log.events, a: { ...log.events.a, gameDate: '2026-10-15T14:00Z' } } }, '86', 2026, 'esp.1', now)?.map(m => m.id)).toEqual(['b']);
    expect(playerContribution({ ...player.matches![0], goals: 0, assists: 0 })).toBe(false);
    expect(playerContribution({ ...player.matches![0], goals: 1, assists: undefined })).toBe(true);
  });
  it('uses explicit availability only, rejects unsafe links and handles the exact 24-hour badge boundary', () => {
    const player = normalizeFootballPlayer({ ...profile, athlete: { ...profile.athlete, headshot: { href: 'javascript:bad' }, status: { type: 'suspended' }, links: [{ rel: ['stats', 'desktop'], href: 'https://evil.test/' }] } }, roster, log, now)!;
    expect(player.availability).toBe('Suspended'); expect(player.link).toBeUndefined(); expect(player.photo).toBeUndefined();
    expect(normalizeFootballPlayer({ ...profile, athlete: { ...profile.athlete, status: { name: 'Injured' } } }, undefined, undefined, now)?.availability).toBe('Injured');
    expect(playerScoredRecently(player, Date.parse(log.events.a.gameDate) + 86400_000)).toBe(false);
    expect(playerScoredRecently(player, Date.parse(log.events.a.gameDate) - 1)).toBe(false);
  });
  it('preserves saved empty lists, removes duplicates, enforces eight and validates snapshots', () => {
    expect(normalizeFootballPlayers([])).toEqual([]); expect(normalizeFootballPlayers(null)).toEqual(DEFAULT_FOOTBALL_PLAYERS);
    expect(normalizeFootballPlayers([...DEFAULT_FOOTBALL_PLAYERS, ...DEFAULT_FOOTBALL_PLAYERS])).toHaveLength(5);
    expect(normalizeFootballPlayers(Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: `Player ${i}` })))).toHaveLength(8);
    expect(isFootballPlayersSnapshot({ source: 'ESPN', players: [{ ...normalizeFootballPlayer(profile, roster, log, now), goals: -1 }], unavailable: [] })).toBe(false);
  });
  it('round trips empty player choices in backups and leaves old backups unchanged', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, []);
    expect(parseLifeCalcBackup(backup).footballPlayers).toEqual([]);
    const old = { ...backup, schemaVersion: 10 } as Record<string, unknown>; delete old['lifecalc.football.favoritePlayers'];
    expect(parseLifeCalcBackup(old).footballPlayers).toBeNull();
  });
});
