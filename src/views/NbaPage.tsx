import { useNbaTeams } from '../hooks/useNbaTeams';
import { NbaTeamEditor } from '../components/nba/NbaTeamEditor';
import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '../components/common/PageHeader';
import { LoadingLabel } from '../components/common/LoadingIndicator';
import { InfoTooltip } from '../components/common/InfoTooltip';
import { FootballLogo } from '../components/football/FootballCommon';
import { ScrollRegion } from '../components/common/ScrollRegion';
import { NbaGameCard } from '../components/nba/NbaGameCard';
import { NbaGameOverview } from '../components/nba/NbaGameOverview';
import { NbaScheduleTable } from '../components/nba/NbaScheduleTable';
import { NbaResultsList } from '../components/nba/NbaResultsList';
import { NbaStandings } from '../components/nba/NbaStandings';
import { NbaMatchupSearch } from '../components/nba/NbaMatchupSearch';
import { NbaPlayers } from '../components/nba/NbaPlayers';
import { NBA_FAVORITE_TEAM_ID } from '../data/nbaTeams';
import { useNbaScores } from '../hooks/useNbaScores';
import { nbaDate, nbaIsStale, nbaMytDay, nbaSeasonLabel, nbaTime, nbaWindow } from '../utils/nba';
import { handleTabListKeyDown } from '../utils/accessibility';
import type { NbaSeasonType } from '../types/nba';
import '../components/football/football.css';
import '../components/nba/nba.css';

