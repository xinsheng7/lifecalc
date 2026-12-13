import { LoadingLabel } from '../components/common/LoadingIndicator';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { F1Logo } from '@/src/components/f1/F1Logo';
import { F1Icon } from '@/src/components/f1/F1Icon';
import { F1TeamLink } from '@/src/components/f1/F1TeamLink';
import { F1DriverLink } from '@/src/components/f1/F1DriverLink';
import { F1Media } from '@/src/components/f1/F1Media';
import { F1TrackImage, F1TrackOutline } from '@/src/components/f1/F1TrackImage';
import { F1CountryFlag } from '@/src/components/f1/F1CountryFlag';
import { F1Countdown } from '@/src/components/f1/F1Countdown';
import { F1PitRefresh } from '@/src/components/f1/F1RacingMotion';
import { useF1DriversIntro, F1StandingPoints } from '@/src/components/f1/F1DriversIntro';
import '@/src/components/f1/racingMotion.css';
import { F1StandingsStatus } from '@/src/components/f1/F1StandingsStatus';
import { F1StickyPanel } from '@/src/components/f1/F1StickyPanel';
import { F1ChampionshipDashboard } from '@/src/components/f1/F1ChampionshipDashboard';
import { F1RaceResultsTable } from '@/src/components/f1/F1RaceResultsTable';
import type { F1Data, F1Race, F1Resource, F1ResourceTab, F1Tab, F1RaceWinner } from '@/src/types/f1';
import { handleTabListKeyDown } from '@/src/utils/accessibility';
import { fetchF1Resource } from '@/src/utils/f1Api';
import { f1TeamStyle } from '@/src/utils/f1TeamTheme';
import { isRaceInSession, raceStartTime, selectFeaturedRace } from '@/src/utils/f1RaceStatus';

