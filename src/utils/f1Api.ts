import type { F1Data, F1Resource, F1Standing, F1ResourceTab } from '@/src/types/f1';
import { parseRaceLaps, parseRaceTime } from './f1Result';

const TTL = 60_000;
const pending = new Map<string, Promise<F1Resource>>();
type JsonObject = Record<string, unknown>;
function object(value: unknown): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Unexpected F1 data format.');
  return value as JsonObject;
}
function string(value: unknown): string {
  if (typeof value !== 'string' || !value) throw new Error('Incomplete F1 data.');
  return value;
}
function number(value: unknown): number {
  const n = Number(string(value));
  if (!Number.isFinite(n) || n < 0) throw new Error('Invalid F1 points or wins.');
  return n;
}
export function parseF1Data(payload: unknown, tab: F1ResourceTab, season: string): F1Data {
  const mr = object(object(payload).MRData);
  const metadata = object(payload).LifeCalc as JsonObject | undefined;
  const freshness = metadata ? {
    source: typeof metadata.source === 'string' ? metadata.source : undefined,
    raceName: typeof metadata.raceName === 'string' ? metadata.raceName : undefined,
    circuit: typeof metadata.circuit === 'string' ? metadata.circuit : undefined,
    resultDate: typeof metadata.resultDate === 'string' && Number.isFinite(Date.parse(metadata.resultDate)) ? metadata.resultDate : undefined,
    warning: typeof metadata.warning === 'string' ? metadata.warning : undefined,
  } : {};
  const table = object(tab === 'calendar' ? mr.RaceTable : mr.StandingsTable);
  if (table.season !== season) throw new Error('The provider returned a different season.');
  if (tab === 'calendar') {
    if (!Array.isArray(table.Races)) throw new Error('Missing race calendar.');
    return { season, standings: [], ...freshness, races: table.Races.map((value) => {
      const race = object(value), circuit = object(race.Circuit);
      const date = string(race.date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))) throw new Error('Invalid race date.');
      const time = typeof race.time === 'string' ? race.time : undefined;
      if (time && !Number.isFinite(Date.parse(`${date}T${time}`))) throw new Error('Invalid race time.');
      const rawSession = race.LifeCalcSession as JsonObject | undefined;
      const session = rawSession && typeof rawSession.start === 'string' && typeof rawSession.end === 'string'
        && Number.isFinite(Date.parse(rawSession.start)) && Number.isFinite(Date.parse(rawSession.end))
        && Date.parse(rawSession.end) > Date.parse(rawSession.start)
        ? { start: rawSession.start, end: rawSession.end, cancelled: rawSession.cancelled === true } : undefined;
      const schedule = race.Sprint ? object(race.Sprint) : undefined;
      const scheduleDate = schedule ? string(schedule.date) : undefined;
      const scheduleTime = typeof schedule?.time === 'string' ? schedule.time : undefined;
      if (scheduleDate && (!/^\d{4}-\d{2}-\d{2}$/.test(scheduleDate) || !Number.isFinite(Date.parse(`${scheduleDate}T${scheduleTime ?? '12:00:00Z'}`)))) throw new Error('Invalid scheduled sprint date.');
      const winner = race.LifeCalcWinner ? object(race.LifeCalcWinner) : undefined;
      const sprint = race.LifeCalcSprint ? object(race.LifeCalcSprint) : undefined;
      const sprintWinner = sprint?.winner ? object(sprint.winner) : undefined;
      const sprintDate = sprint ? string(sprint.date) : undefined;
      const sprintTime = typeof sprint?.time === 'string' ? sprint.time : undefined;
      if (sprintDate && (!/^\d{4}-\d{2}-\d{2}$/.test(sprintDate) || !Number.isFinite(Date.parse(`${sprintDate}T${sprintTime ?? '12:00:00Z'}`)))) throw new Error('Invalid sprint date.');
      return { round: string(race.round), name: string(race.raceName), circuit: string(circuit.circuitName),
        circuitId: typeof circuit.circuitId === 'string' ? circuit.circuitId : undefined,
        country: string(object(circuit.Location).country), date, time, session,
        sprintSchedule: scheduleDate ? { date: scheduleDate, time: scheduleTime } : undefined,
        sprint: sprintWinner && sprintDate ? { date: sprintDate, time: sprintTime, winner: { id: typeof sprintWinner.id === 'string' ? sprintWinner.id : undefined,
          name: string(sprintWinner.name), team: typeof sprintWinner.team === 'string' ? sprintWinner.team : '', source: string(sprintWinner.source),
          laps: parseRaceLaps(sprintWinner.laps), time: parseRaceTime(sprintWinner.time) } } : undefined,
        winner: winner ? { id: typeof winner.id === 'string' ? winner.id : undefined, name: string(winner.name),
          team: typeof winner.team === 'string' ? winner.team : '', source: string(winner.source),
          laps: parseRaceLaps(winner.laps), time: parseRaceTime(winner.time) } : undefined };
    }).sort((a, b) => Number(a.round) - Number(b.round)) };
  }
  if (!Array.isArray(table.StandingsLists)) throw new Error('Missing championship standings.');
  if (!table.StandingsLists.length) return { season, standings: [], races: [] };
  const list = object(table.StandingsLists[0]);
  if (list.season !== season) throw new Error('The standings belong to a different season.');
  const rows = tab === 'drivers' ? list.DriverStandings : list.ConstructorStandings;
  if (!Array.isArray(rows)) throw new Error('Missing championship standings.');
  const standings: F1Standing[] = rows.map((value) => {
    const row = object(value), person = object(tab === 'drivers' ? row.Driver : row.Constructor);
    const teams = tab === 'drivers' && Array.isArray(row.Constructors)
      ? row.Constructors.map((team) => string(object(team).name)).join(' / ') : '';
    return { id: string(tab === 'drivers' ? person.driverId : person.constructorId),
      position: string(row.positionText ?? row.position),
      name: tab === 'drivers' ? `${string(person.givenName)} ${string(person.familyName)}` : string(person.name),
      familyName: tab === 'drivers' ? string(person.familyName) : undefined,
      team: teams, teamId: tab === 'drivers' && Array.isArray(row.Constructors) && row.Constructors[0]
        ? typeof object(row.Constructors[0]).constructorId === 'string' ? object(row.Constructors[0]).constructorId as string : undefined : undefined,
      nationality: string(person.nationality), points: number(row.points), wins: row.wins === null ? null : number(row.wins) };
  });
  return { season, round: string(list.round), standings, races: [], ...freshness };
}