export function NbaPage() {
  const {ids:followedIds,teams:followedTeams,save:saveTeams,ready:teamsReady}=useNbaTeams();
  const [editingTeams,setEditingTeams]=useState(false);
  const [teamSync,setTeamSync]=useState<{step:number;message:string;busy:boolean}>();
  const [range, setRange] = useState<'7' | '30' | 'season'>('7');
  const [phaseFilter, setPhaseFilter] = useState<Exclude<NbaSeasonType, 'unknown'> | 'all' | 'current'>('current');
  const { snapshot, loading, error, now, refresh, retryAt } = useNbaScores(range === 'season');
  const syncTeams=async(ids:string[])=>{
    setEditingTeams(false);setTeamSync({step:1,message:'Saving team selection…',busy:true});
    try{
      const saved=await saveTeams(ids);setTeamId(undefined);setShowAll(false);
      setTeamSync({step:2,message:'Updating team schedules and filters…',busy:true});
      const refreshed=await refresh(true);
      setTeamSync({step:saved&&refreshed?3:2,message:!saved?'Teams updated on this device. Database sync is pending.':!refreshed?'Teams saved. Schedule refresh could not finish; saved schedules remain available.':'Teams and schedules updated.',busy:false});
    }catch{setTeamSync({step:1,message:'Team update could not finish. Your selection is retained for retry.',busy:false});}
  };
  const currentPhase = snapshot?.currentPhase;
  const phase = phaseFilter === 'current' ? currentPhase && currentPhase !== 'unknown' ? currentPhase : 'all' : phaseFilter;
  const [requestedTeamId, setTeamId] = useState<string>();
  const teamId=followedIds.includes(requestedTeamId??'')?requestedTeamId:undefined;
  const [view, setView] = useState<'upcoming' | 'results'>('upcoming');
  const [mainView, setMainView] = useState<'schedule' | 'standings' | 'players'>('schedule');
  const [standingsVisited, setStandingsVisited] = useState(false);
  const [playerRevision, setPlayerRevision] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const scheduleContent = useRef<HTMLDivElement>(null);
  const selectTeam = (id: string) => {
    setTeamId(current => current === id ? undefined : id);
    setShowAll(false);
    setMainView('schedule');
  };
  const hasSnapshot = !!snapshot;
  useEffect(() => {
    const element = scheduleContent.current;
    const preference = globalThis.matchMedia('(prefers-reduced-motion: reduce)');
    if (!element || !hasSnapshot || preference.matches) return;
    // Keep the same DOM and focus. Routine score refreshes do not replay this transition.
    const animation = element.animate([
      { opacity: .65, transform: 'translateY(4px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ], { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    const stop = () => { if (preference.matches) animation.cancel(); };
    preference.addEventListener('change', stop);
    return () => { animation.cancel(); preference.removeEventListener('change', stop); };
  }, [hasSnapshot, view, teamId, range, phase]);
  const today = nbaMytDay(now), stale = snapshot ? nbaIsStale(snapshot, now) : false;
  const window = nbaWindow(now, range === '7' ? 7 : 30, range === '7' ? 7 : 30);
  const games = (snapshot?.games ?? []).filter(game=>followedIds.includes(game.home.id)||followedIds.includes(game.away.id)).filter(game => !teamId || game.home.id === teamId || game.away.id === teamId).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const todayGames = games.filter(game => nbaMytDay(game.date) === today || game.state === 'in').sort((a, b) => Number(b.state === 'in') - Number(a.state === 'in') || a.date.localeCompare(b.date));
  const nextGame = games.find(game => game.state === 'pre' && Date.parse(game.date) > now);
  const scoped = games.filter(game => (range === 'season' || Date.parse(game.date) >= window.start && Date.parse(game.date) < window.end) && (phase === 'all' || game.seasonType === phase));
  const upcoming = scoped.filter(game => game.state === 'pre' && (!game.timeConfirmed || Date.parse(game.date) > now) || game.state === 'off' && nbaMytDay(game.date) >= today);
  const pending = scoped.filter(game => game.state === 'pre' && game.timeConfirmed && Date.parse(game.date) <= now && nbaMytDay(game.date) !== today);
  const results = scoped.filter(game => game.state === 'post').sort((a, b) => b.date.localeCompare(a.date));
  const list = view === 'upcoming' ? upcoming : results;
  const visible = showAll ? list : list.slice(0, 12);
  const liveCount = todayGames.filter(game => game.state === 'in').length;
  const selected = snapshot?.games.find(game => game.id === selectedId);
  const filterName = followedTeams.find(team => team.id === teamId)?.shortName;
  const scheduleTeam = followedTeams.find(team => team.id === teamId);
  const season = snapshot?.seasonInfo?.name ?? games.find(game => game.season)?.season;
  const age = snapshot ? Math.max(0, Math.floor((now - Date.parse(snapshot.fetchedAt)) / 60_000)) : 0;
  const recency = age < 1 ? 'Updated just now' : `Updated ${age} min ago`;
  const freshness = error || snapshot?.warning ? 'Refresh failed · saved snapshot' : stale ? 'Refresh due' : `${recency}${snapshot?.cached ? ' · cached report' : ''}`;

  return <div className="page-shell nba-page">
    <PageHeader eyebrow="NBA · My teams" eyebrowIcon={<img className="sport-header-logo sport-header-logo-nba" src="/nba/nba-logo.png" alt="" width={210} height={477} />} title="NBA now" description="Scores and tip-offs for your teams, on Malaysia time." control={<button className="football-button" type="button" aria-label={loading ? 'Refreshing NBA data' : 'Refresh NBA data'} aria-busy={loading} disabled={loading || retryAt > now} onClick={() => { void refresh(true); setPlayerRevision(value => value + 1); }}>{loading ? <LoadingLabel>Refreshing…</LoadingLabel> : '↻ Refresh'}</button>} />
    <div className="nba-freshness" aria-live="polite">
      <span className="nba-timezone">MYT · UTC+8</span>
      <span>{loading ? 'Updating… ' : ''}{snapshot ? `${freshness} · ${nbaDate(snapshot.fetchedAt)}, ${nbaTime(snapshot.fetchedAt)} MYT` : loading ? 'Loading ESPN scores & schedules…' : 'Scores & schedule unavailable'}</span>
    </div>
    {error || snapshot?.warning ? <p className="football-notice" role="status">{error ?? snapshot?.warning} {snapshot ? 'Showing the last validated scores and schedule with their original retrieval time.' : 'No scores or fixtures are shown until ESPN data is available.'}</p> : null}

    <section className="nba-section nba-today" aria-labelledby="nba-today-title">
      <div className="football-section-heading"><h2 id="nba-today-title">Today in Malaysia{filterName ? ` · ${filterName}` : ''}</h2><span>{nbaDate(now)}</span></div>
      <p className="nba-context">{todayGames.length ? liveCount ? `${liveCount} ${liveCount === 1 ? 'game' : 'games'} ${stale ? 'previously reported live' : 'reported live'} · MYT` : 'Tip-off times in MYT.' : nextGame ? 'No games today · Next game below.' : snapshot ? 'No games today. No next game was returned in this coverage window.' : 'Your teams’ games will appear here when the feed is available.'}</p>
      {snapshot && todayGames.length ? <div className="nba-game-grid">{todayGames.map(game => <NbaGameCard key={game.id} game={game} snapshot={snapshot} now={now} onOpen={setSelectedId} teamId={teamId} />)}</div> : null}
      {snapshot && !todayGames.length && nextGame ? <div className="nba-next-preview"><div className="nba-game-grid"><NbaGameCard game={nextGame} snapshot={snapshot} now={now} onOpen={setSelectedId} teamId={teamId} /></div></div> : null}
    </section>

    <section className="nba-section" aria-labelledby="nba-teams-title">
      <div className="football-section-heading"><span className="nba-teams-heading"><h2 id="nba-teams-title">My teams <span className="nba-followed-count">{followedTeams.length} followed</span></h2><InfoTooltip label="About team filters" explanation="★ marks your favorite team. An orange outline shows the active team filter. Selecting a team filters today's games and its schedule. Select that team again, or choose All teams, to clear the filter." className="nba-team-help" /></span><div className="nba-teams-actions" role="group" aria-label="Team actions"><button className="football-button" type="button" aria-pressed={!teamId} onClick={() => { setTeamId(undefined); setShowAll(false); }}>All teams</button><button type="button" className="football-button" disabled={!teamsReady||loading||!!teamSync?.busy} onClick={()=>setEditingTeams(true)}>Edit my teams</button></div></div>
      {teamSync&&<div className="nba-team-sync" role="status" aria-live="polite"><span>{teamSync.message}</span><progress max={3} value={teamSync.step} aria-label="Team update progress"/>{!teamSync.busy&&teamSync.step<3&&<button type="button" className="football-button" disabled={loading} onClick={()=>void syncTeams(followedIds)}>Retry team sync</button>}</div>}
      {!followedTeams.length&&<p className="nba-empty">No teams followed. Use Edit my teams to choose your teams.</p>}
      <ScrollRegion label="Followed teams" className="nba-team-scroll" shellClassName="nba-team-scroll-shell" scrollbar="hidden" cueLabels={{ back: 'Previous teams', forward: 'More teams' }}><div className="nba-team-grid">{followedTeams.map(team => {
        const favorite = team.id === NBA_FAVORITE_TEAM_ID;
        const next = snapshot?.games.filter(game => game.state === 'pre' && Date.parse(game.date) > now && (game.home.id === team.id || game.away.id === team.id)).sort((a, b) => a.date.localeCompare(b.date))[0];
        const opponent = next ? next.home.id === team.id ? next.away : next.home : undefined;
        return <button className="nba-team-filter" type="button" key={team.id} aria-pressed={teamId === team.id} aria-label={`Filter ${team.name}`} aria-description={`${favorite ? 'Top favorite. ' : ''}Filters today's games and the team schedule.`} onClick={() => selectTeam(team.id)}>
          <FootballLogo src={`https://a.espncdn.com/i/teamlogos/nba/500/${team.abbreviation.toLowerCase()}.png`} name={team.abbreviation} />
          <span className="nba-team-copy"><span className="nba-team-title"><strong>{team.shortName}</strong>{favorite ? <span className="nba-favorite-label" role="img" aria-label="Top favorite" title="Top favorite">★</span> : null}</span><span className="nba-team-next" title={next ? `${nbaDate(next.date)} · ${next.timeConfirmed ? `${nbaTime(next.date)} MYT` : 'Time TBC'}` : undefined}>{next && opponent ? <>Next: {opponent.abbreviation} · {new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', weekday: 'short' }).format(new Date(next.date))}, <span className="nba-team-tipoff">{next.timeConfirmed ? nbaTime(next.date) : 'TBC'}</span></> : snapshot ? 'No upcoming game returned' : loading ? 'Loading schedule…' : 'Schedule unavailable'}</span></span>
        </button>;
      })}</div></ScrollRegion>
    </section>

    <div className="nba-main-switch" role="tablist" aria-label="NBA views" onKeyDown={handleTabListKeyDown}>
      {([['schedule', 'Team schedules'], ['standings', 'NBA standings'], ['players', 'My Players']] as const).map(([id, label]) => <button key={id} id={`nba-main-tab-${id}`} className="football-button" type="button" role="tab" aria-selected={mainView === id} aria-controls={`nba-main-panel-${id}`} tabIndex={mainView === id ? 0 : -1} onClick={() => { setMainView(id); if (id === 'standings') setStandingsVisited(true); }}>{label}</button>)}
    </div>
    <div id="nba-main-panel-schedule" className="nba-main-panel" role="tabpanel" aria-labelledby="nba-main-tab-schedule" hidden={mainView !== 'schedule'}>
    <section className="nba-section" aria-labelledby="nba-schedule-title">
      <div className="football-section-heading"><h2 id="nba-schedule-title">{scheduleTeam ? `${scheduleTeam.name} schedule` : 'Team schedules'}{season ? <span className="nba-schedule-season">{season}</span> : null}</h2><div className="nba-view-switch" role="group" aria-label="Game view">{(['upcoming', 'results'] as const).map(mode => <button type="button" className="football-button" aria-pressed={view === mode} key={mode} onClick={() => { setView(mode); setShowAll(false); }}>{mode === 'upcoming' ? 'Upcoming' : 'Results'}{snapshot ? ` (${mode === 'upcoming' ? upcoming.length : results.length})` : ''}</button>)}</div></div>
      <NbaMatchupSearch teamId={teamId} />
      <div className="nba-schedule-toolbar" role="group" aria-label="Schedule filters"><div className="nba-schedule-filters"><select aria-label="Time range" value={range} onChange={event => { setRange(event.target.value as typeof range); setShowAll(false); }}><option value="7">{view === 'upcoming' ? 'Next 7 days' : 'Last 7 days'}</option><option value="30">{view === 'upcoming' ? 'Next 30 days' : 'Last 30 days'}</option><option value="season">All season</option></select><select aria-label="Competition" value={phaseFilter} onChange={event => { setPhaseFilter(event.target.value as typeof phaseFilter); setShowAll(false); }}><optgroup label="Follow current phase"><option value="current">{currentPhase && currentPhase !== 'unknown' ? nbaSeasonLabel(currentPhase) : snapshot ? 'Phase unknown' : 'Current competition'}</option></optgroup><optgroup label="Choose competition"><option value="all">All competitions</option>{(['regular', 'preseason', 'playoffs'] as const).map(type => <option key={type} value={type}>{nbaSeasonLabel(type)}</option>)}</optgroup></select></div><span className="nba-schedule-count" aria-live="polite">{snapshot ? `${list.length} ${list.length === 1 ? 'game' : 'games'} · MYT` : loading ? 'Loading…' : 'MYT · UTC+8'}</span></div>
      <div className="nba-schedule-content" ref={scheduleContent}>{snapshot ? <>{view === 'results' ? <NbaResultsList games={visible} teamId={teamId} onOpen={setSelectedId} /> : <NbaScheduleTable games={visible} snapshot={snapshot} now={now} teamId={teamId} onOpen={setSelectedId} />}{!list.length ? <p className="nba-empty">{view === 'upcoming' ? 'No upcoming games in these filters. Try a longer range or another competition.' : 'No completed games in these filters. Try a longer range or another competition.'}</p> : null}{list.length > 12 ? <button type="button" className="football-button nba-show-more" onClick={() => setShowAll(value => !value)}>{showAll ? 'Show fewer games' : `Show all ${list.length} games`}</button> : null}</> : <p className="nba-empty">{loading ? <LoadingLabel>Loading games</LoadingLabel> : 'Schedule unavailable. Use Refresh NBA data to try again.'}</p>}</div>
      {view === 'upcoming' && snapshot && pending.length ? <details className="nba-pending"><summary>Status to confirm ({pending.length})</summary><p className="nba-context">These scheduled tip-off times have passed. A result or live status has not been reported.</p><NbaScheduleTable games={pending} snapshot={snapshot} now={now} teamId={teamId} showEmptyDays={false} onOpen={setSelectedId} /></details> : null}
      <nav className="nba-espn-schedules" aria-label="ESPN team schedules">
        <span>Full schedule on ESPN</span>
        <div>{scheduleTeam ? <a href={`https://www.espn.com/nba/team/schedule/_/name/${scheduleTeam.abbreviation.toLowerCase()}`} target="_blank" rel="noopener noreferrer" aria-label={`${scheduleTeam.name} schedule on ESPN (opens in a new tab)`}>{scheduleTeam.shortName} <span aria-hidden="true">↗</span></a> : <a href="https://www.espn.com/nba/schedule" target="_blank" rel="noopener noreferrer" aria-label="NBA schedule on ESPN (opens in a new tab)">NBA schedule <span aria-hidden="true">↗</span></a>}</div>
      </nav>
    </section>
    </div>
    <div id="nba-main-panel-standings" className="nba-main-panel" role="tabpanel" aria-labelledby="nba-main-tab-standings" hidden={mainView !== 'standings'}>
      {standingsVisited ? <NbaStandings season={season} /> : null}
    </div>
    <div id="nba-main-panel-players" className="nba-main-panel" role="tabpanel" aria-labelledby="nba-main-tab-players" hidden={mainView !== 'players'}>
      <NbaPlayers revision={playerRevision} />
    </div>

    <details className="nba-data-details"><summary>Data source & coverage</summary><p>Scores and schedules come from <a href="https://www.espn.com/nba/scoreboard" target="_blank" rel="noreferrer">ESPN</a>. Live labels reflect the provider’s report. Missing statistics are shown as — or Not reported.</p><p>The 7- and 30-day filters use a rolling 30-day history and future feed. All season loads the provider’s published season, including preseason and playoffs when available. Future fixtures may not be published yet. Games between two followed teams appear once. All dates and times use Asia/Kuala_Lumpur (MYT, UTC+8).</p><p>The default competition follows ESPN’s current NBA season phase as data refreshes. Choose another competition to override it, or Follow current phase in the menu to follow it again. When the current phase is unavailable, all competitions remain visible. Each game keeps its reported season type. W–L applies to that competition at game time. Preseason records are separate from regular-season records. Leaders are matched by game-time team ID. Opening a game checks its box score when available.</p><p>While visible, live and near-tip-off data is checked about once a minute; other schedules about every five minutes. Provider limits can delay retries. Saved data retains its original timestamp.</p>{snapshot ? <p>Returned window: {nbaDate(snapshot.windowStart)} – {nbaDate(Date.parse(snapshot.windowEnd) - 1)}.</p> : null}</details>

    {editingTeams?<NbaTeamEditor ids={followedIds} onClose={()=>setEditingTeams(false)} onSave={ids=>void syncTeams(ids)}/>:null}
    {selected && snapshot ? <NbaGameOverview key={selected.id} game={selected} snapshot={snapshot} now={now} onClose={() => setSelectedId(undefined)} /> : null}
  </div>;
}
