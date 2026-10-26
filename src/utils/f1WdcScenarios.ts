import type { TitleEvent, TitleRace } from './f1TitleRace';
import type { F1Standing } from '@/src/types/f1';

export const GRAND_PRIX_POINTS = [0, 25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const SPRINT_POINTS = [0, 8, 7, 6, 5, 4, 3, 2, 1];
export type ScenarioPositions = Record<string, Record<string, number>>;
export interface PointsTarget { gained: number; final: number; wins: number; positions: number[]; status: 'points' | 'wins' | 'countback' }
export interface ScenarioTotal { driver: F1Standing; gained: number; final: number; wins: number | null }
export interface ScenarioResult { totals: ScenarioTotal[]; status: 'points' | 'wins' | 'countback' | 'lost' | 'invalid'; reason: string; errors: string[] }
export function eventPoints(event: TitleEvent, position: number) { return (event.kind === 'sprint' ? SPRINT_POINTS : GRAND_PRIX_POINTS)[position] ?? 0; }
export function scenarioDrivers(title: TitleRace) { return title.drivers.filter(row => row.status !== 'eliminated').map(row => row.driver); }

// Dynamic programming enumerates every attainable personal points total, while
// retaining a concrete finishing order with the most GP wins for each total.
export function personalPointsTargets(title: TitleRace, selectedId: string): PointsTarget[] {
  const drivers = scenarioDrivers(title), selected = drivers.find(row => row.id === selectedId);
  if (!selected) return [];
  let states = new Map<number, { wins: number; positions: number[] }>([[0, { wins: 0, positions: [] }]]);
  for (const event of title.events) {
    const next = new Map<number, { wins: number; positions: number[] }>();
    const scores = event.kind === 'sprint' ? SPRINT_POINTS : GRAND_PRIX_POINTS;
    for (const [gained, path] of states) for (let position = 0; position < scores.length; position++) {
      const sum = gained + scores[position];
      const wins = path.wins + Number(event.kind === 'race' && position === 1);
      if (!next.has(sum) || next.get(sum)!.wins < wins) next.set(sum, { wins, positions: [...path.positions, position] });
    }
    states = next;
  }
  const rivals = drivers.filter(row => row.id !== selectedId);
  return [...states].sort(([a], [b]) => a - b).flatMap(([gained, path]) => {
    const final = selected.points + gained;
    if (rivals.some(row => row.points > final)) return [];
    const tied = rivals.filter(row => row.points === final);
    const wins = selected.wins === null ? null : selected.wins + path.wins;
    if (wins !== null && tied.some(row => row.wins !== null && row.wins > wins)) return [];
    const status = !tied.length ? 'points' : wins !== null && tied.every(row => row.wins !== null && row.wins < wins) ? 'wins' : 'countback';
    return [{ gained, final, wins: path.wins, positions: path.positions, status }];
  });
}
export function makeScenario(title: TitleRace, selectedId: string, path: number[], pressure = false): ScenarioPositions {
  const drivers = scenarioDrivers(title);
  const selected = drivers.find(row => row.id === selectedId)!;
  const ceiling = selected.points + title.events.reduce((sum, event, i) => sum + eventPoints(event, path[i] ?? 0), 0);
  const allowances = Object.fromEntries(drivers.map(row => [row.id, Math.max(-1, Math.ceil(ceiling - row.points) - 1)]));
  return Object.fromEntries(title.events.map((event, index) => {
    const chosen = path[index] ?? 0;
    const used = new Set(chosen ? [chosen] : []);
    const row: Record<string, number> = { [selectedId]: chosen };
    for (const driver of drivers.filter(driver => driver.id !== selectedId)) {
      let position = 0;
      if (pressure) {
        const scores = event.kind === 'sprint' ? SPRINT_POINTS : GRAND_PRIX_POINTS;
        for (let p = 1; p < scores.length; p++) if (!used.has(p) && scores[p] <= allowances[driver.id]) { position = p; break; }
      }
      row[driver.id] = position;
      if (position) used.add(position);
      allowances[driver.id] -= eventPoints(event, position);
    }
    return [event.id, row];
  }));
}
export function changeScenarioPosition(positions: ScenarioPositions, eventId: string, driverId: string, position: number): ScenarioPositions {
  const row = { ...positions[eventId] }, old = row[driverId] ?? 0;
  // Two drivers cannot occupy the same scoring position. Swap when occupied.
  const occupant = position ? Object.keys(row).find(id => id !== driverId && row[id] === position) : undefined;
  if (occupant) row[occupant] = old;
  row[driverId] = position;
  return { ...positions, [eventId]: row };
}
export function countbackScenario(title: TitleRace, selectedId: string): ScenarioPositions | undefined {
  const drivers = scenarioDrivers(title), selected = drivers.find(row => row.id === selectedId);
  if (!selected || selected.wins === null) return;
  const ownPath = title.events.map(() => 1);
  const final = selected.points + title.events.reduce((sum, event) => sum + eventPoints(event, 1), 0);
  const wins = selected.wins + title.events.filter(event => event.kind === 'race').length;
  for (const rival of drivers.filter(row => row.id !== selectedId && row.wins !== null && row.wins < wins)) {
    const needed = final - rival.points;
    if (needed < 0) continue;
    let states = new Map<number, number[]>([[0, []]]);
    for (const event of title.events) {
      const scores = event.kind === 'sprint' ? SPRINT_POINTS : GRAND_PRIX_POINTS;
      const next = new Map<number, number[]>();
      for (const [points, path] of states) for (let position = 0; position < scores.length; position++) {
        if (position === 1 || points + scores[position] > needed) continue;
        const sum = points + scores[position];
        if (!next.has(sum)) next.set(sum, [...path, position]);
      }
      states = next;
    }
    const path = states.get(needed);
    if (!path) continue;
    const positions = makeScenario(title, selectedId, ownPath);
    title.events.forEach((event, i) => { positions[event.id][rival.id] = path[i]; });
    if (evaluateScenario(title, selectedId, positions).status === 'wins') return positions;
  }
}
export function evaluateScenario(title: TitleRace, selectedId: string, positions: ScenarioPositions): ScenarioResult {
  const drivers = scenarioDrivers(title), errors: string[] = [];
  const unmodelled = title.drivers.length - drivers.length;
  for (const event of title.events) {
    const scores = event.kind === 'sprint' ? SPRINT_POINTS : GRAND_PRIX_POINTS;
    const assigned = drivers.map(driver => positions[event.id]?.[driver.id]);
    if (assigned.some(position => !Number.isInteger(position) || position < 0 || position >= scores.length)) errors.push(`${event.race.name}: choose a result for every contender.`);
    const scoring = assigned.filter(position => position > 0);
    if (new Set(scoring).size !== scoring.length) errors.push(`${event.race.name}: scoring positions must be unique.`);
    // Unclassified DNFs can leave lower scoring places unawarded. Only holes
    // ahead of a chosen classified position need other drivers to fill them.
    if (Math.max(0, ...scoring) - scoring.length > unmodelled) errors.push(`${event.race.name}: assign the missing scoring places ahead of the chosen finishes.`);
  }
  const totals = drivers.map(driver => {
    let gained = 0, wins = driver.wins;
    for (const event of title.events) {
      const position = positions[event.id]?.[driver.id] ?? 0;
      gained += eventPoints(event, position);
      if (wins !== null && event.kind === 'race' && position === 1) wins++;
    }
    return { driver, gained, final: driver.points + gained, wins };
  }).sort((a, b) => b.final - a.final || (b.wins ?? -1) - (a.wins ?? -1) || Number(a.driver.position) - Number(b.driver.position));
  const selected = totals.find(row => row.driver.id === selectedId);
  if (!selected || errors.length) return { totals, status: 'invalid', reason: errors[0] ?? 'Choose a championship contender.', errors };
  const ahead = totals.filter(row => row.final > selected.final);
  if (ahead.length) return { totals, status: 'lost', reason: `${ahead[0].driver.name} finishes on ${ahead[0].final} points, ahead of ${selected.driver.name} on ${selected.final}.`, errors };
  const tied = totals.filter(row => row.driver.id !== selectedId && row.final === selected.final);
  if (!tied.length) {
    const runnerUp = totals.find(row => row.driver.id !== selectedId);
    return { totals, status: 'points', reason: `${selected.driver.name} wins on ${selected.final} points${runnerUp ? `, ${Number((selected.final - runnerUp.final).toFixed(2))} ahead of ${runnerUp.driver.name} (${runnerUp.final})` : ''}.`, errors };
  }
  if (selected.wins !== null && tied.some(row => row.wins !== null && row.wins > selected.wins!)) {
    const rival = tied.find(row => row.wins !== null && row.wins > selected.wins!)!;
    return { totals, status: 'lost', reason: `Tied on ${selected.final} points, but ${rival.driver.name} wins the race-win countback (${rival.wins} to ${selected.wins}).`, errors };
  }
  if (selected.wins !== null && tied.every(row => row.wins !== null && row.wins < selected.wins!)) return { totals, status: 'wins', reason: `${selected.driver.name} wins on race-win countback with ${selected.wins} Grand Prix wins after tying on ${selected.final} points.`, errors };
  return { totals, status: 'countback', reason: `Tied on ${selected.final} points. Verified second-place finishes and deeper countback are needed; this calculator cannot declare the WDC.`, errors };
}
