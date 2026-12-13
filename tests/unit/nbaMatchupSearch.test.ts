import { describe, expect, it } from 'vitest';
import { findNbaMatchups } from '../../src/components/nba/NbaMatchupSearch';
import type { NbaGame } from '../../src/types/nba';

const now = Date.parse('2026-10-22T02:00:00Z');
const game: NbaGame = { id: '1', date: '2026-11-22T02:00:00Z', timeConfirmed: true, state: 'pre', status: 'Scheduled', statusCode: 'STATUS_SCHEDULED', home: { id: '13', name: 'Los Angeles Lakers', abbreviation: 'LAL' }, away: { id: '9', name: 'Golden State Warriors', abbreviation: 'GSW' } };
describe('NBA matchup search', () => {
  it('finds either home or away opponents by name or abbreviation in date order', () => {
    const other = { ...game, id: '2', date: '2026-11-01T02:00:00Z', home: game.away, away: game.home };
    expect(findNbaMatchups([game, other], '13', 'warriors', now).map(row => row.id)).toEqual(['2', '1']);
    expect(findNbaMatchups([game], '13', 'gsw', now)).toHaveLength(1);
    expect(findNbaMatchups([game], '9', 'lakers', now)).toHaveLength(1);
  });
  it('does not present completed, past or unrelated games as upcoming', () => {
    expect(findNbaMatchups([{ ...game, state: 'post' }, { ...game, id: '2', date: '2026-10-21T00:00:00Z' }], '13', 'warriors', now)).toEqual([]);
    expect(findNbaMatchups([game], '20', 'warriors', now)).toEqual([]);
    expect(findNbaMatchups([game], '13', 'w', now)).toEqual([]);
  });
  it('retains live and time-unconfirmed games on the current Malaysia day', () => {
    const live = { ...game, id: 'live', state: 'in' as const, date: '2026-10-22T00:00:00Z' };
    const unconfirmed = { ...game, id: 'tbc', timeConfirmed: false, date: '2026-10-21T16:00:00Z' };
    expect(findNbaMatchups([live, unconfirmed], '13', 'warriors', now).map(row => row.id)).toEqual(['tbc', 'live']);
  });
});
