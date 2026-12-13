import { describe, expect, it } from 'vitest';
import { calculateTitleRace } from '../../src/utils/f1TitleRace';
import { clinchConditions, singleSessionClinchOptions } from '../../src/utils/f1ClinchConditions';
import type { F1Data, F1Standing } from '../../src/types/f1';

const driver = (id: string, points: number, wins: number | null, position: string): F1Standing => ({ id, name: id, points, wins, position, team: 'Mercedes', nationality: '' });
function title(rows: F1Standing[], sprint = false, rounds = 7) {
  const standings: F1Data = { season: '2026', round: '0', standings: rows, races: [] };
  const calendar: F1Data = { season: '2026', standings: [], races: Array.from({ length: rounds }, (_, i) => ({ round: String(i + 1), name: `Race ${i + 1}`, date: `2026-11-${String(i + 1).padStart(2, '0')}`, time: '12:00:00Z', circuit: '', country: 'USA', ...(sprint && i === 0 ? { sprintSchedule: { date: '2026-10-31', time: '12:00:00Z' } } : {}) })) };
  return calculateTitleRace(standings, calendar, Date.parse('2026-10-01'));
}

describe('earliest-clinch explanation', () => {
  it('finds the lowest unconditional finish and rival limits for Mexico', () => {
    const options = singleSessionClinchOptions(title([driver('Kimi', 365, 9, '1'), driver('Russell', 242, 3, '2'), driver('Hamilton', 241, 1, '3')], false, 5));
    expect(options.map(row => ({ from: row.from, to: row.to, restrictions: row.restrictions.map(r => [r.driver.id, r.position]) }))).toEqual([
      { from: 1, to: 9, restrictions: [] },
      { from: 10, to: 10, restrictions: [['Russell', 2]] },
      { from: 11, to: 11, restrictions: [['Russell', 2], ['Hamilton', 2]] },
    ]);
  });
  it('does not assume an unverified wins tiebreak', () => {
    const options = singleSessionClinchOptions(title([driver('Kimi', 365, null, '1'), driver('Russell', 242, 3, '2')], false, 5));
    expect(options.find(row => row.from <= 9 && row.to >= 9)?.restrictions).toMatchObject([{ driver: { id: 'Russell' }, position: 2 }]);
  });
  it('uses only sessions through the earliest event and allows a tie only with decisive verified wins', () => {
    const conditions = clinchConditions(title([driver('leader', 325, 8, '1'), driver('rival', 236, 3, '2'), driver('other', 197, 1, '3')]))!;
    expect(conditions.sessions.map(row => row.race.name)).toEqual(['Race 1', 'Race 2']);
    expect(conditions).toMatchObject({ gained: 50, points: 375, remaining: 125 });
    expect(conditions.rivals[0]).toMatchObject({ maximumGain: 14, ceiling: 375, countback: true });
    // A rival cannot win while the leader wins: two second places yield 36.
    expect(conditions.rivals[1]).toMatchObject({ maximumGain: 36, ceiling: 358, countback: false });
  });
  it.each([null, 0])('requires a strict points lead when leader wins are %s', wins => {
    const conditions = clinchConditions(title([driver('leader', 325, wins, '1'), driver('rival', 236, 3, '2')]))!;
    expect(conditions.rivals[0]).toMatchObject({ maximumGain: 13, ceiling: 374, countback: false });
  });
  it('handles fractional published points without admitting an unsafe rounded tie', () => {
    const conditions = clinchConditions(title([driver('leader', 325.5, 8, '1'), driver('rival', 236, 3, '2')]))!;
    expect(conditions.rivals[0]).toMatchObject({ maximumGain: 14, ceiling: 375, countback: false });
    expect(conditions.points).toBe(375.5);
  });
  it('includes sprint points and excludes already eliminated rivals', () => {
    const conditions = clinchConditions(title([driver('leader', 325, 8, '1'), driver('rival', 236, 3, '2'), driver('out', 0, 0, '3')], true))!;
    expect(conditions.sessions.map(row => row.kind)).toEqual(['sprint', 'race', 'race']);
    expect(conditions).toMatchObject({ gained: 58, points: 383, remaining: 125 });
    expect(conditions.rivals).toHaveLength(1);
    expect(conditions.rivals[0].maximumGain).toBe(22);
  });
  it('does not offer future clinch conditions after the championship is secured', () => {
    expect(clinchConditions(title([driver('leader', 1000, 8, '1'), driver('rival', 236, 3, '2')]))).toBeUndefined();
  });
  it('highlights only restrictive rivals and converts a non-attainable cap into a real GP finishing position', () => {
    const conditions = clinchConditions(title([
      driver('Kimi', 340, 8, '1'), driver('Russell', 238, 3, '2'), driver('Hamilton', 229, 1, '3'),
      driver('Max', 221, 1, '4'), driver('Leclerc', 215, 1, '5'), driver('Norris', 201, 2, '6'),
    ], false, 6))!;
    expect(conditions).toMatchObject({ points: 365, remaining: 125 });
    expect(conditions.rivals.filter(row => row.restricted).map(row => row.driver.name)).toEqual(['Russell', 'Hamilton']);
    expect(conditions.rivals[0]).toMatchObject({ maximumGain: 2, finish: { position: 9, points: 2 } });
    expect(conditions.rivals[1]).toMatchObject({ maximumGain: 11, finish: { position: 5, points: 10 } });
    expect(conditions.rivals[2]).toMatchObject({ maximumGain: 18, restricted: false });
  });
  it('derives a different finishing position when verified wins cannot settle a tie', () => {
    const conditions = clinchConditions(title([driver('Kimi', 340, 7, '1'), driver('Russell', 238, 3, '2')], false, 6))!;
    expect(conditions.rivals[0]).toMatchObject({ maximumGain: 1, countback: false, finish: { position: 10, points: 1 } });
  });
  it('uses sprint scoring rather than GP scoring for a sprint clinch', () => {
    const conditions = clinchConditions(title([driver('leader', 350, 12, '1'), driver('rival', 206, 3, '2')], true, 6))!;
    expect(conditions.event.kind).toBe('sprint');
    expect(conditions.rivals[0]).toMatchObject({ maximumGain: 2, finish: { position: 7, points: 2 } });
  });
  it('requires a non-scoring finish for a zero-point cap', () => {
    const conditions = clinchConditions(title([driver('leader', 341, null, '1'), driver('rival', 240, 3, '2')], false, 6))!;
    expect(conditions.rivals[0]).toMatchObject({ maximumGain: 0, finish: { position: 11, points: 0 } });
  });
  it('keeps combined points caps for multi-session paths without inventing a single finishing position', () => {
    const conditions = clinchConditions(title([driver('leader', 325, 8, '1'), driver('rival', 236, 3, '2')]))!;
    expect(conditions.sessions).toHaveLength(2);
    expect(conditions.rivals[0]).toMatchObject({ maximumGain: 14, restricted: true });
    expect(conditions.rivals[0].finish).toBeUndefined();
  });
});
