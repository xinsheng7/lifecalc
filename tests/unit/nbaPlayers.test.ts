import { describe, expect, it } from 'vitest';
import { nbaPlayerTeamGames, normalizeNbaPlayer } from '../../src/server/nbaPlayers';
import type { NbaStandingsSnapshot } from '../../src/types/nbaStandings';

describe('NBA player season stats', () => {
  const profile = { athlete: { id: '1966', displayName: 'Player' }, season: { year: 2027 }, league: { slug: 'nba' } };
  it('uses the current season averages, not career or a previous year', () => {
    const player = normalizeNbaPlayer(profile, { categories: [{ name: 'averages', names: ['gamesPlayed', 'avgPoints', 'avgRebounds', 'avgAssists'], statistics: [{ season: { year: 2026 }, stats: ['80', '40', '10', '9'] }, { season: { year: 2027 }, stats: ['5', '25.4', '7.2', '6.1'] }] }] });
    expect(player).toMatchObject({ season: '2026–27', games: '5', points: '25.4', rebounds: '7.2', assists: '6.1' });
  });
  it('does not misrepresent a single team split as the full season', () => {
    const player = normalizeNbaPlayer(profile, { categories: [{ name: 'averages', names: ['avgPoints'], statistics: [{ season: { year: 2027 }, teamId: '1', stats: ['20'] }, { season: { year: 2027 }, teamId: '2', stats: ['30'] }] }] });
    expect(player?.points).toBeUndefined();
  });
  it('rejects a different season or competition', () => {
    expect(normalizeNbaPlayer(profile, { filters: [{ name: 'season', value: '2026' }] })).toBeUndefined();
    expect(normalizeNbaPlayer(profile, { filters: [{ name: 'seasontype', value: '3' }] })).toBeUndefined();
  });
  it('uses only an ESPN-hosted team logo from the player profile', () => {
    const team = { displayName: 'Team', logos: [{ href: 'https://a.espncdn.com/i/teamlogos/nba/500/phi.png', rel: ['default'] }] };
    expect(normalizeNbaPlayer({ ...profile, athlete: { ...profile.athlete, team } }, {})?.teamLogo).toBe(team.logos[0].href);
    expect(normalizeNbaPlayer({ ...profile, athlete: { ...profile.athlete, team: { ...team, logos: [{ href: 'https://example.com/logo.png' }] } } }, {})?.teamLogo).toBeUndefined();
  });
  it('preserves ESPN jersey numbers and team abbreviations without inventing missing values', () => {
    const athlete = { ...profile.athlete, jersey: '00', team: { displayName: 'Oklahoma City Thunder', shortDisplayName: 'Thunder', abbreviation: 'OKC' } };
    expect(normalizeNbaPlayer({ ...profile, athlete }, {})).toMatchObject({ jersey: '00', team: 'Oklahoma City Thunder', teamShortName: 'Thunder', teamAbbreviation: 'OKC' });
    expect(normalizeNbaPlayer({ ...profile, athlete: { ...athlete, jersey: '0' } }, {})?.jersey).toBe('0');
    expect(normalizeNbaPlayer({ ...profile, athlete: { ...athlete, jersey: 'N/A', team: { displayName: 'Team', abbreviation: '' } } }, {})).toMatchObject({ jersey: undefined, teamAbbreviation: undefined });
  });
  it('maps additional ESPN averages and percentages for the requested season', () => {
    const player = normalizeNbaPlayer(profile, { categories: [{ name: 'averages', labels: ['GP', 'MIN', 'PTS', 'REB', 'AST', 'FG%', '3P%', 'STL', 'BLK'], statistics: [{ season: { year: 2026 }, stats: ['80', '20', '11', '1', '2', '20.0', '10.0', '0.1', '0.2'] }, { season: { year: 2027 }, stats: ['5', '35.8', '25.4', '7.2', '6.1', '51.5', '.317', '1.2', '0.6'] }] }] });
    expect(player).toMatchObject({ games: '5', minutes: '35.8', points: '25.4', rebounds: '7.2', assists: '6.1', fieldGoalPct: '51.5', threePointPct: '31.7', steals: '1.2', blocks: '0.6' });
  });
  it('leaves unavailable stats and ambiguous traded-player averages empty', () => {
    const player = normalizeNbaPlayer(profile, { categories: [{ name: 'averages', names: ['avgMinutes', 'fieldGoalPct', 'avgSteals', 'avgBlocks'], totals: ['36', '55', '1.2', '0.4'], statistics: [{ season: { year: 2027 }, teamId: '1', stats: ['30', '50', '1.1', '0.3'] }, { season: { year: 2027 }, teamId: '2', stats: ['33', '52', '1.3', '0.5'] }] }] });
    expect(player).toMatchObject({ minutes: undefined, fieldGoalPct: undefined, steals: undefined, blocks: undefined });
    const partial = normalizeNbaPlayer(profile, { categories: [{ name: 'averages', names: ['avgMinutes', 'fieldGoalPct', 'avgSteals'], statistics: [{ season: { year: 2027 }, stats: ['0', '—', '0.0'] }] }] });
    expect(partial).toMatchObject({ minutes: '0', fieldGoalPct: undefined, steals: '0.0', blocks: undefined });
  });
  it('marks career totals as unavailable to the list when the current season has no row', () => {
    const player = normalizeNbaPlayer(profile, { categories: [{ name: 'averages', labels: ['GP', 'PTS'], totals: ['1000', '25.0'], statistics: [{ season: { year: 2026 }, stats: ['60', '20.9'] }] }] });
    expect(player?.seasonStatsUnavailable).toBe(true);
  });
});

describe('NBA player team game totals', () => {
  const now = Date.parse('2026-11-01T12:00:00Z');
  const profile = { athlete: { id: '1', displayName: 'Player', team: { id: '20' } }, season: { year: 2027 }, league: { slug: 'nba' } };
  const stats = { categories: [{ name: 'averages', statistics: [{ season: { year: 2027 }, teamId: '20', stats: ['5'] }] }] };
  const standings = { seasonYear: 2027, fetchedAt: new Date(now).toISOString(), groups: [{ rows: [{ team: { id: '20' }, stats: { wins: '4', losses: '3' } }] }] } as NbaStandingsSnapshot;
  it('uses the matching current-season team record', () => {
    expect(nbaPlayerTeamGames(profile, stats, standings, '5', now)).toBe(7);
  });
  it('does not combine ambiguous, traded, mismatched, stale or impossible data', () => {
    expect(nbaPlayerTeamGames(profile, { categories: [{ name: 'averages', statistics: [...stats.categories[0].statistics, { season: { year: 2027 }, teamId: '13', stats: ['2'] }] }] }, standings, '5', now)).toBeUndefined();
    expect(nbaPlayerTeamGames({ ...profile, athlete: { ...profile.athlete, team: { id: '13' } } }, stats, standings, '5', now)).toBeUndefined();
    expect(nbaPlayerTeamGames(profile, stats, { ...standings, seasonYear: 2026 }, '5', now)).toBeUndefined();
    expect(nbaPlayerTeamGames(profile, stats, standings, '5', now + 900_001)).toBeUndefined();
    expect(nbaPlayerTeamGames(profile, stats, standings, '8', now)).toBeUndefined();
    expect(nbaPlayerTeamGames(profile, stats, { ...standings, warning: 'Old data' }, '5', now)).toBeUndefined();
  });
});
