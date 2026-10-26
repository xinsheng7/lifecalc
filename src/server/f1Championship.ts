type Session = { session_key: number; meeting_key: number; date_start: string; date_end: string; year: number; session_name?: string; is_cancelled?: boolean; circuit_short_name: string };
type ChampionshipDriver = { driver_number: number; points_start: number; points_current: number; position_current: number; session_key: number };
type ChampionshipTeam = { team_name: string; points_start: number; points_current: number; position_current: number; session_key: number };
type Driver = { driver_number: number; first_name: string; last_name: string; name_acronym: string; team_name: string; headshot_url?: string };
export interface ChampionshipSnapshot { session: Session; drivers: ChampionshipDriver[]; teams: ChampionshipTeam[]; roster: Driver[]; winnerNumber: number; raceName: string; winnerLaps?: number; winnerDuration?: number; previousRace?: ChampionshipSnapshot; results?: { driver_number: number; position: number; points?: number; dsq?: boolean; dns?: boolean; dnf?: boolean; number_of_laps?: number; duration?: number }[] }
const snapshots = new Map<string, { value: ChampionshipSnapshot; fetchedAt: number; expires: number }>();
const snapshotPending = new Map<string, Promise<ChampionshipSnapshot>>();
const requestPending = new Map<string, Promise<unknown>>();
let nextRequestAt = 0;

export async function openF1<T>(path: string): Promise<T> {
  const existing = requestPending.get(path);
  if (existing) return existing as Promise<T>;
  const task = requestOpenF1<T>(path);
  requestPending.set(path, task);
  try { return await task; } finally { requestPending.delete(path); }
}

async function requestOpenF1<T>(path: string): Promise<T> {
  // OpenF1 allows three requests per second. Reserve start times across all callers.
  const start = Math.max(Date.now(), nextRequestAt);
  nextRequestAt = start + 400;
  if (start > Date.now()) await new Promise((resolve) => setTimeout(resolve, start - Date.now()));
  const response = await fetch(`https://api.openf1.org/v1/${path}`, { signal: AbortSignal.timeout(10_000), cache: 'no-store' });
  if (!response.ok) throw new Error('Latest completed-race standings are unavailable.');
  return await response.json() as T;
}

export async function getChampionshipSnapshot(season: string, refresh: boolean, scope: 'latest' | 'race' = 'latest', since?: number): Promise<ChampionshipSnapshot> {
  const key = `${season}/${scope}`;
  const saved = snapshots.get(key);
  if (!refresh && saved && saved.expires > Date.now()) return saved.value;
  // A forced refresh may reuse a dependency already verified during this same refresh.
  if (refresh && saved && since !== undefined && saved.fetchedAt >= since) return saved.value;
  const existing = snapshotPending.get(key);
  if (existing) return existing;
  const startedAt = Date.now();
  const task = (async () => {
    const sessions = await openF1<Session[]>(`sessions?year=${season}&${scope === 'race' ? 'session_name=Race' : 'session_type=Race'}`);
    if (!Array.isArray(sessions)) throw new Error('Invalid F1 session response.');
    const session = sessions.filter((row) => row.year === Number(season) && !row.is_cancelled && Date.parse(row.date_end) < Date.now()
      && (!row.session_name || row.session_name === 'Race' || (scope === 'latest' && row.session_name === 'Sprint')))
      .sort((a, b) => Date.parse(b.date_end) - Date.parse(a.date_end))[0];
    if (!session || !Number.isSafeInteger(session.session_key)) throw new Error('No completed race standings yet.');
    const query = `session_key=${session.session_key}`;
    const [drivers, teams, roster, results, meetings] = await Promise.all([
      openF1<ChampionshipDriver[]>(`championship_drivers?${query}`), openF1<ChampionshipTeam[]>(`championship_teams?${query}`),
      openF1<Driver[]>(`drivers?${query}`), openF1<NonNullable<ChampionshipSnapshot['results']>>(`session_result?${query}`),
      openF1<{ meeting_name: string }[]>(`meetings?meeting_key=${session.meeting_key}`),
    ]);
    const valid = (rows: (ChampionshipDriver | ChampionshipTeam)[]) => Array.isArray(rows) && rows.length > 0
      && rows.every((row) => row.session_key === session.session_key && Number.isFinite(row.points_current) && row.points_current >= 0
        && Number.isFinite(row.points_start) && Number.isSafeInteger(row.position_current) && row.position_current > 0)
      && new Set(rows.map((row) => row.position_current)).size === rows.length;
    const winner = Array.isArray(results) ? results.find((row) => row.position === 1 && !row.dsq) : undefined;
    if (!valid(drivers) || !valid(teams) || !Array.isArray(roster) || !winner || !meetings?.[0]?.meeting_name) throw new Error('The latest race results are not complete yet.');
    const previousRace = session.session_name === 'Sprint' ? await getChampionshipSnapshot(season, refresh, 'race', startedAt).catch(() => undefined) : undefined;
    const value = { session, drivers, teams, roster, winnerNumber: winner.driver_number, raceName: meetings[0].meeting_name,
      winnerLaps: winner.number_of_laps, winnerDuration: winner.duration, results, previousRace };
    if (snapshots.size >= 6) snapshots.delete(snapshots.keys().next().value!);
    snapshots.set(key, { value, fetchedAt: Date.now(), expires: Date.now() + 60_000 });
    return value;
  })();
  snapshotPending.set(key, task);
  try { return await task; } finally { snapshotPending.delete(key); }
}

