import { handleTabListKeyDown } from '../utils/accessibility';
import type { CSSProperties } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FootballDialog, FootballLogo, MatchGroup } from '../components/football/FootballCommon';
import { FootballLeagueCard } from '../components/football/FootballLeagueCard';
import { FootballStar, FootballTeamManager, MyFootballTeams } from '../components/football/FootballFavorites';
import { FootballMatchOverview } from '../components/football/FootballMatchOverview';
import { FootballTodayOverview } from '../components/football/FootballTodayOverview';
import { FootballLeagueTables } from '../components/football/FootballLeagueTables';
import { FootballPlayers } from '../components/football/FootballPlayers';
import type { FootballTablesHandle } from '../components/football/FootballLeagueTables';
import { footballDashboard } from '../state/footballDashboard';
import { cachedFootballSnapshot, readFootballCache, refreshFootballSnapshot } from '../state/footballCache';
import { useFootballFavorites } from '../hooks/useFootballFavorites';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { LoadingLabel } from '../components/common/LoadingIndicator';
import { favoriteFootballGroups, footballClubsFromMatches, uniqueFootballMatches } from '../state/footballFavorites';
import { PageHeader } from '../components/common/PageHeader';
import { FOOTBALL_COMPETITIONS, footballCompetition } from '../data/footballCompetitions';
import type { FootballClub, FootballCompetitionData, FootballMatch } from '../types/football';
import { footballCompetitionStatus, footballDataDetails, footballDataSummary, footballDate, footballFriendlyDate, footballTime, footballFreshness, footballIsStale, mytDay } from '../utils/football';

import '../components/football/football.css';

const normalizeTableTab = (value: unknown) => typeof value === 'string' && footballCompetition(value) ? value : 'eng.1';

