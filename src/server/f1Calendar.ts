import { getChampionshipSnapshot, openF1, type ChampionshipSnapshot } from './f1Championship.ts';
import { formatRaceMilliseconds, parseRaceLaps, parseRaceTime } from '../utils/f1Result.ts';

type RaceDriver = { driverId: string; permanentNumber?: string; givenName: string; familyName: string };
type RaceWinner = { id?: string; name: string; team: string; source: string; laps?: number; time?: string };
type CalendarRace = { season?: string; round: string; date: string; time?: string;
  Sprint?: { date: string; time?: string };
  Circuit: { circuitId: string; circuitName: string; Location: { locality?: string; country?: string } };
  Results?: { position: string; positionText?: string; status?: string; Driver: RaceDriver; Constructor?: { name: string }; laps?: string; Time?: { millis?: string; time?: string } }[];
  SprintResults?: NonNullable<CalendarRace['Results']>;
  LifeCalcSession?: { start: string; end: string; cancelled: boolean };
  LifeCalcWinner?: RaceWinner; LifeCalcSprint?: { date: string; time?: string; winner: RaceWinner } };
type CalendarPayload = { MRData: { RaceTable: { season: string; Races: CalendarRace[] } }; LifeCalc?: { source: string; warning?: string } };
const raceStart = (race: CalendarRace) => Date.parse(`${race.date}T${race.time ?? '23:59:59Z'}`);
const normalizedPlace = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function mergeCalendarSessions(calendar: CalendarPayload, sessions: ChampionshipSnapshot['session'][]): void {
  if (!Array.isArray(sessions)) return;
  for (const race of calendar.MRData.RaceTable.Races) {
    const matches = sessions.filter(session => {
      const start = Date.parse(session.date_start), end = Date.parse(session.date_end);
      const place = normalizedPlace(session.circuit_short_name ?? '');
      return session.year === Number(calendar.MRData.RaceTable.season) && session.session_name === 'Race'
        && Number.isFinite(start) && Number.isFinite(end) && end > start && end - start <= 6 * 60 * 60_000
        && Math.abs(start - raceStart(race)) <= 6 * 60 * 60_000 && place.length > 2
        && [race.Circuit.circuitName, race.Circuit.Location.locality ?? '', race.Circuit.Location.country ?? ''].some(name => {
          const candidate = normalizedPlace(name);
          return candidate.length > 2 && (candidate.includes(place) || place.includes(candidate));
        });
    });
    if (matches.length === 1) race.LifeCalcSession = { start: matches[0].date_start, end: matches[0].date_end, cancelled: matches[0].is_cancelled === true };
  }
}

export function mergeCalendarWinners(calendar: CalendarPayload, results: CalendarPayload, kind: 'race' | 'sprint' = 'race'): CalendarPayload {
  if (results?.MRData?.RaceTable?.season !== calendar.MRData.RaceTable.season || !Array.isArray(results.MRData.RaceTable.Races)) throw new Error('Invalid race winner season.');
  for (const race of calendar.MRData.RaceTable.Races) {
    const schedule = kind === 'sprint' ? race.Sprint : race;
    if (!schedule || Date.parse(`${schedule.date}T${schedule.time ?? '23:59:59Z'}`) >= Date.now()) continue;
    const resultRace = results.MRData.RaceTable.Races.find(result => result.round === race.round && result.date === race.date
      && result.Circuit?.circuitId === race.Circuit.circuitId && (!result.season || result.season === calendar.MRData.RaceTable.season));
    const winners = resultRace?.[kind === 'sprint' ? 'SprintResults' : 'Results']?.filter(result => result.position === '1' && (!result.positionText || result.positionText === '1')
      && !/disqualif|excluded/i.test(result.status ?? ''));
    const winner = winners?.length === 1 ? winners[0] : undefined;
    if (!winner?.Driver?.driverId || !winner.Driver.givenName || !winner.Driver.familyName) continue;
    const outcome = { id: winner.Driver.driverId, name: `${winner.Driver.givenName} ${winner.Driver.familyName}`,
      team: winner.Constructor?.name ?? '', source: 'Jolpica', laps: parseRaceLaps(winner.laps),
      time: formatRaceMilliseconds(winner.Time?.millis) ?? parseRaceTime(winner.Time?.time) };
    if (kind === 'sprint') race.LifeCalcSprint = { ...schedule, winner: outcome };
    else race.LifeCalcWinner = outcome;
  }
  return calendar;
}

