import type { TitleRace } from './f1TitleRace';
import { eventPoints, GRAND_PRIX_POINTS, SPRINT_POINTS } from './f1WdcScenarios';

/** Conditions for each finish when the next session alone can decide the title. */
export function singleSessionClinchOptions(title: TitleRace) {
  const event = title.earliest;
  if (!event || title.clinched || title.events[0]?.id !== event.id) return [];
  const leader = title.drivers[0].driver;
  const scores = event.kind === 'sprint' ? SPRINT_POINTS : GRAND_PRIX_POINTS;
  const racesLeft = title.events.slice(1).filter(row => row.kind === 'race').length;
  const options = Array.from({ length: scores.length }, (_, i) => {
    const position = i + 1; // The last entry represents all non-scoring finishes.
    const points = scores[position] ?? 0;
    const leaderWins = leader.wins === null ? null : leader.wins + Number(event.kind === 'race' && position === 1);
    const restrictions = title.drivers.slice(1).filter(row => row.status !== 'eliminated').flatMap(({ driver }) => {
      const permitted = Array.from({ length: scores.length }, (_, j) => j + 1).filter(rivalPosition => {
        if (rivalPosition === position && position < scores.length) return false;
        const rivalPoints = scores[rivalPosition] ?? 0;
        const gap = leader.points + points - driver.points - rivalPoints - event.pointsAfter;
        const rivalWins = driver.wins === null ? null : driver.wins + Number(event.kind === 'race' && rivalPosition === 1);
        return gap > 0 || (gap === 0 && leaderWins !== null && rivalWins !== null && leaderWins > rivalWins + racesLeft);
      });
      const available = Array.from({ length: scores.length }, (_, j) => j + 1).filter(p => p !== position || position === scores.length);
      if (permitted.length === available.length) return [];
      const first = permitted[0];
      return [{ driver, position: first, points: first === undefined ? undefined : scores[first] ?? 0 }];
    });
    return { position, points, restrictions };
  });
  const groups: { from: number; to: number; points: number; restrictions: typeof options[number]['restrictions'] }[] = [];
  for (const option of options) {
    const key = (rows: typeof option.restrictions) => rows.map(row => `${row.driver.id}:${row.position}`).join('|');
    const last = groups.at(-1);
    if (last && key(last.restrictions) === key(option.restrictions)) { last.to = option.position; last.points = option.points; }
    else groups.push({ from: option.position, to: option.position, points: option.points, restrictions: option.restrictions });
  }
  return groups;
}

/** Explain the existing earliest-clinch result without changing its calculation. */
export function clinchConditions(title: TitleRace) {
  const event = title.earliest;
  if (!event || title.clinched) return;
  const leader = title.drivers[0].driver;
  const sessions = title.events.slice(0, title.events.findIndex(row => row.id === event.id) + 1);
  const gained = sessions.reduce((sum, row) => sum + row.points, 0);
  const points = leader.points + gained;
  const wins = leader.wins === null ? null : leader.wins + sessions.filter(row => row.kind === 'race').length;
  const racesLeft = title.events.slice(sessions.length).filter(row => row.kind === 'race').length;
  // With the leader winning, a rival can finish no higher than second.
  const availableToRival = sessions.reduce((sum, row) => sum + eventPoints(row, 2), 0);
  const rivals = title.drivers.filter(row => row.driver.id !== leader.id && row.status !== 'eliminated').map(({ driver }) => {
    const threshold = Number((points - event.pointsAfter - driver.points).toFixed(2));
    const canUseCountback = Number.isInteger(threshold) && wins !== null && driver.wins !== null && wins > driver.wins + racesLeft;
    const maximumGain = Math.min(availableToRival, canUseCountback ? threshold : Math.ceil(threshold) - 1);
    const countback = canUseCountback && maximumGain === threshold;
    const restricted = maximumGain < availableToRival;
    // A position limit is meaningful only for one session. Multiple sessions
    // retain their combined points cap rather than implying one finishing order.
    let finish: { position: number; points: number } | undefined;
    if (sessions.length === 1 && restricted) {
      const scores = event.kind === 'sprint' ? SPRINT_POINTS : GRAND_PRIX_POINTS;
      const allowed = scores.findIndex((score, index) => index > 1 && score <= maximumGain);
      const position = allowed >= 0 ? allowed : scores.length;
      finish = { position, points: scores[position] ?? 0 };
    }
    return { driver, maximumGain, ceiling: driver.points + maximumGain + event.pointsAfter, countback, restricted, finish };
  });
  return { event, leader, sessions, gained, points, wins, rivals, remaining: event.pointsAfter, racesLeft };
}
