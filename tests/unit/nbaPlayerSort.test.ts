import { describe, expect, it } from 'vitest';
import { sortNbaPlayers } from '../../src/utils/nbaPlayerSort';
import type { NbaPlayer, NbaPlayerIdentity } from '../../src/types/nbaPlayers';

describe('NBA player list sorting', () => {
  const favorites: NbaPlayerIdentity[] = [{ id: '1', name: 'Zoe' }, { id: '2', name: 'Amy' }, { id: '3', name: 'Bo' }, { id: '4', name: 'Cal' }];
  const player = (id: string, points?: string): NbaPlayer => ({ id, name: id, season: '2026–27', fetchedAt: '2026-10-31T12:00:00Z', points });
  const players = { '1': player('1', '9.8'), '2': player('2', '12.2'), '3': player('3'), '4': player('4', '12.2') };
  it('defaults to the saved order without modifying it', () => {
    expect(sortNbaPlayers(favorites, players).map(p => p.id)).toEqual(['1', '2', '3', '4']);
    expect(favorites.map(p => p.id)).toEqual(['1', '2', '3', '4']);
  });
  it('sorts numbers numerically in both directions and leaves missing data last', () => {
    expect(sortNbaPlayers(favorites, players, { key: 'points', direction: 'desc' }).map(p => p.id)).toEqual(['2', '4', '1', '3']);
    expect(sortNbaPlayers(favorites, players, { key: 'points', direction: 'asc' }).map(p => p.id)).toEqual(['1', '2', '4', '3']);
  });
  it('sorts names without changing saved order', () => {
    expect(sortNbaPlayers(favorites, players, { key: 'player', direction: 'asc' }).map(p => p.id)).toEqual(['2', '3', '4', '1']);
    expect(favorites.map(p => p.id)).toEqual(['1', '2', '3', '4']);
  });
  it('treats a player without an unambiguous season row as missing', () => {
    const unverified = { ...players, '2': { ...players['2'], seasonStatsUnavailable: true } };
    expect(sortNbaPlayers(favorites, unverified, { key: 'points', direction: 'desc' }).map(p => p.id)).toEqual(['4', '1', '2', '3']);
  });
});
