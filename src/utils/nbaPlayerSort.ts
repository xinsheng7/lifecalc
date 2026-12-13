import type { NbaPlayer, NbaPlayerIdentity } from '../types/nbaPlayers';

export type NbaPlayerStat = 'games' | 'minutes' | 'points' | 'rebounds' | 'assists' | 'fieldGoalPct' | 'threePointPct' | 'steals' | 'blocks';
export type NbaPlayerSort = { key: 'player' | NbaPlayerStat; direction: 'asc' | 'desc' };

export function sortNbaPlayers(favorites: NbaPlayerIdentity[], players: Record<string, NbaPlayer>, sort?: NbaPlayerSort) {
  if (!sort) return favorites;
  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  const numeric = (id: string) => {
    if (sort.key === 'player') return undefined;
    const value = players[id]?.seasonStatsUnavailable ? undefined : players[id]?.[sort.key];
    if (typeof value !== 'string' || !value.trim() || !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  };
  return favorites.map((player, index) => ({ player, index })).sort((a, b) => {
    if (sort.key === 'player') {
      return collator.compare(a.player.name, b.player.name) * (sort.direction === 'asc' ? 1 : -1) || a.index - b.index;
    }
    const left = numeric(a.player.id), right = numeric(b.player.id);
    if (left === undefined || right === undefined) return left === undefined && right === undefined ? a.index - b.index : left === undefined ? 1 : -1;
    return (left - right) * (sort.direction === 'asc' ? 1 : -1) || a.index - b.index;
  }).map(item => item.player);
}
