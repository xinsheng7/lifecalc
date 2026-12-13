import { nbaSafeLogo } from './nba.ts';
import type { NbaStandingsSnapshot, NbaStandingsStat } from '../types/nbaStandings.ts';

export const NBA_STANDINGS_STATS: NbaStandingsStat[] = ['wins', 'losses', 'winpercent', 'gamesbehind', 'home', 'road', 'vsdiv', 'vsconf', 'avgpointsfor', 'avgpointsagainst', 'differential', 'streak', 'lasttengames', 'pointsfor', 'pointsagainst', 'pointdifferential'];

export function nbaStandingsValid(value: unknown): value is NbaStandingsSnapshot {
  if (!value || typeof value !== 'object') return false;
  const data = value as NbaStandingsSnapshot;
  const fetched = Date.parse(data.fetchedAt), refresh = Date.parse(data.refreshAt);
  if (data.version !== 1 || data.source !== 'ESPN' || !['league', 'conference', 'division', 'cup'].includes(data.view) || typeof data.season !== 'string' || !/^\d{4}-\d{2}$/.test(data.season) || !Number.isInteger(data.seasonYear) || data.seasonYear !== Number(data.season.slice(0, 4)) + 1 || !Number.isFinite(fetched) || !Number.isFinite(refresh) || refresh < fetched || refresh - fetched > 300_000 || typeof data.cached !== 'boolean' || data.warning !== undefined && typeof data.warning !== 'string' || !Array.isArray(data.groups)) return false;
  const sizes = data.view === 'league' ? [30] : data.view === 'conference' ? [15, 15] : [5, 5, 5, 5, 5, 5];
  if (data.groups.length !== sizes.length) return false;
  const ids = new Set<string>();
  return data.groups.every((group, index) => {
    if (!group || typeof group.name !== 'string' || !group.name.trim() || group.conference !== undefined && typeof group.conference !== 'string' || !Array.isArray(group.rows) || group.rows.length !== sizes[index]) return false;
    return group.rows.every(row => {
      if (!row || !row.team || typeof row.team.id !== 'string' || !/^\d+$/.test(row.team.id) || ids.has(row.team.id) || typeof row.team.name !== 'string' || !row.team.name.trim() || typeof row.team.abbreviation !== 'string' || !row.team.abbreviation.trim() || row.team.logo !== undefined && nbaSafeLogo(row.team.logo) !== row.team.logo || !row.stats || typeof row.stats !== 'object' || !/^\d+$/.test(row.stats.wins ?? '') || !/^\d+$/.test(row.stats.losses ?? '')) return false;
      ids.add(row.team.id);
      return Object.entries(row.stats).every(([key, stat]) => NBA_STANDINGS_STATS.includes(key as NbaStandingsStat) && typeof stat === 'string' && stat.length > 0 && stat.length <= 24);
    });
  });
}