function readSaved(key: string, tab: F1ResourceTab, season: string): F1Resource | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!saved || !Number.isFinite(Date.parse(saved.fetchedAt)) || Date.parse(saved.fetchedAt) > Date.now()) return;
    return { data: parseF1Data(saved.payload, tab, season), fetchedAt: saved.fetchedAt, saved: true };
  } catch { return; }
}

export async function fetchF1Resource(season: string, tab: F1ResourceTab, refresh = false): Promise<F1Resource> {
  const key = `lifecalc.f1.v2.${season}.${tab}`;
  const saved = readSaved(key, tab, season);
  if (!refresh && saved && Date.now() - Date.parse(saved.fetchedAt) < TTL) return saved;
  const existing = pending.get(key);
  if (existing) return existing;
  const task = (async () => {
    try {
      const response = await fetch(`/api/f1/${season}/${tab}${refresh ? '?refresh=1' : ''}`, { signal: AbortSignal.timeout(25_000), cache: 'no-store' });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(typeof error?.error === 'string' ? error.error : 'F1 data is unavailable. Please retry.');
      }
      const payload: unknown = await response.json();
      const data = parseF1Data(payload, tab, season);
      const header = response.headers.get('X-F1-Fetched-At');
      const fetchedAt = header && Number.isFinite(Date.parse(header)) ? header : new Date().toISOString();
      try { localStorage.setItem(key, JSON.stringify({ payload, fetchedAt })); } catch { /* Data remains usable in this session. */ }
      return { data, fetchedAt, saved: false };
    } catch (error) {
      const message = error instanceof Error && error.name !== 'TimeoutError' ? error.message : 'The F1 request timed out. Please retry.';
      if (saved) return { ...saved, error: message };
      throw new Error(message);
    }
  })();
  pending.set(key, task);
  try { return await task; } finally { pending.delete(key); }
}