export function applyLatestCalendarWinner(calendar: CalendarPayload, snapshot: ChampionshipSnapshot, identities: RaceDriver[]): boolean {
  if (snapshot.session.year !== Number(calendar.MRData.RaceTable.season) || snapshot.session.is_cancelled
    || Date.parse(snapshot.session.date_end) >= Date.now()) return false;
  const place = normalizedPlace(snapshot.session.circuit_short_name);
  const sprint = snapshot.session.session_name === 'Sprint';
  if (!place) return false;
  const races = calendar.MRData.RaceTable.Races.filter(race => {
    const sprintSchedule = race.Sprint;
    const sessionStart = Date.parse(snapshot.session.date_start);
    const dateMatches = sprint ? sprintSchedule ? Math.abs(Date.parse(`${sprintSchedule.date}T${sprintSchedule.time ?? '12:00:00Z'}`) - sessionStart) <= 12 * 60 * 60_000
      : raceStart(race) > sessionStart && raceStart(race) - sessionStart <= 72 * 60 * 60_000
      : race.time ? Math.abs(raceStart(race) - sessionStart) <= 6 * 60 * 60 * 1000 : race.date === snapshot.session.date_start.slice(0, 10);
    const circuitMatches = [race.Circuit.circuitName, race.Circuit.Location.locality ?? '', race.Circuit.Location.country ?? ''].some(name => {
      const candidate = normalizedPlace(name);
      return candidate.length > 2 && (candidate.includes(place) || place.includes(candidate));
    });
    return dateMatches && circuitMatches;
  });
  const driver = snapshot.roster.find(row => row.driver_number === snapshot.winnerNumber);
  if (races.length !== 1 || !driver?.first_name || !driver.last_name || !driver.team_name) return false;
  const identity = identities.find(row => Number(row.permanentNumber) === snapshot.winnerNumber);
  const name = `${driver.first_name} ${driver.last_name}`;
  const previous = sprint ? races[0].LifeCalcSprint?.winner : races[0].LifeCalcWinner;
  // Preserve published timing only when it belongs to the same winning driver.
  const sameWinner = previous && (identity?.driverId ? previous.id === identity.driverId : normalizedPlace(previous.name) === normalizedPlace(name));
  const outcome = { id: identity?.driverId, name, team: driver.team_name, source: 'OpenF1',
    laps: parseRaceLaps(snapshot.winnerLaps) ?? (sameWinner ? previous.laps : undefined),
    time: formatRaceMilliseconds(typeof snapshot.winnerDuration === 'number' ? snapshot.winnerDuration * 1000 : undefined)
      ?? (sameWinner ? previous.time : undefined) };
  if (sprint) {
    const start = new Date(snapshot.session.date_start).toISOString();
    races[0].LifeCalcSprint = { date: start.slice(0, 10), time: start.slice(11), winner: outcome };
  } else races[0].LifeCalcWinner = outcome;
  return true;
}

async function calendarProvider(path: string): Promise<unknown> {
  const response = await fetch(`https://api.jolpi.ca/ergast/f1/${path}`, {
    headers: { 'User-Agent': 'LifeCalc/0.2.0', Accept: 'application/json' }, signal: AbortSignal.timeout(10_000), cache: 'no-store',
  });
  if (!response.ok) throw new Error('Race results are unavailable.');
  return response.json();
}

export async function addCalendarWinners(calendar: CalendarPayload, season: string, refresh: boolean): Promise<CalendarPayload> {
  const warnings: string[] = [];
  let latestApplied = false;
  const sessionSchedule = Number(season) === new Date().getUTCFullYear() && Number(season) >= 2023
    ? openF1<ChampionshipSnapshot['session'][]>(`sessions?year=${season}&session_name=Race`).catch(() => []) : Promise.resolve([]);
  // The current snapshot is shared with both standings requests, including manual refreshes.
  const latest = Number(season) === new Date().getUTCFullYear() && Number(season) >= 2023
    ? getChampionshipSnapshot(season, refresh).catch(() => undefined) : Promise.resolve(undefined);
  const latestRace = Number(season) === new Date().getUTCFullYear() && Number(season) >= 2023
    ? getChampionshipSnapshot(season, refresh, 'race').catch(() => undefined) : Promise.resolve(undefined);
  const raceResults = calendarProvider(`${season}/results/1/?limit=100`).then(data => ({ data: data as CalendarPayload }), () => ({ data: undefined }));
  const sprintResults = calendar.MRData.RaceTable.Races.some(race => race.Sprint && Date.parse(`${race.Sprint.date}T${race.Sprint.time ?? '23:59:59Z'}`) < Date.now())
    ? calendarProvider(`${season}/sprint/1/?limit=100`).then(data => ({ data: data as CalendarPayload }), () => ({ data: undefined })) : undefined;
  const driverIdentities = latest.then(async snapshot => {
    if (!snapshot) return [];
    try {
      const data = await calendarProvider(`${season}/drivers/?limit=100`) as { MRData: { DriverTable: { season: string; Drivers: RaceDriver[] } } };
      return data?.MRData?.DriverTable?.season === season && Array.isArray(data.MRData.DriverTable.Drivers) ? data.MRData.DriverTable.Drivers : [];
    } catch { return []; }
  });
  const publishedRace = await raceResults;
  try {
    if (!publishedRace.data) throw new Error('Race winners unavailable.');
    mergeCalendarWinners(calendar, publishedRace.data);
  } catch { warnings.push('Published race winners could not be loaded. Please refresh to retry.'); }
  if (sprintResults) {
    const publishedSprint = await sprintResults;
    try {
      if (!publishedSprint.data) throw new Error('Sprint winners unavailable.');
      mergeCalendarWinners(calendar, publishedSprint.data, 'sprint');
    } catch { warnings.push('Published sprint winners could not be loaded. Please refresh to retry.'); }
  }
  const snapshot = await latest;
  if (snapshot) {
    const identities = await driverIdentities;
    latestApplied = applyLatestCalendarWinner(calendar, snapshot, identities);
    const raceSnapshot = await latestRace;
    if (raceSnapshot && raceSnapshot.session.session_key !== snapshot.session.session_key) latestApplied = applyLatestCalendarWinner(calendar, raceSnapshot, identities) || latestApplied;
  }
  if (calendar.MRData.RaceTable.Races.some(race => race.Sprint && Date.parse(`${race.Sprint.date}T${race.Sprint.time ?? '23:59:59Z'}`) < Date.now() && !race.LifeCalcSprint)) warnings.push('Some completed sprint results are awaiting provider publication.');
  mergeCalendarSessions(calendar, await sessionSchedule);
  calendar.LifeCalc = { source: latestApplied ? 'OpenF1 + Jolpica' : 'Jolpica', warning: warnings.length ? warnings.join(' ') : undefined };
  return calendar;
}
