import type { TitleRace } from './f1TitleRace';
import { eventPoints, GRAND_PRIX_POINTS, SPRINT_POINTS } from './f1WdcScenarios';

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
