import { FOOTBALL_COMPETITIONS } from '../data/footballCompetitions';
import type { FootballClub, FootballMatch, FootballTeamDirectory } from '../types/football';
import { footballGroups, mytDay } from '../utils/football';

export const FOOTBALL_TEAMS_KEY = 'lifecalc.football.favoriteTeams';
export const FOOTBALL_COMPETITIONS_KEY = 'lifecalc.football.favoriteCompetitions';
export const FOOTBALL_DIRECTORY_KEY = 'lifecalc.football.teamDirectory.v1';
// User-requested defaults, using identities verified in ESPN's team directory.
export const DEFAULT_FAVORITE_TEAMS: FootballClub[] = [
  { id: '86', name: 'Real Madrid', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/86.png', competitions: ['esp.1'] },
  { id: '83', name: 'FC Barcelona', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/83.png', competitions: ['esp.1'] },
];
export const DEFAULT_FAVORITE_COMPETITIONS = ['eng.1', 'esp.1', 'uefa.champions'];

export function isFootballClub(value: unknown): value is FootballClub {
  if (!value || typeof value !== 'object') return false;
  const club = value as FootballClub;
  return typeof club.id === 'string' && /^\d{1,12}$/.test(club.id) && typeof club.name === 'string' && club.name.length > 0
    && (club.logo === undefined || (typeof club.logo === 'string' && /^https:\/\/a\.espncdn\.com\//.test(club.logo)))
    && Array.isArray(club.competitions) && club.competitions.every(id => FOOTBALL_COMPETITIONS.some(competition => competition.id === id));
}

export function normalizeFavoriteTeams(value: unknown): FootballClub[] {
  if (!Array.isArray(value)) return DEFAULT_FAVORITE_TEAMS;
  return [...new Map(value.filter(isFootballClub).map(team => [team.id, team])).values()];
}

export function normalizeFavoriteCompetitions(value: unknown): string[] {
  if (!Array.isArray(value)) return DEFAULT_FAVORITE_COMPETITIONS;
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && FOOTBALL_COMPETITIONS.some(competition => competition.id === id)))];
}

export function moveFavoriteTeam(teams: FootballClub[], id: string, direction: -1 | 1) {
  const index = teams.findIndex(team => team.id === id), next = index + direction;
  if (index < 0 || next < 0 || next >= teams.length) return teams;
  const reordered = [...teams];
  [reordered[index], reordered[next]] = [reordered[next], reordered[index]];
  return reordered;
}

export function matchHasFavoriteTeam(match: FootballMatch, ids: Set<string>) {
  return (!!match.home.id && ids.has(match.home.id)) || (!!match.away.id && ids.has(match.away.id));
}

export function uniqueFootballMatches(matches: FootballMatch[]) {
  // ESPN event IDs are global, including matches where both clubs are favorites.
  return [...new Map(matches.map(match => [match.id.split(':').at(-1), match])).values()];
}

/** Keep newer MYT days ahead of older results; favor clubs only within a day. */
export function prioritizeFootballResults(matches: FootballMatch[], teamIds: Set<string>) {
  return matches.map(match => ({ match, day: mytDay(match.date), time: Date.parse(match.date), favorite: matchHasFavoriteTeam(match, teamIds) }))
    .sort((a, b) => b.day.localeCompare(a.day) || Number(b.favorite) - Number(a.favorite) || b.time - a.time)
    .map(item => item.match);
}

export function favoriteFootballGroups(matches: FootballMatch[], teamIds: Set<string>, competitions: Set<string>, now: number, all: boolean) {
  const unique = uniqueFootballMatches(matches);
  const team = unique.filter(match => matchHasFavoriteTeam(match, teamIds));
  const remaining = unique.filter(match => !matchHasFavoriteTeam(match, teamIds));
  const fromCompetitions = remaining.filter(match => competitions.has(match.competition));
  const other = all ? remaining.filter(match => !competitions.has(match.competition)) : [];
  const group = (items: FootballMatch[]) => footballGroups(items.filter(match => match.state !== 'post').sort((a, b) => Date.parse(a.date) - Date.parse(b.date)), now);
  const rank = (match: FootballMatch) => matchHasFavoriteTeam(match, teamIds) ? 0 : competitions.has(match.competition) ? 1 : 2;
  const results = prioritizeFootballResults(unique.filter(match => match.state === 'post' && (all || rank(match) < 2)), teamIds);
  return { teams: group(team), competitions: group(fromCompetitions), other: group(other), results };
}

export function footballClubsFromMatches(matches: FootballMatch[]): FootballClub[] {
  const clubs = new Map<string, FootballClub>();
  for (const match of matches) for (const team of [match.home, match.away]) {
    if (!team.id) continue;
    const existing = clubs.get(team.id);
    clubs.set(team.id, { id: team.id, name: team.name, logo: team.logo, competitions: [...new Set([...(existing?.competitions ?? []), match.competition])] });
  }
  return [...clubs.values()];
}

export function isFootballTeamDirectory(value: unknown): value is FootballTeamDirectory {
  if (!value || typeof value !== 'object') return false;
  const directory = value as FootballTeamDirectory;
  return directory.source === 'ESPN' && Number.isFinite(Date.parse(directory.fetchedAt)) && typeof directory.stale === 'boolean'
    && Array.isArray(directory.unavailableCompetitions) && directory.unavailableCompetitions.every(id => typeof id === 'string')
    && Array.isArray(directory.teams) && directory.teams.every(isFootballClub);
}
