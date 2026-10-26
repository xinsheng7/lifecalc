import { describe, expect, it } from 'vitest';
import { calculateTitleRace } from '../../src/utils/f1TitleRace';
import { changeScenarioPosition, countbackScenario, evaluateScenario, makeScenario, personalPointsTargets } from '../../src/utils/f1WdcScenarios';
import type { F1Data, F1Standing } from '../../src/types/f1';

const driver = (id: string, points: number, position: string, wins: number | null): F1Standing => ({ id, name: id, points, position, wins, team: 'Team', nationality: '' });
function picture() {
  const rows = [325, 236, 221, 197, 196, 189, 128].map((points, i) => driver(String(i), points, String(i + 1), [8, 3, 1, 1, 1, 2, 0][i]));
  rows.push(...Array.from({ length: 16 }, (_, i) => driver(`other${i}`, 0, String(i + 8), 0)));
  const standings: F1Data = { season: '2026', standings: rows, races: [], resultDate: '2026-10-10T09:00:00Z' };
  const calendar: F1Data = { season: '2026', standings: [], races: Array.from({ length: 7 }, (_, i) => ({ round: String(i + 17), name: `Race ${i}`, date: `2026-11-${String(i + 1).padStart(2, '0')}`, country: 'USA', circuit: 'Circuit' })) };
  return calculateTitleRace(standings, calendar, Date.parse('2026-10-10T15:00:00Z'));
}
describe('WDC outcome scenarios', () => {
  it('finds attainable minimum points-only targets for all six actual contenders', () => {
    const title = picture();
    expect(['0', '1', '2', '3', '4', '5'].map(id => personalPointsTargets(title, id).find(row => row.status === 'points')?.gained)).toEqual([0, 90, 105, 129, 130, 137]);
    const targets = personalPointsTargets(title, '5');
    expect(targets.at(-1)?.final).toBe(364);
    expect(targets.some(row => row.gained === 174)).toBe(false);
  });
  it('loads a valid winning example for every listed target for every contender', () => {
    const title = picture();
    for (const id of ['0', '1', '2', '3', '4', '5']) for (const target of personalPointsTargets(title, id)) {
      const result = evaluateScenario(title, id, makeScenario(title, id, target.positions));
      expect(result.status).toBe(target.status);
      expect(result.totals.find(row => row.driver.id === id)?.final).toBe(target.final);
    }
  });
  it('lets rivals score without awarding duplicate positions or passing the selected driver', () => {
    const title = picture();
    const positions = makeScenario(title, '5', title.events.map(() => 1), true);
    const result = evaluateScenario(title, '5', positions);
    expect(result.status).toBe('points');
    expect(result.totals[0]).toMatchObject({ final: 364, gained: 175, wins: 9 });
    expect(result.totals.find(row => row.driver.id === '0')?.final).toBe(363);
    expect(result.totals.slice(1).some(row => row.gained > 0)).toBe(true);
  });
  it('swaps occupied scoring positions and allows multiple drivers to score zero', () => {
    const positions = { race: { a: 1, b: 2, c: 0 } };
    const swapped = changeScenarioPosition(positions, 'race', 'b', 1);
    expect(swapped.race).toEqual({ a: 2, b: 1, c: 0 });
    expect(changeScenarioPosition(swapped, 'race', 'b', 0).race).toEqual({ a: 2, b: 0, c: 0 });
    expect(positions.race).toEqual({ a: 1, b: 2, c: 0 });
  });
  it('swaps a zero-point driver into an occupied place without mutating other events', () => {
    const positions = { race: { a: 1, b: 0, c: 0 }, sprint: { a: 1, b: 2, c: 0 } };
    const swapped = changeScenarioPosition(positions, 'race', 'b', 1);
    expect(swapped.race).toEqual({ a: 0, b: 1, c: 0 });
    expect(swapped.sprint).toBe(positions.sprint);
    expect(positions.race.a).toBe(1);
  });
  it('rejects missing, fractional, negative and out-of-range assignments', () => {
    const title = picture(), eventId = title.events[0].id;
    for (const invalid of [-1, 1.5, 11, NaN, undefined]) {
      const positions = makeScenario(title, '5', title.events.map(() => 1));
      positions[eventId]['5'] = invalid as number;
      expect(evaluateScenario(title, '5', positions).status).toBe('invalid');
    }
  });
  it('keeps fractional existing points and strict rival ceilings accurate after recalculation', () => {
    const title = picture();
    title.drivers[0].driver = { ...title.drivers[0].driver, points: 325.5 };
    const minimum = personalPointsTargets(title, '5').find(row => row.status === 'points')!;
    expect(minimum.final).toBe(326);
    const positions = makeScenario(title, '5', title.events.map(() => 1), true);
    expect(evaluateScenario(title, '5', positions).status).toBe('points');
    expect(evaluateScenario(title, '5', positions).totals.find(row => row.driver.id === '0')!.final).toBeLessThan(364);
    const changed = changeScenarioPosition(positions, title.events[0].id, '5', 0);
    expect(evaluateScenario(title, '5', changed).totals.find(row => row.driver.id === '5')!.final).toBe(339);
    expect(evaluateScenario(title, '5', positions).totals.find(row => row.driver.id === '5')!.final).toBe(364);
  });
  it('constructs a valid equal-points win only when race-win countback proves the title', () => {
    const title = picture();
    const positions = countbackScenario(title, '5');
    expect(positions).toBeDefined();
    const result = evaluateScenario(title, '5', positions!);
    expect(result.status).toBe('wins');
    expect(result.totals.find(row => row.driver.id === '5')).toMatchObject({ final: 364, wins: 9 });
    expect(result.totals.find(row => row.driver.id === '0')).toMatchObject({ final: 364, wins: 8 });
    expect(countbackScenario(title, '2')).toBeUndefined();
  });
  it('detects duplicate results, missing scoring coverage and losing custom scenarios', () => {
    const title = picture();
    const positions = makeScenario(title, '5', title.events.map(() => 1));
    positions[title.events[0].id]['0'] = 1;
    expect(evaluateScenario(title, '5', positions).status).toBe('invalid');
    const losing = makeScenario(title, '5', title.events.map(() => 0));
    expect(evaluateScenario(title, '5', losing).status).toBe('lost');
    const incomplete = { ...title, drivers: title.drivers.slice(0, 6) };
    losing[title.events[0].id]['5'] = 10;
    expect(evaluateScenario(incomplete, '5', losing).status).toBe('invalid');
  });
  it('uses race wins for ties, leaves deeper countback unresolved and never treats a sprint as a GP win', () => {
    const title = picture();
    title.events = [{ ...title.events[0], kind: 'sprint', points: 8 }];
    title.drivers[0].driver = driver('0', 108, '1', 2);
    title.drivers[1].driver = driver('1', 100, '2', 3);
    for (const row of title.drivers.slice(2)) row.driver = { ...row.driver, points: 0, wins: 0 };
    const positions = makeScenario(title, '1', [1]);
    expect(evaluateScenario(title, '1', positions)).toMatchObject({ status: 'wins' });
    expect(evaluateScenario(title, '1', positions).totals.find(row => row.driver.id === '1')?.wins).toBe(3);
    title.drivers[1].driver.wins = 2;
    expect(evaluateScenario(title, '1', positions).status).toBe('countback');
    title.drivers[1].driver.wins = 1;
    expect(evaluateScenario(title, '1', positions).status).toBe('lost');
    title.drivers[1].driver.wins = null;
    expect(evaluateScenario(title, '1', positions).status).toBe('countback');
  });
});
