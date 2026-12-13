import type { NbaRecentGame } from '../types/nbaPlayers';

/** Team W/L from the team's score first; never inferred from player points. */
export function nbaTeamResult(score?: string, result?: 'W' | 'L'): 'W' | 'L' | undefined {
  if (result === 'W' || result === 'L') return result;
  if (!score || !/^\s*\d+\s*[–-]\s*\d+\s*$/.test(score)) return undefined;
  const parts = score?.split(/[–-]/).map(Number);
  if (!parts || parts.length !== 2 || parts.some(value => !Number.isFinite(value)) || parts[0] === parts[1]) return undefined;
  return parts[0] > parts[1] ? 'W' : 'L';
}

export function nbaRecentMatchup(game: Pick<NbaRecentGame, 'matchup' | 'opponent'>) {
  return `${game.matchup.startsWith('@') ? '@' : 'vs'} ${game.opponent}`;
}

export function nbaRecentPointsLabel(game: NbaRecentGame) {
  if (game.status === 'played' && typeof game.points === 'number' && Number.isFinite(game.points)) return `${game.points} PTS`;
  if (game.status === 'dnp') return 'Did not play';
  return 'No player record';
}