export function FootballPage() {
  const favorites = useFootballFavorites();
  const [mainView,setMainView]=useState<'players'|'leagues'>('players');
  const [savedTableLeague, saveTableLeague] = useLocalStorage('lifecalc.football.tableTab', 'eng.1', normalizeTableTab);
  const tableLeague = favorites.competitions.includes(savedTableLeague) ? savedTableLeague : favorites.competitions[0];
  const leagueTables = useRef<FootballTablesHandle>(null);
  const playerSection = useRef<{ refresh: () => void }>(null);
  const openTable = (id: string) => {
    void saveTableLeague(id);
    document.getElementById('football-league-tables-title')?.closest('section')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    document.getElementById(`football-table-tab-${id}`)?.focus({ preventScroll: true });
  };
  const [matchView, setMatchView] = useState<'favorites' | 'all'>('favorites');
  const [snapshot, setSnapshot] = useState(() => { const saved = readFootballCache(); return saved ? cachedFootballSnapshot(saved) : undefined; });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(snapshot?.refreshError ?? '');
  const [now, setNow] = useState(Date.now);
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    if (loading || !favorites.ready || !intro) return;
    const timer = window.setTimeout(() => setIntro(false), 1000);
    return () => window.clearTimeout(timer);
  }, [loading, favorites.ready, intro]);
  const [selection, setSelection] = useState<{ competition: string } | { match: FootballMatch; matchData?: FootballCompetitionData } | { team: FootballClub } | { manage: true } | { list: 'all' | 'teams' | 'following' | 'today' | 'results' }>();
  const generation = useRef(0);
  const invalidateRefresh = useCallback(() => { generation.current++; }, []);
  const refresh = useCallback(async (force = false) => {
    const current = ++generation.current;
    setLoading(true);
    try {
      const result = await refreshFootballSnapshot(force);
      if (generation.current !== current) return;
      setSnapshot(result); setError(result.refreshError ?? ''); setNow(Date.now());
    } catch (failure) {
      if (generation.current === current) setError(failure instanceof Error ? failure.message : 'Could not update football data.');
    } finally {
      if (generation.current === current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) void refresh(); });
    const clock = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => { mounted = false; invalidateRefresh(); window.clearInterval(clock); };
  }, [refresh, invalidateRefresh]);

  const data = useMemo(() => new Map(snapshot?.competitions.map(competition => [competition.id, competition])), [snapshot]);
  const allMatches = useMemo(() => uniqueFootballMatches(snapshot?.competitions.flatMap(competition => competition.matches) ?? []), [snapshot]);
  const teamIds = useMemo(() => new Set(favorites.teams.map(team => team.id)), [favorites.teams]);
  const favoriteCompetitions = useMemo(() => new Set(favorites.competitions), [favorites.competitions]);
  const groups = useMemo(() => favoriteFootballGroups(allMatches, teamIds, favoriteCompetitions, now, matchView === 'all'), [allMatches, teamIds, favoriteCompetitions, now, matchView]);
  const dashboard = useMemo(() => footballDashboard(allMatches, teamIds, favoriteCompetitions, now), [allMatches, teamIds, favoriteCompetitions, now]);
  const nextTeamMatches = useMemo(() => {
    const next = new Map<string, FootballMatch>();
    for (const match of dashboard.teams) {
      for (const team of [match.home, match.away]) if (team.id && teamIds.has(team.id) && !next.has(team.id)) next.set(team.id, match);
    }
    return next;
  }, [dashboard.teams, teamIds]);
  const previewIds = new Set([...nextTeamMatches.values(), ...dashboard.previews.following.slice(0, 3)].map(match => match.id));
  const overviewNext = dashboard.next && !previewIds.has(dashboard.next.id) ? dashboard.next : undefined;
  const knownTeams = useMemo(() => footballClubsFromMatches(allMatches), [allMatches]);
  const myTeams = useMemo(() => favorites.teams.map(team => {
    const current = knownTeams.find(item => item.id === team.id);
    return current ? { ...team, logo: current.logo ?? team.logo, competitions: [...new Set([...team.competitions, ...current.competitions])] } : team;
  }), [favorites.teams, knownTeams]);
  const incomplete = !!snapshot?.competitions.some(competition => competition.error);
  const latestUpdate = snapshot?.competitions.filter(item => item.validation === 'passed').map(competition => competition.fetchedAt).filter((date): date is string => !!date).sort().at(-1);
  const staleFor = (id: string) => footballIsStale(data.get(id), now);
  const displayData = data;
  const freshnessCounts = ['Updated', 'Cached', 'Stale', 'Unverified', 'Unavailable'].map(label => ({ label, count: [...displayData.values()].filter(item => footballFreshness(item, now) === label).length }));
  const myCompetitions = FOOTBALL_COMPETITIONS.filter(competition => favoriteCompetitions.has(competition.id));
  const otherCompetitions = FOOTBALL_COMPETITIONS.filter(competition => !favoriteCompetitions.has(competition.id));
  const selectedCompetition = selection && 'competition' in selection ? footballCompetition(selection.competition) : undefined;
  const selectedData = selectedCompetition ? displayData.get(selectedCompetition.id) : undefined;
  const selectedMatch = selection && 'match' in selection ? selection.matchData ? selection.match : allMatches.find(match => match.id === selection.match.id) ?? selection.match : undefined;
  const selectedMatchData = selection && 'match' in selection ? selection.matchData ?? displayData.get(selection.match.competition) : undefined;
  const selectedTeam = selection && 'team' in selection ? myTeams.find(team => team.id === selection.team.id) ?? selection.team : undefined;
  const teamFixtures = selectedTeam ? allMatches.filter(match => match.home.id === selectedTeam.id || match.away.id === selectedTeam.id).sort((a, b) => Date.parse(a.date) - Date.parse(b.date)) : [];
  const openMatch = (match: FootballMatch, matchData?: FootballCompetitionData) => setSelection({ match, matchData });
  const openAllMatches = () => { setMatchView('all'); setSelection({ list: 'all' }); };
  const selectedList = selection && 'list' in selection ? selection.list : undefined;
  const listTitles = { all: matchView === 'all' ? 'All Matches' : 'Favorite Matches', teams: 'My Teams’ Matches', following: 'Matches from my leagues', today: 'Today’s matches', results: 'Recent results' };
  const matchSwitch = <div className="football-match-switch" role="group" aria-label="Match view"><button type="button" className="football-button" aria-pressed={selectedList === 'all' ? matchView === 'favorites' : true} onClick={() => { setMatchView('favorites'); setSelection({ list: 'all' }); }}>Favorites</button><button type="button" className="football-button" aria-pressed={selectedList === 'all' && matchView === 'all'} onClick={openAllMatches}>All Matches</button></div>;

  const cards = (competitions: typeof otherCompetitions) => <div className="football-competition-grid" style={{ '--league-count': competitions.length } as CSSProperties} role={competitions === myCompetitions ? 'tablist' : undefined} aria-label={competitions === myCompetitions ? 'League tables' : undefined}>{competitions.map(competition => <FootballLeagueCard
    key={competition.id} competition={competition} data={displayData.get(competition.id)} now={now} loading={loading} ready={favorites.ready}
    followed={favoriteCompetitions.has(competition.id)} selected={favoriteCompetitions.has(competition.id) && tableLeague === competition.id}
    onExplore={() => setSelection({ competition: competition.id })} onToggle={() => favorites.toggleCompetition(competition.id)} onTable={() => openTable(competition.id)}
    onTableKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = myCompetitions.findIndex(item => item.id === competition.id);
      const target = event.key === 'Home' ? 0 : event.key === 'End' ? myCompetitions.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + myCompetitions.length) % myCompetitions.length;
      openTable(myCompetitions[target].id);
    }}
  />)}</div>;

  const fixtureGroups = (items: typeof groups.teams, prefix = '') => <>
    <MatchGroup favoriteTeamIds={teamIds} title={`${prefix}${items.live.some(match => staleFor(match.competition)) ? 'Live at last update' : 'Happening now'}`} matches={items.live} data={displayData} now={now} onOpen={openMatch} />
    <MatchGroup favoriteTeamIds={teamIds} title={`${prefix}Today`} matches={items.today} data={displayData} now={now} onOpen={openMatch} initial={6} />
    <MatchGroup favoriteTeamIds={teamIds} title={`${prefix}Coming up`} matches={items.upcoming} data={displayData} now={now} onOpen={openMatch} />
  </>;

  return <div className="page-shell football-page" data-intro={intro && !loading && favorites.ready ? 'true' : undefined}>
    <PageHeader eyebrow="Football" eyebrowIcon={<img className="sport-header-logo sport-header-logo-fifa" src="/football/fifa-logo.png" alt="" width={1024} height={336} />} title="Football now" description="The matches to know about, in Malaysia Time (UTC+8). 🌙 = starts after midnight." accent="green" control={<button type="button" className="football-button" aria-busy={loading} disabled={loading} onClick={() => { void refresh(true); leagueTables.current?.refresh(); playerSection.current?.refresh(); }}>{loading ? <LoadingLabel>Refreshing…</LoadingLabel> : '↻ Refresh'}</button>} />
    <div className="football-freshness" role="status" aria-live="polite"><span className="football-timezone">MYT · UTC+8</span>{loading ? <LoadingLabel>Checking ESPN…</LoadingLabel> : null}{!snapshot ? <span>{loading ? 'Loading schedules' : 'Unavailable · ESPN could not be reached'}</span> : null}<span>{latestUpdate ? `Last updated ${mytDay(latestUpdate) === mytDay(now) ? footballTime(latestUpdate) : footballFriendlyDate(latestUpdate, now)}` : 'No update yet'}</span></div>
    {snapshot ? <details className="football-data-details">
      <summary>Details</summary>
      <div className="football-data-panel">
        <div className="football-data-panel-head">
          <div className="football-freshness-counts">
            {freshnessCounts.filter(item => item.count).map(item => <span className="football-data-badge" key={item.label}>{item.label} · {item.count} competitions</span>)}
          </div>
          <span className="football-data-refresh">Refresh attempt: {snapshot.refreshAttemptAt ? footballDate(snapshot.refreshAttemptAt) : 'not recorded'}</span>
        </div>
        <p className="football-data-note">Each competition keeps its own successful update and freshness deadline. An HTTP response time does not confirm when a match was last updated.</p>
        <div className="football-data-grid">
          {snapshot.competitions.map(item => {
            const summary = footballDataSummary(item, now);
            return <div className="football-data-item" key={item.id}>
              <div className="football-data-item-head">
                <strong>{footballCompetition(item.id)?.name} · {summary.status}</strong>
                {summary.ageText ? <span className="football-data-age">{summary.ageText}</span> : null}
              </div>
              {summary.checked ? <dl className="football-data-kv">
                <div><dt>Checked</dt><dd>{summary.checked}</dd></div>
                <div><dt>Validation</dt><dd>{summary.validationText}</dd></div>
                {summary.attemptText ? <div><dt>Attempt</dt><dd>{summary.attemptText}</dd></div> : null}
                {summary.httpTimeText ? <div><dt>HTTP</dt><dd>{summary.httpTimeText}</dd></div> : null}
              </dl> : null}
              {summary.error || summary.retryText ? <p className="football-data-error">{[summary.error, summary.retryText].filter(Boolean).join(' · ')}</p> : null}
            </div>;
          })}
        </div>
      </div>
    </details> : null}
    {error ? <p className="football-notice" role="alert">{error}{snapshot ? ' Showing the last available snapshot; scores may have changed.' : ' Competition guides are still available below.'}{snapshot?.refreshRetryAt ? ` Retry after ${footballDate(snapshot.refreshRetryAt)}.` : ''}</p> : null}
    {incomplete && !error ? <p className="football-notice">Some competitions could not be updated. Showing their saved matches where available. Open Details to find out more.</p> : null}
    <FootballTodayOverview today={dashboard.today} highlights={dashboard.todayHighlights} next={overviewNext} nextLabel={dashboard.nextLabel} data={displayData} now={now} loading={loading} available={!!snapshot} favoriteTeamIds={teamIds} onToday={() => setSelection({ list: 'today' })} onOpen={openMatch} />
    <MyFootballTeams
      teams={myTeams}
      ready={favorites.ready}
      nextMatches={nextTeamMatches}
      data={displayData}
      now={now}
      loading={loading}
      available={!!snapshot}
      incomplete={incomplete || !!error}
      hasAnyMatches={allMatches.length > 0}
      totalMatches={dashboard.teams.length}
      favoriteTeamIds={teamIds}
      onManage={() => setSelection({ manage: true })}
      onViewAll={() => setSelection({ list: 'teams' })}
      onOpenTeam={team => setSelection({ team })}
      onOpenMatch={openMatch}
      onToggle={favorites.toggleTeam}
    />
    <div className="football-main-switch" role="tablist" aria-label="Football views" onKeyDown={handleTabListKeyDown}>
      {([['players','My Players'],['leagues','Leagues']] as const).map(([id,label])=><button key={id} type="button" className="football-button" id={`football-main-tab-${id}`} role="tab" aria-selected={mainView===id} aria-controls={`football-main-panel-${id}`} tabIndex={mainView===id?0:-1} onClick={()=>setMainView(id)}>{label}</button>)}
    </div>
    <div id="football-main-panel-players" className="football-main-panel" role="tabpanel" aria-labelledby="football-main-tab-players" hidden={mainView!=='players'}><FootballPlayers ref={playerSection} now={now} matches={allMatches} schedulesAvailable={!!snapshot} /></div>
    <div id="football-main-panel-leagues" className="football-main-panel" role="tabpanel" aria-labelledby="football-main-tab-leagues" hidden={mainView!=='leagues'}>
    <section className="football-competitions football-my-leagues" aria-labelledby="football-my-competitions-title"><div className="football-section-heading"><h2 id="football-my-competitions-title">Leagues I follow</h2>{myCompetitions.length ? <span>Tap the star to unfollow</span> : null}</div>{myCompetitions.length ? cards(myCompetitions) : <p className="football-empty">No leagues followed yet. Tap a star below to follow one.</p>}</section>
    <FootballLeagueTables ref={leagueTables} leagues={favorites.competitions} selectedLeague={tableLeague} onSelectLeague={league => { void saveTableLeague(league); }} favoriteIds={teamIds} ready={favorites.ready} onToggleTeam={favorites.toggleTeam} onOpenMatch={openMatch} dashboardMatches={allMatches} dashboardData={displayData} now={now} />
    <div className="football-dashboard-following"><MatchGroup favoriteTeamIds={teamIds} title="Matches from my leagues" matches={dashboard.previews.following} total={dashboard.following.length} emptyMessage={dashboard.following.length ? "Today’s league matches are shown above." : undefined} data={displayData} now={now} onOpen={openMatch} initial={3} onViewAll={() => setSelection({ list: 'following' })} headingLevel={2} /><MatchGroup favoriteTeamIds={teamIds} title="Recent results" description="Earlier results, with your teams first each day." matches={dashboard.previews.results} total={dashboard.results.length} data={displayData} now={now} onOpen={openMatch} initial={3} onViewAll={() => setSelection({ list: 'results' })} headingLevel={2} emptyMessage={dashboard.results.length ? "Today’s results are in Today’s matches above. View all for the full results list." : "No recent results for your teams or leagues."} /></div>
    <details className="football-explore"><summary>More leagues</summary><section className="football-competitions" aria-labelledby="football-competitions-title"><div className="football-section-heading"><h2 id="football-competitions-title">Other major competitions</h2><button type="button" className="football-button" onClick={openAllMatches}>Browse all matches</button></div>
      <p className="football-context">★ Following · ☆ Tap to follow a league</p>
      {otherCompetitions.length ? cards(otherCompetitions) : <p className="football-empty">You follow all the leagues listed here.</p>}
    </section></details>
    </div>
    <details className="football-source"><summary>About the data</summary><p>Fixtures, scores, logos and reported stages come from <a href="https://www.espn.com/soccer/scoreboard" target="_blank" rel="noreferrer">ESPN</a>. This is an undocumented public feed and may be delayed or unavailable. “LIVE” means the provider reported a match in play in a recent snapshot; it does not guarantee a real-time score.</p><p>Updated means a newly retrieved schedule passed validation. Cached means previously validated data within its freshness window. Stale means the displayed data is too old. Unverified means validation or current match status cannot be established. Unavailable means no usable provider data. A failed refresh keeps the last validated data and its original age; it does not change every competition’s status. LIVE is only a recently reported in-play state; kickoff time never turns a fixture into a live match or a completed result.</p><p>Refresh checks a shared cache: 1 minute for live/near-kickoff schedules, 5 minutes for upcoming schedules, 15 minutes for empty schedules and 30 minutes for completed-only results. Freshness limits are 90 seconds, 15 minutes, 1 hour and 6 hours respectively. Completed scores age independently from live fixtures. Provider failures back off and rate limits respect Retry-After. The clock updates labels without background provider requests. The browser keeps the last successful snapshot for offline use. Coverage: the last 7 days and next 30 days across these ten competitions. No fixtures in this window does not confirm a tournament break. Editions are the latest reported by ESPN; stages refer to the nearest available fixture.</p></details>
    {selection && 'manage' in selection ? <FootballDialog title="Edit my teams" onClose={() => setSelection(undefined)}><FootballTeamManager teams={myTeams} knownTeams={knownTeams} onToggle={favorites.toggleTeam} onMove={favorites.reorderTeam} /></FootballDialog> : null}
    {selectedList ? <FootballDialog title={listTitles[selectedList]} onClose={() => setSelection(undefined)}>{selectedList === 'all' ? <>{matchSwitch}<p className="football-context">Your teams first, then your leagues.</p>{fixtureGroups(groups.teams, 'My teams · ')}{fixtureGroups(groups.competitions)}{fixtureGroups(groups.other, 'Other · ')}<MatchGroup favoriteTeamIds={teamIds} title="Other reported statuses" matches={dashboard.otherStatuses.filter(match => matchView === 'all' || teamIds.has(match.home.id ?? '') || teamIds.has(match.away.id ?? '') || favoriteCompetitions.has(match.competition))} data={displayData} now={now} onOpen={openMatch} /><MatchGroup favoriteTeamIds={teamIds} title="Status needs confirmation" matches={dashboard.needsConfirmation.filter(match => matchView === 'all' || teamIds.has(match.home.id ?? '') || teamIds.has(match.away.id ?? '') || favoriteCompetitions.has(match.competition))} data={displayData} now={now} onOpen={openMatch} /><MatchGroup favoriteTeamIds={teamIds} title="Recent results" description="Latest results first, with your teams first each day." matches={groups.results} data={displayData} now={now} onOpen={openMatch} />{!allMatches.length ? <p>No fixtures returned in the available schedules.</p> : null}</> : selectedList === 'today' ? <><MatchGroup favoriteTeamIds={teamIds} title="Live / scheduled today" matches={dashboard.today.filter(match => match.state !== 'post')} data={displayData} now={now} onOpen={openMatch} /><MatchGroup favoriteTeamIds={teamIds} title="Today’s results" matches={dashboard.today.filter(match => match.state === 'post')} data={displayData} now={now} onOpen={openMatch} />{!dashboard.today.length ? <p>No fixtures returned for today.</p> : null}</> : <MatchGroup favoriteTeamIds={teamIds} title={listTitles[selectedList]} description={selectedList === 'results' ? 'Latest results first, with your teams first each day.' : undefined} matches={selectedList === 'teams' ? dashboard.teams : selectedList === 'following' ? dashboard.following : dashboard.results} data={displayData} now={now} onOpen={openMatch} />}</FootballDialog> : null}
    {selectedTeam ? <FootballDialog title={selectedTeam.name} onClose={() => setSelection(undefined)}><div className="football-team-detail-heading"><FootballLogo src={selectedTeam.logo} name={selectedTeam.name} /><p>Fixtures across supported competitions</p><FootballStar name={selectedTeam.name} selected={teamIds.has(selectedTeam.id)} disabled={!favorites.ready} onClick={() => favorites.toggleTeam(selectedTeam)} /></div><MatchGroup favoriteTeamIds={teamIds} title="Recent results" matches={teamFixtures.filter(match => match.state === 'post').reverse()} data={displayData} now={now} onOpen={openMatch} /><MatchGroup favoriteTeamIds={teamIds} title="Fixtures & status" matches={teamFixtures.filter(match => match.state !== 'post')} data={displayData} now={now} onOpen={openMatch} />{!teamFixtures.length ? <p>{!snapshot || error || incomplete ? 'Team fixtures are unavailable or incomplete. Refresh the dashboard to try again.' : 'No matches returned for this team in the last 7 days or next 30 days. Coverage is limited to the supported competitions.'}</p> : null}</FootballDialog> : null}
    {selectedCompetition ? <FootballDialog title={selectedCompetition.name} onClose={() => setSelection(undefined)}><p className="football-detail-kind">{selectedCompetition.region} · {selectedCompetition.kind}</p><p>{selectedCompetition.description}</p><div className="football-detail-summary"><strong>{selectedData?.edition ?? 'Edition unavailable'}</strong><span>{selectedData ? footballCompetitionStatus(selectedData, now) : 'Schedule unavailable'}</span><span>{selectedData?.stage ? `Nearest fixture: ${selectedData.stage}` : 'Current stage not reported in the available fixtures.'}</span>{selectedData?.fetchedAt ? <small>{footballDataDetails(selectedData, now)}</small> : null}{selectedData?.error ? <span>{selectedData.error}</span> : null}</div>
      {selectedData ? <><MatchGroup favoriteTeamIds={teamIds} title="Fixtures & status" matches={selectedData.matches.filter(match => match.state !== 'post')} data={displayData} now={now} onOpen={openMatch} /><MatchGroup favoriteTeamIds={teamIds} title="Recent results" matches={selectedData.matches.filter(match => match.state === 'post').sort((a, b) => b.date.localeCompare(a.date))} data={displayData} now={now} onOpen={openMatch} />{!selectedData.matches.length ? <p>No matches available in the current coverage window.</p> : null}</> : <p>Fixtures are unavailable. Try Refresh on the dashboard.</p>}
    </FootballDialog> : null}
    {selectedMatch ? <FootballDialog title="Match overview" onClose={() => setSelection(undefined)}><FootballMatchOverview match={selectedMatch} data={selectedMatchData} now={now} teamIds={teamIds} knownTeams={knownTeams} ready={favorites.ready} onToggleTeam={favorites.toggleTeam} onCompetition={() => setSelection({ competition: selectedMatch.competition })} /></FootballDialog> : null}
  </div>;
}
