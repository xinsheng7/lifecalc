import type { F1Data, F1Race, F1Standing } from '@/src/types/f1';

export interface TitleEvent {
  id: string; race: F1Race; kind: 'race' | 'sprint'; date: string; time?: string;
  points: number; pending: boolean; pointsAfter: number;
}
export interface TitleDriver {
  driver: F1Standing; gap: number; maximum: number;
  status: 'leader' | 'contender' | 'tie' | 'eliminated';
}
export interface TitleRace {
  unavailable?: string; events: TitleEvent[]; drivers: TitleDriver[];
  points: number; grandsPrix: number; sprints: number; completed: number;
  clinched: boolean; earliest?: TitleEvent; latest?: TitleEvent; awaitingStandings: boolean;
}

// A strict points lead always clinches. On equal points, first-place countback
// can settle the title; otherwise deeper countback stays explicitly unresolved.
function beatsOnCountback(leaderWins: number | null, rivalWins: number | null, racesLeft: number) {
  return leaderWins !== null && rivalWins !== null && leaderWins > rivalWins + racesLeft;
}
export function calculateTitleRace(standings: F1Data, calendar: F1Data, now = Date.now()): TitleRace {
  const empty: TitleRace = { events: [], drivers: [], points: 0, grandsPrix: 0, sprints: 0, completed: 0, clinched: false, awaitingStandings: false };
  if (standings.season !== calendar.season || !calendar.races.length) return { ...empty, unavailable: 'A matching season calendar is needed to calculate the title race.' };
  if (Number(standings.season) < 2025) return { ...empty, unavailable: 'Championship calculations are available for 2025 onwards. Earlier seasons used different points rules.' };
  const rows = standings.standings.filter(row => /^[1-9]\d*$/.test(row.position)).sort((a, b) => b.points - a.points || Number(a.position) - Number(b.position));
  if (rows.length < 2) return { ...empty, unavailable: 'Waiting for complete driver standings before calculating championship contenders.' };
  const cutoff = standings.resultDate ? Date.parse(standings.resultDate) : NaN;
  const round = Number(standings.round);
  if (!Number.isFinite(cutoff) && (!standings.round || !Number.isFinite(round))) return { ...empty, unavailable: 'The standings need a confirmed result date or round before remaining points can be calculated.' };
  const events: TitleEvent[] = [];
  let completed = 0;
  for (const race of calendar.races) {
    const schedule = race.sprintSchedule ?? race.sprint;
    for (const kind of ['sprint', 'race'] as const) {
      if (kind === 'sprint' && !schedule) continue;
      const date = kind === 'sprint' ? schedule!.date : race.date;
      const time = kind === 'sprint' ? schedule!.time : race.time;
      const start = Date.parse(`${date}T${time ?? '23:59:59Z'}`);
      if (!Number.isFinite(start)) return { ...empty, unavailable: 'An event date is unavailable. Refresh the calendar to calculate remaining points.' };
      // Consume only results included in these standings, never the wall clock.
      const included = Number.isFinite(cutoff) ? start <= cutoff : Number(race.round) <= round;
      if (included) { if (kind === 'race') completed++; continue; }
      events.push({ id: `${race.round}-${kind}`, race, kind, date, time, points: kind === 'sprint' ? 8 : 25, pending: start <= now, pointsAfter: 0 });
    }
  }
  events.sort((a, b) => Date.parse(`${a.date}T${a.time ?? '23:59:59Z'}`) - Date.parse(`${b.date}T${b.time ?? '23:59:59Z'}`));
  const points = events.reduce((sum, event) => sum + event.points, 0);
  const grandsPrix = events.filter(event => event.kind === 'race').length;
  const leader = rows[0];
  const drivers: TitleDriver[] = rows.map((driver, i) => {
    const maximum = driver.points + points;
    const eliminated = maximum < leader.points || (maximum === leader.points && beatsOnCountback(leader.wins, driver.wins, grandsPrix));
    return { driver, maximum, gap: leader.points - driver.points, status: i === 0 ? 'leader' : eliminated ? 'eliminated' : maximum === leader.points ? 'tie' : 'contender' };
  });
  const clinched = drivers.slice(1).every(row => row.status === 'eliminated');
  let gained = 0, winsGained = 0;
  let earliest: TitleEvent | undefined;
  for (const event of events) {
    gained += event.points;
    if (event.kind === 'race') winsGained++;
    event.pointsAfter = points - gained;
    if (!earliest && !clinched && rows.slice(1).every(rival => {
      const projectedLead = leader.points + gained - rival.points;
      return projectedLead > event.pointsAfter || (projectedLead === event.pointsAfter && beatsOnCountback(leader.wins === null ? null : leader.wins + winsGained, rival.wins, grandsPrix - winsGained));
    })) earliest = event;
  }
  return { events, drivers, points, grandsPrix, sprints: events.length - grandsPrix, completed, clinched, earliest, latest: events.at(-1), awaitingStandings: events.some(event => event.pending) };
}