type BaseDriver = { Driver: { permanentNumber?: string; code?: string }; Constructors: { constructorId: string; name: string }[]; points: string; wins: string | null; position: string; positionText: string };
type BaseTeam = { Constructor: { constructorId: string; name: string }; points: string; wins: string | null; position: string; positionText: string };
export function teamKey(name: string): string {
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return ({ redbull: 'redbullracing', rbf1team: 'racingbulls', rb: 'racingbulls', alpinef1team: 'alpine', haas: 'haasf1team', cadillacf1team: 'cadillac' } as Record<string, string>)[key] ?? key;
}

export function applyChampionshipSnapshot(payload: { MRData: { StandingsTable: { StandingsLists: { DriverStandings?: BaseDriver[]; ConstructorStandings?: BaseTeam[] }[] } } },
  resource: 'drivers' | 'teams', snapshot: ChampionshipSnapshot): unknown {
  const list = payload.MRData.StandingsTable.StandingsLists[0];
  if (!list) throw new Error('Missing driver and team identities.');
  const sprint = snapshot.session.session_name === 'Sprint';
  // Reconcile a lagging archive through the last Grand Prix before applying sprint points.
  // This preserves verified GP wins without treating a sprint victory as another GP win.
  const baselinePoints = resource === 'drivers' ? list.DriverStandings : list.ConstructorStandings;
  const previousPoints = resource === 'drivers' ? snapshot.previousRace?.drivers : snapshot.previousRace?.teams;
  if (sprint && snapshot.previousRace && baselinePoints?.length && previousPoints?.length
    && baselinePoints.reduce((sum, row) => sum + Number(row.points), 0) < previousPoints.reduce((sum, row) => sum + row.points_current, 0)) {
    applyChampionshipSnapshot(payload, resource, snapshot.previousRace);
  }
  const winnerTeam = snapshot.roster.find((driver) => driver.driver_number === snapshot.winnerNumber)?.team_name;
  if (!winnerTeam) throw new Error('The winning team is unavailable.');
  if (resource === 'drivers') {
    const baseline = list.DriverStandings;
    if (!baseline || baseline.length !== snapshot.drivers.length) throw new Error('Driver standings are incomplete.');
    const rows = snapshot.drivers.map((row) => {
      const base = baseline.find((candidate) => Number(candidate.Driver.permanentNumber) === row.driver_number);
      if (!base) throw new Error('Unable to match a championship driver.');
      return { row, base, driver: snapshot.roster.find((driver) => driver.driver_number === row.driver_number) };
    });
    const atStart = rows.every(({ row, base }) => Number(base.points) === row.points_start);
    const atFinish = rows.every(({ row, base }) => Number(base.points) === row.points_current);
    if (!atFinish && rows.reduce((sum, { base }) => sum + Number(base.points), 0) > rows.reduce((sum, { row }) => sum + row.points_current, 0)) throw new Error('Championship sources conflict.');
    list.DriverStandings = rows.sort((a, b) => a.row.position_current - b.row.position_current).map(({ row, base, driver }) => ({
      ...base, position: String(row.position_current), positionText: String(row.position_current), points: String(row.points_current),
      wins: atFinish ? base.wins : atStart && base.wins !== null ? String(Number(base.wins) + (!sprint && row.driver_number === snapshot.winnerNumber ? 1 : 0)) : null,
      // Keep the current race's team rather than every team driven for this season.
      Constructors: driver ? [{ ...base.Constructors.find((team) => teamKey(team.name) === teamKey(driver.team_name)) ?? base.Constructors[0], name: driver.team_name }] : base.Constructors,
    }));
  } else {
    const baseline = list.ConstructorStandings;
    if (!baseline || baseline.length !== snapshot.teams.length) throw new Error('Team standings are incomplete.');
    const rows = snapshot.teams.map((row) => {
      const base = baseline.find((candidate) => teamKey(candidate.Constructor.name) === teamKey(row.team_name));
      if (!base) throw new Error('Unable to match a championship team.');
      return { row, base };
    });
    const atStart = rows.every(({ row, base }) => Number(base.points) === row.points_start);
    const atFinish = rows.every(({ row, base }) => Number(base.points) === row.points_current);
    if (!atFinish && rows.reduce((sum, { base }) => sum + Number(base.points), 0) > rows.reduce((sum, { row }) => sum + row.points_current, 0)) throw new Error('Championship sources conflict.');
    list.ConstructorStandings = rows.sort((a, b) => a.row.position_current - b.row.position_current).map(({ row, base }) => ({
      ...base, Constructor: { ...base.Constructor, name: row.team_name }, position: String(row.position_current), positionText: String(row.position_current),
      points: String(row.points_current), wins: atFinish ? base.wins : atStart && base.wins !== null ? String(Number(base.wins) + (!sprint && teamKey(row.team_name) === teamKey(winnerTeam) ? 1 : 0)) : null,
    }));
  }
  return { ...payload, LifeCalc: { source: 'OpenF1 + Jolpica', raceName: `${snapshot.raceName}${sprint ? ' · Sprint' : ''}`, circuit: snapshot.session.circuit_short_name,
    resultDate: snapshot.session.date_start, sessionKey: snapshot.session.session_key } };
}