const TABS: { id: F1Tab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' }, { id: 'drivers', label: 'Drivers' }, { id: 'teams', label: 'Teams' }, { id: 'calendar', label: 'Calendar' }, { id: 'result', label: 'Results' },
];
const RESOURCES: F1ResourceTab[] = ['drivers', 'teams', 'calendar'];
const CURRENT_YEAR = new Date().getFullYear();
const DATE_FORMAT = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
const TIME_FORMAT = new Intl.DateTimeFormat('en-MY', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' });
function raceDate(race: F1Race) { return new Date(`${race.date}T${race.time ?? '12:00:00Z'}`); }
function isUpcoming(race: F1Race, now: number) { return raceStartTime(race) > now; }
function shortDriverName(name: string) { return name === 'Andrea Kimi Antonelli' ? 'Kimi Antonelli' : name; }
function compactRaceName(name: string) { return name.replace(/Grand Prix/gi, 'GP'); }
function resultsLabel(data?: F1Data) {
  return data?.raceName ? `Includes ${data.raceName}${data.circuit ? ` · ${data.circuit}` : ''}${data.resultDate ? ` · ${DATE_FORMAT.format(new Date(data.resultDate))}` : ''}`
    : data?.round ? `Provider round ${data.round}` : 'Published championship standings';
}

function RaceOutcome({ winner, label = 'Winner', sprint = false }: { winner: F1RaceWinner; label?: string; sprint?: boolean }) {
  return <div className={`f1-race-result${sprint ? ' f1-race-result-sprint' : ''}${sprint && winner.team ? ' f1-team-themed' : ''}`} style={sprint && winner.team ? f1TeamStyle(winner.team) : undefined}><div className="f1-race-winner"><F1Media key={winner.id ?? winner.name} type="driver" id={winner.id} name={winner.name} /><div><span><F1Icon name="trophy" />{label}</span><strong><F1DriverLink id={winner.id} name={winner.name} /></strong>{winner.team ? <small className="f1-race-winner-team"><F1TeamLink name={winner.team} /></small> : null}</div></div><dl className="f1-race-result-stats" aria-label={`${label} race result`}><div><dt><F1Icon name="laps" />Laps</dt><dd>{winner.laps ?? 'Pending'}</dd></div><div><dt><F1Icon name="clock" />Time</dt><dd>{winner.time ?? 'Pending'}</dd></div></dl></div>;
}

type ResourceState = { resource?: F1Resource; loading: boolean; error?: string };
function DataSources({ expandable, children }: { expandable: boolean; children: ReactNode }) {
  return expandable ? <details className="f1-methodology"><summary>Data Sources &amp; Methodology</summary>{children}</details> : <>{children}</>;
}
function ChampionshipPoints({ points, wins }: { points: number; wins: number | null }) {
  return <div className="f1-summary-score">
    <strong>{points}<span> points</span></strong>
    {wins !== null ? <small>{wins} wins</small> : null}
  </div>;
}
function LeaderSecondaryStats({ gap, label, children }: { gap?: number; label: string; children: ReactNode }) {
  return <dl className="f1-summary-secondary">
    <div><dt>Gap to P2</dt><dd className="f1-summary-gap">{gap === undefined ? '—' : `+${Number(gap.toFixed(2))}`}</dd></div>
    <div><dt>{label}</dt><dd>{children}</dd></div>
  </dl>;
}
function SeasonContent({ season, activeTab, onSeasonChange, onRouteTabChange, introVisited }: { season: string; activeTab: F1Tab; onSeasonChange: (season: string) => void; onRouteTabChange: (tab: F1Tab) => void; introVisited: RefObject<boolean> }) {
  const standingsTable = useRef<HTMLTableSectionElement>(null);
  const [resources, setResources] = useState<Record<F1ResourceTab, ResourceState>>({
    drivers: { loading: true }, teams: { loading: true }, calendar: { loading: true },
  });
  useF1DriversIntro({ active: activeTab === 'drivers', standings: resources.drivers.resource?.data.standings, table: standingsTable, visitedRef: introVisited });
  const [reload, setReload] = useState({ count: 0, force: false });
  const [refreshRequest, setRefreshRequest] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [sprintVisibility, setSprintVisibility] = useState({ calendar: false, result: false });
  useEffect(() => {
    const update = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      setReload((previous) => ({ count: previous.count + 1, force: false }));
    };
    const timer = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('online', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); window.removeEventListener('online', update); };
  }, []);
  useEffect(() => {
    let active = true;
    for (const id of RESOURCES) {
      fetchF1Resource(season, id, reload.force).then((resource) => {
        if (active) setResources((previous) => ({ ...previous, [id]: { resource, loading: false, error: resource.error } }));
      }).catch((error: unknown) => {
        if (active) setResources((previous) => ({ ...previous, [id]: {
          resource: previous[id].resource, loading: false, error: error instanceof Error ? error.message : 'Unable to load F1 data.',
        } }));
      });
    }
    return () => { active = false; };
  }, [season, reload]);
  const refresh = () => {
    setRefreshRequest(previous => previous + 1);
    setResources((previous) => Object.fromEntries(RESOURCES.map(id => [id, { ...previous[id], loading: true, error: undefined }])) as Record<F1ResourceTab, ResourceState>);
    setReload((previous) => ({ count: previous.count + 1, force: true }));
  };
  const busy = RESOURCES.some(id => resources[id].loading);
  const selected = resources[activeTab === 'result' ? 'calendar' : activeTab === 'dashboard' ? 'drivers' : activeTab];
  const data = selected.resource?.data;
  const driver = resources.drivers.resource?.data.standings.find((row) => row.position === '1');
  const team = resources.teams.resource?.data.standings.find((row) => row.position === '1');
  const secondDriver = resources.drivers.resource?.data.standings.find((row) => row.position === '2');
  const secondTeam = resources.teams.resource?.data.standings.find((row) => row.position === '2');
  const teamDrivers = team ? resources.drivers.resource?.data.standings.filter(row => row.teamId ? row.teamId === team.id : row.team.toLowerCase() === team.name.toLowerCase()) ?? [] : [];
  const races = resources.calendar.resource?.data.races ?? [];
  const scheduledRaces = races.filter((race) => race.kind !== 'sprint' && !race.session?.cancelled).sort((a, b) => raceStartTime(a) - raceStartTime(b));
  const completedRacesCount = scheduledRaces.filter((race) => Boolean(race.winner)).length;
  const totalRacesCount = scheduledRaces.length;
  const sprintCount = scheduledRaces.filter((race) => Boolean(race.sprint || race.sprintSchedule)).length;
  const finalRace = scheduledRaces.at(-1);
  const featuredRace = selectFeaturedRace(races, now);
  const seasonComplete = !featuredRace && !resources.calendar.loading && totalRacesCount > 0;
  const liveRace = featuredRace && isRaceInSession(featuredRace, now, resources.calendar.resource, resources.calendar.error) ? featuredRace : undefined;
  const raceStarted = Boolean(featuredRace && !isUpcoming(featuredRace, now));
  const compactCalendar = activeTab === 'result';
  const isRaceView = activeTab === 'calendar' || compactCalendar;
  const sprintView = compactCalendar ? 'result' : 'calendar';
  const showSprints = sprintVisibility[sprintView];
  const leaderPoints = Math.max(0, ...(data?.standings.filter((row) => !/^(E|D|-)$/.test(row.position)).map((row) => row.points) ?? []));

  useEffect(() => {
    const calendar = resources.calendar.resource;
    const boundaries = [...(calendar?.data.races.flatMap(race => [raceStartTime(race), ...(race.session ? [Date.parse(race.session.end)] : [])]) ?? []),
      ...(calendar ? [Date.parse(calendar.fetchedAt) + 120_001] : [])].filter(time => time > now);
    if (!boundaries.length) return;
    const delay = Math.min(...boundaries) - now;
    if (delay > 2_147_483_647) return;
    const timer = window.setTimeout(() => setNow(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [resources.calendar.resource, now]);

  return <>
    <F1StickyPanel>{pinned => <>
    <PageHeader eyebrow="Formula 1" eyebrowIcon={pinned ? undefined : <F1Logo />} title={pinned ? <span className="f1-brand"><F1Logo />Formula 1</span> : 'Follow the championship.'} description="Driver points, team rankings, and the race calendar in one place." control={<div className="f1-header-controls"><div className="f1-refresh-control"><button type="button" className="f1-button f1-refresh" onClick={refresh} disabled={busy} aria-label="Refresh F1 data" aria-busy={busy} title="Refresh driver standings, teams and calendar"><F1Icon name="refresh" className={busy ? 'f1-spinning' : ''} /><span className="f1-refresh-label"><span aria-hidden={busy}>Refresh F1 data</span><span aria-hidden={!busy}>Refreshing…</span></span></button><F1PitRefresh busy={busy} requestId={refreshRequest} failed={RESOURCES.some(id => Boolean(resources[id].error))} /></div><label className="f1-season">Season<select aria-label="F1 season" value={season} onChange={(event) => onSeasonChange(event.target.value)}>{Array.from({ length: CURRENT_YEAR - 1949 }, (_, i) => String(CURRENT_YEAR - i)).map((year) => <option value={year} key={year}>{year}{Number(year) === CURRENT_YEAR ? ' · current' : ''}</option>)}</select></label></div>} />
    <div className="finance-tab-bar f1-tabs" role="tablist" aria-label="F1 views" onKeyDown={handleTabListKeyDown}>{TABS.map(({ id, label }) => <button key={id} id={`f1-tab-${id}`} type="button" role="tab" aria-controls={`f1-panel-${id}`} aria-selected={activeTab === id} tabIndex={activeTab === id ? 0 : -1} className={activeTab === id ? 'finance-tab-btn finance-tab-active' : 'finance-tab-btn'} onClick={() => onRouteTabChange(id)}><F1Icon name={id === 'dashboard' ? 'trophy' : id === 'drivers' ? 'driver' : id === 'teams' ? 'team' : id === 'result' ? 'table' : 'calendar'} />{label}</button>)}</div>
    </>}</F1StickyPanel>
    {!compactCalendar && activeTab !== 'dashboard' ? <div className="f1-summary f1-summary-refined">
      <div className="f1-team-themed" style={f1TeamStyle(driver?.team, driver?.teamId)}>
        <span className="f1-summary-label"><F1Icon name="trophy" />Driver championship leader</span>
        <div className="f1-summary-person">
          {driver ? <F1Media key={driver.id} type="driver" id={driver.id} name={driver.name} eager /> : null}
          <div className="f1-summary-driver-identity">
            <strong title={driver?.name}>{driver ? <F1DriverLink id={driver.id} name={driver.name}>{driver.name === 'Andrea Kimi Antonelli' ? 'Kimi Antonelli' : driver.name}</F1DriverLink> : (resources.drivers.loading ? <LoadingLabel>Loading…</LoadingLabel> : resources.drivers.error ? 'Unavailable' : 'No standings yet')}</strong>
            {driver?.team ? <F1TeamLink id={driver.teamId} name={driver.team} /> : null}
          </div>
        </div>
        {driver ? <ChampionshipPoints points={driver.points} wins={driver.wins} /> : <small>Published championship standings</small>}
        <F1StandingsStatus {...resources.drivers} races={races} label="Driver standings" />
        {driver ? <LeaderSecondaryStats gap={secondDriver ? driver.points - secondDriver.points : undefined} label="Team">{driver.team || '—'}</LeaderSecondaryStats> : null}
      </div>
      <div className="f1-team-themed" style={f1TeamStyle(team?.name, team?.id)}><span className="f1-summary-label"><F1Icon name="team" />Team championship leader</span><div className="f1-summary-person">{team ? <F1TeamLink id={team.id} name={team.name} /> : null}<strong>{team ? null : (resources.teams.loading ? <LoadingLabel>Loading…</LoadingLabel> : resources.teams.error ? 'Unavailable' : 'No standings yet')}</strong></div>{team ? <ChampionshipPoints points={team.points} wins={team.wins} /> : <small>Constructor rankings</small>}<F1StandingsStatus {...resources.teams} races={races} label="Team standings" />{team ? <LeaderSecondaryStats gap={secondTeam ? team.points - secondTeam.points : undefined} label="Driver lineup">{teamDrivers.length ? teamDrivers.map(row => row.familyName ?? row.name).join(' / ') : '—'}</LeaderSecondaryStats> : null}</div>
      <a href={`https://www.formula1.com/en/racing/${season}`} target="_blank" rel="noopener noreferrer" aria-label={seasonComplete ? `${season} F1 season complete — view official F1 race calendar (opens in a new tab)` : `${featuredRace?.name ?? 'Grand Prix'} — view official F1 race calendar (opens in a new tab)`} className={`f1-next-race${raceStarted ? ' f1-summary-live' : featuredRace ? ' f1-summary-upcoming' : seasonComplete ? ' f1-summary-complete' : ''}`}>
        {seasonComplete ? <>
          <span className="f1-summary-label"><F1Icon name="calendar" />Season calendar<span className="f1-race-link-icon" aria-hidden="true">↗</span></span>
          <div className="f1-summary-race-title f1-summary-complete-title">
            <span className="f1-summary-complete-emblem" aria-hidden="true"><F1Icon name="flag" /></span>
            <div className="f1-summary-complete-identity">
              <strong>Season complete</strong>
              <small>No upcoming races</small>
            </div>
          </div>
          <div className="f1-summary-race-details f1-summary-complete-details">
            <div className="f1-summary-complete-score">
              <strong>{completedRacesCount || totalRacesCount}<span> {(completedRacesCount || totalRacesCount) === 1 ? 'race' : 'races'}</span></strong>
              {sprintCount > 0 ? <small>{sprintCount} {sprintCount === 1 ? 'sprint' : 'sprints'}</small> : null}
            </div>
            {finalRace ? <F1TrackOutline key={finalRace.circuitId ?? finalRace.round} id={finalRace.circuitId} name={finalRace.circuit} /> : null}
          </div>
          <small className="f1-session-badge f1-complete-badge"><F1Icon name="check" />{finalRace ? `Concluded ${DATE_FORMAT.format(raceDate(finalRace))}` : `${season} schedule finished`}</small>
          <dl className="f1-summary-season-footer">
            <div><dt>Final round</dt><dd>{finalRace ? <span className="f1-summary-final-race"><F1CountryFlag key={finalRace.country} country={finalRace.country} /><span>{compactRaceName(finalRace.name)}</span></span> : `${totalRacesCount} rounds`}</dd></div>
            <div><dt>{finalRace?.winner ? 'Finale winner' : 'Race times'}</dt><dd>{finalRace?.winner ? shortDriverName(finalRace.winner.name) : 'MYT schedule'}</dd></div>
          </dl>
        </> : <>
          <span className="f1-summary-label"><F1Icon name="flag" />{raceStarted ? 'Grand Prix' : 'Next Grand Prix'}<span className="f1-race-link-icon" aria-hidden="true">↗</span></span>
          <div className="f1-summary-race-title">
            {featuredRace ? <F1CountryFlag key={featuredRace.country} country={featuredRace.country} /> : null}
            <strong>{featuredRace?.name ?? (resources.calendar.loading ? <LoadingLabel>Loading…</LoadingLabel> : races.length ? 'No upcoming races' : 'Calendar unavailable')}</strong>
          </div>
          <div className="f1-summary-race-details">
            <div className="f1-summary-race-meta">
              <small>{featuredRace ? DATE_FORMAT.format(raceDate(featuredRace)) : 'Race times in MYT'}</small>
              {featuredRace ? <small>{featuredRace.time ? `${TIME_FORMAT.format(raceDate(featuredRace))} MYT` : 'Time TBC'}{resources.calendar.resource?.saved || resources.calendar.error ? ' · Saved' : ''}</small> : null}
            </div>
            {featuredRace ? <F1TrackOutline key={featuredRace.circuitId} id={featuredRace.circuitId} name={featuredRace.circuit} /> : null}
          </div>
          {liveRace ? <small className="f1-live-badge f1-session-badge"><span aria-hidden="true" />Live · scheduled</small> : raceStarted ? <><small className="f1-session-badge f1-coming-badge"><span aria-hidden="true" />Started · result pending</small><small>Stays here until the race result is published.</small></> : featuredRace ? <><small className="f1-session-badge f1-coming-badge"><span aria-hidden="true" />Coming soon</small><F1Countdown key={featuredRace.round} race={featuredRace} onStartReached={setNow} /></> : null}
        </>}
      </a>
    </div> : null}
    <section className={`f1-card${activeTab === 'dashboard' ? ' f1-card-dashboard' : ''}`} id={`f1-panel-${activeTab}`} role="tabpanel" aria-labelledby={`f1-tab-${activeTab}`} tabIndex={0} aria-busy={selected.loading}>
      <div className="f1-card-heading">
        <div><h2><F1Icon name={activeTab === 'dashboard' ? 'trophy' : activeTab === 'drivers' ? 'driver' : activeTab === 'teams' ? 'team' : compactCalendar ? 'table' : 'calendar'} />{activeTab === 'dashboard' ? 'Championship dashboard' : activeTab === 'drivers' ? 'Driver standings' : activeTab === 'teams' ? 'Constructor standings' : compactCalendar ? 'Race results' : 'Race calendar'}</h2>{activeTab === 'dashboard' ? <div className="f1-dashboard-basis"><span className="f1-season-pill">{season} season</span><F1StandingsStatus {...resources.drivers} races={races} label="Championship standings" /></div> : activeTab === 'calendar' ? <div className="f1-calendar-subtitle"><span className="f1-calendar-pill">{season} season</span><span className="f1-calendar-pill">Malaysia time (MYT)</span>{totalRacesCount > 0 ? <span className="f1-calendar-pill">{totalRacesCount} {totalRacesCount === 1 ? 'round' : 'rounds'}</span> : null}</div> : <p>{season} season · {isRaceView ? 'Malaysia time (MYT)' : resultsLabel(data)}</p>}</div>
        {isRaceView ? <div className="f1-card-actions"> <button type="button" role="switch" aria-checked={showSprints} className="f1-button f1-sprint-toggle" onClick={() => setSprintVisibility(previous => ({ ...previous, [sprintView]: !previous[sprintView] }))}><span className="f1-switch-track" aria-hidden="true"><span /></span>Show sprints</button></div> : activeTab === 'dashboard' ? <div className="f1-status f1-status-inline" role="status" aria-live="polite"><F1Icon name="clock" /><span>{selected.loading ? <LoadingLabel>Fetching the latest published data…</LoadingLabel> : selected.error ? `${selected.error}${selected.resource ? ' Showing saved data below.' : ''}` : selected.resource ? `${selected.resource.saved ? 'Saved data' : `Checked ${data?.source ?? 'Jolpica'}`} · ${DATE_FORMAT.format(new Date(selected.resource.fetchedAt))}, ${TIME_FORMAT.format(new Date(selected.resource.fetchedAt))} MYT` : ''}</span></div> : null}
      </div>
      {activeTab !== 'dashboard' ? <div className="f1-status" role="status" aria-live="polite">
        <F1Icon name="clock" />{selected.loading ? <LoadingLabel>Fetching the latest published data…</LoadingLabel> : selected.error ? `${selected.error}${selected.resource ? ' Showing saved data below.' : ''}` : selected.resource ? `${selected.resource.saved ? 'Saved data' : `Checked ${data?.source ?? 'Jolpica'}`} · ${DATE_FORMAT.format(new Date(selected.resource.fetchedAt))}, ${TIME_FORMAT.format(new Date(selected.resource.fetchedAt))} MYT` : ''}
      </div> : null}
      {activeTab !== 'dashboard' && data?.warning ? <div className="f1-freshness-warning" role="status"><F1Icon name="warning" /><span>{data.warning} <a href={`https://www.formula1.com/en/results/${season}/${isRaceView ? 'races' : activeTab === 'teams' ? 'team' : 'drivers'}`} target="_blank" rel="noreferrer">{isRaceView ? 'Check official race results' : 'Check official standings'}</a>.</span></div> : null}
      {activeTab === 'dashboard' ? <F1ChampionshipDashboard standings={resources.drivers.resource} calendar={resources.calendar.resource} now={now} onRefresh={refresh} refreshing={busy} /> : data && !isRaceView && data.standings.length > 0 ? (
        <div className="f1-table-scroll scrollbar-subtle" role="region" aria-label={`${activeTab} championship table`} tabIndex={0}>
          <table className={`f1-table f1-table-${activeTab}`}><caption className="sr-only">{season} {activeTab} championship standings · {resultsLabel(data)}</caption>
            <thead><tr><th scope="col">Rank</th><th scope="col">{activeTab === 'drivers' ? 'Driver' : 'Team'}</th>{activeTab === 'drivers' ? <th scope="col">Team</th> : null}<th scope="col"><F1Icon name="points" />Points</th><th scope="col"><F1Icon name="trophy" />Wins</th><th scope="col">Gap to leader</th></tr></thead>
            <tbody ref={standingsTable}>{data.standings.map((row) => <tr key={row.id} className={`f1-team-themed${row.position === '1' ? ' f1-leader-row' : ''}`} style={f1TeamStyle(activeTab === 'drivers' ? row.team : row.name, activeTab === 'drivers' ? row.teamId : row.id)}>
              <td className="f1-rank">{row.position}</td><th scope="row"><div className="f1-identity">{activeTab === 'drivers' ? <F1Media type="driver" id={row.id} name={row.name} /> : null}<div>{activeTab === 'teams' ? <F1TeamLink id={row.id} name={row.name} subtitle={row.nationality} /> : <><F1DriverLink id={row.id} name={row.name} /><small className="f1-nationality">{row.nationality}</small></>}{activeTab === 'drivers' ? <small className="f1-driver-team">{row.team ? <F1TeamLink id={row.teamId} name={row.team} logo={false} /> : '—'}</small> : null}</div></div></th>{activeTab === 'drivers' ? <td><div className="f1-identity f1-identity-team">{row.team ? <F1TeamLink id={row.teamId} name={row.team} /> : '—'}</div></td> : null}
              <td className="f1-standing-points" data-label="Points"><F1StandingPoints points={row.points} scale={leaderPoints} animated={activeTab === 'drivers'} /></td>
              <td className="f1-standing-wins" data-label="GP wins" title={row.wins === null ? 'Wins are pending verification from the provider.' : undefined}>{row.wins ?? '—'}</td><td className="f1-standing-gap" data-label="Gap to leader">{row.position === '1' ? 'Leader' : /^(E|D|-)$/.test(row.position) ? '—' : `−${Number((leaderPoints - row.points).toFixed(2))}`}</td>
            </tr>)}</tbody>
          </table>
        </div>
      ) : data && isRaceView && data.races.length > 0 ? (
        compactCalendar ? <><F1RaceResultsTable season={season} races={data.races.flatMap(race => [
          ...(showSprints && race.sprint ? [{ ...race, kind: 'sprint' as const, name: `${race.name} · Sprint`, date: race.sprint.date, time: race.sprint.time, winner: race.sprint.winner }] : []),
          ...(race.winner || !isUpcoming(race, now) ? [race] : []),
        ])} />{data.races.some(race => isUpcoming(race, now) && !race.winner) ? <details className="f1-upcoming-compact"><summary><F1Icon name="calendar" />Upcoming races ({data.races.filter(race => isUpcoming(race, now) && !race.winner).length})</summary><ul>{data.races.filter(race => isUpcoming(race, now) && !race.winner).map(race => <li key={race.round}><div className="f1-results-identity"><F1CountryFlag country={race.country} /><strong>{race.name}</strong></div><span>{DATE_FORMAT.format(raceDate(race))} · {race.time ? `${TIME_FORMAT.format(raceDate(race))} MYT` : 'Time TBC'}</span></li>)}</ul></details> : null}</> : <div className="f1-calendar">{data.races.map((race) => { const live = isRaceInSession(race, now, resources.calendar.resource, resources.calendar.error); return <article key={race.round} style={race.winner?.team ? f1TeamStyle(race.winner.team) : undefined} className={['f1-race', race.winner ? 'f1-race-completed' : '', race.winner?.team ? 'f1-team-themed' : '', isUpcoming(race, now) && !race.winner ? 'f1-race-upcoming' : '', live || race.round === featuredRace?.round ? 'f1-race-next' : '', live ? 'f1-race-live' : ''].filter(Boolean).join(' ')}>
          <span className="f1-round" aria-label={`Round ${race.round}`}><span className="f1-round-label" aria-hidden="true">RD</span><span className="f1-round-num">{race.round.padStart(2, '0')}</span></span><div className="f1-race-content"><div className="f1-race-info">{!race.winner ? <F1TrackImage key={race.circuitId ?? race.circuit} id={race.circuitId} name={race.circuit} tooltipSide="right" /> : null}<div><div className="f1-race-title"><F1CountryFlag key={race.country} country={race.country} /><h3>{race.name}</h3></div><p className="f1-race-location">{race.circuit}, {race.country}</p></div></div>
          <div className="f1-race-time"><strong>{DATE_FORMAT.format(raceDate(race))}</strong><span>{race.time ? `${TIME_FORMAT.format(raceDate(race))} MYT` : 'Time TBC'}</span>{live ? <small className="f1-live-badge f1-session-badge" title="Within the OpenF1 scheduled race session. Track activity is not confirmed by a live timing feed."><span aria-hidden="true" />Live · scheduled</small> : !race.winner ? <small className={race.round === featuredRace?.round ? 'f1-session-badge f1-coming-badge' : isUpcoming(race, now) ? 'f1-race-status f1-race-status-upcoming' : 'f1-race-status f1-race-status-pending'}>{race.round === featuredRace?.round ? <><span aria-hidden="true" />{isUpcoming(race, now) ? 'Coming soon' : 'Result pending'}</> : isUpcoming(race, now) ? 'Upcoming' : 'Result pending'}</small> : null}</div>
          {showSprints && race.sprint ? <RaceOutcome sprint winner={race.sprint.winner} label={`Sprint winner (${DATE_FORMAT.format(new Date(`${race.sprint.date}T${race.sprint.time ?? '12:00:00Z'}`))})`} /> : null}
          {race.winner ? <RaceOutcome winner={race.winner} /> : !live && !isUpcoming(race, now) ? <small className="f1-race-result-pending">Awaiting published race result</small> : null}
        </div>{race.winner ? <div className="f1-race-track"><F1TrackImage key={race.circuitId ?? race.circuit} id={race.circuitId} name={race.circuit} /></div> : null}</article>; })}</div>
      ) : !selected.loading && !selected.error ? <div className="f1-empty"><strong>{isRaceView ? 'No races published for this season.' : 'No standings published for this season yet.'}</strong><p>Choose another season or refresh after the provider publishes an update.</p></div> : !selected.resource && selected.error ? <div className="f1-empty"><strong>F1 data could not be loaded.</strong><p>Use Refresh F1 data to retry when your connection or the provider recovers.</p></div> : null}
      <DataSources expandable={activeTab === 'dashboard'}>
      {activeTab === 'dashboard' ? <p className="f1-source">Full-points model for {season}: 25 per Grand Prix win, 8 per sprint win; no fastest-lap bonus (2025 onwards). Equal ceilings remain possible unless verified race wins eliminate them. Deeper race countback{Number(season) >= 2026 ? ' and qualifying countback' : ''} are not assumed. Cancellations, reduced points and penalties can change the picture. <a href="https://www.fia.com/regulation/category/110" target="_blank" rel="noreferrer">FIA season regulations</a>. Dates use Malaysia time.</p> : null}
      <p className="f1-source">Standings: <a href="https://openf1.org/docs/" target="_blank" rel="noreferrer">OpenF1</a> completed race and sprint data with <a href="https://github.com/jolpica/jolpica-f1/blob/main/docs/README.md" target="_blank" rel="noreferrer">Jolpica F1</a> identities and historical results. Checked every minute while visible; manual refresh bypasses the app caches. Photos and logos: <a href="https://www.formula1.com/en/drivers" target="_blank" rel="noreferrer">Formula 1</a>, latest available profiles. {activeTab === 'calendar' ? <>Circuit images: <a href="https://www.formula1.com/en/racing/2026" target="_blank" rel="noreferrer">Formula 1</a>, 2026 layouts where available. </> : null}Unverified win totals appear as —.</p>
      {isRaceView ? <p className="f1-source">Winners: published Grand Prix and sprint results from Jolpica, with the latest completed sessions checked against OpenF1. Sprint victories are listed separately from Grand Prix wins. A passed start time without a published result stays pending. Flags: <a href="https://flagpedia.net/download/api" target="_blank" rel="noreferrer">FlagCDN / Flagpedia</a>, showing the circuit’s host country.</p> : null}
      </DataSources>
    </section>
  </>;
}

export function F1Page({ routeTab = 'drivers', onRouteTabChange }: { routeTab?: F1Tab; onRouteTabChange: (tab: F1Tab) => void }) {
  const introVisited = useRef(false);
  const [season, setSeason] = useState(String(CURRENT_YEAR));
  const compactCalendar = routeTab === 'result';
  useEffect(() => { if (compactCalendar) window.scrollTo(0, 0); }, [compactCalendar]);
  return <div className={`f1-page${compactCalendar ? ' f1-page-table' : ''}`}>
    <SeasonContent key={season} season={season} activeTab={routeTab} onSeasonChange={setSeason} onRouteTabChange={onRouteTabChange} introVisited={introVisited} />
  </div>;
}
