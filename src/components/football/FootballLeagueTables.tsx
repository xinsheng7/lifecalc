import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import { footballCompetition } from '../../data/footballCompetitions';
import type { FootballClub, FootballCompetitionData, FootballMatch } from '../../types/football';
import type { FootballStanding, FootballStandingsSnapshot } from '../../types/footballStandings';
import { footballFriendlyDate, footballTime, mytDay } from '../../utils/football';
import { footballTableLegend, isFootballTable, visibleFootballStandings } from '../../utils/footballStandings';
import { FootballDialog, FootballLogo, MatchGroup } from './FootballCommon';
import { ScrollRegion } from '../common/ScrollRegion';
import { InfoTooltip } from '../common/InfoTooltip';
import { LoadingLabel, LoadingSpinner } from '../common/LoadingIndicator';
import './footballStandings.css';

export interface FootballTablesHandle { open: (league: string) => void; refresh: () => void }
const tableCache = new Map<string, FootballStandingsSnapshot>();
const tableRowsSeen = new Set<string>();
const formNames = { W: 'Won', D: 'Draw', L: 'Lost' };
const statHeaders = [
  ['P', 'Played'], ['W', 'Won'], ['D', 'Drawn'], ['L', 'Lost'],
  ['GD', 'Goal difference: goals scored minus goals conceded'], ['Pts', 'Points: 3 for a win, 1 for a draw'],
] as const;
function TableHelp({ label, explanation }: { label: string; explanation: string }) {
  return <InfoTooltip label={`${label}: ${explanation}`} explanation={explanation} />;
}
function FootballFormDots({ form }: { form: FootballStanding['form'] }) {
  return <span className="football-form" aria-label={form.length ? `Last ${form.length} matches, oldest to newest: ${form.map(item => formNames[item]).join(', ')}` : 'Recent form not available'}>
    {Array.from({ length: 5 - form.length }, (_, index) => <span key={`empty:${index}`} className="football-form-empty" aria-hidden="true">–</span>)}
    {form.map((result, index) => <span key={index} data-form={result} title={formNames[result]} aria-hidden="true">{result}</span>)}
  </span>;
}

function TableRows({ table, favoriteIds, full, onTeam }: { table: FootballStandingsSnapshot; favoriteIds: ReadonlySet<string>; full: boolean; onTeam: (team: FootballClub) => void }) {
  const rows = useMemo(() => visibleFootballStandings(table.rows, favoriteIds, full), [table.rows, favoriteIds, full]);
  const body = useRef<HTMLTableSectionElement>(null);
  const priorPositions = useRef(new Map<string, number>());
  const priorRects = useRef(new Map<string, number>());
  const priorUpdate = useRef('');
  useLayoutEffect(() => {
    const elements = [...(body.current?.querySelectorAll<HTMLTableRowElement>('[data-team-id]') ?? [])];
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduced = motion.matches;
    const refreshed = !!priorUpdate.current && priorUpdate.current !== table.fetchedAt;
    const timers: number[] = [];
    const animations: Animation[] = [];
    elements.forEach((element, index) => {
      const id = element.dataset.teamId!;
      const row = rows.find(item => item.team.id === id)!;
      const oldPosition = priorPositions.current.get(id);
      const oldTop = priorRects.current.get(id);
      const newTop = element.offsetTop;
      if (refreshed && oldPosition !== undefined && oldPosition !== row.position) {
        const indicator = element.querySelector<HTMLElement>('.football-position-change');
        if (indicator) {
          indicator.textContent = oldPosition > row.position ? '▲' : '▼';
          indicator.dataset.direction = oldPosition > row.position ? 'up' : 'down';
          indicator.setAttribute('aria-label', `Moved ${oldPosition > row.position ? 'up' : 'down'} ${Math.abs(oldPosition - row.position)} places`);
          timers.push(window.setTimeout(() => { indicator.textContent = ''; indicator.removeAttribute('aria-label'); }, 4500));
        }
        if (!reduced && oldTop !== undefined && typeof element.animate === 'function') animations.push(element.animate([{ transform: `translateY(${oldTop - newTop}px)` }, { transform: 'translateY(0)' }], { duration: 300, easing: 'ease-out' }));
      }
      const appearanceKey = `${table.competition}:${id}`;
      if (!tableRowsSeen.has(appearanceKey)) {
        tableRowsSeen.add(appearanceKey);
        if (!reduced) {
          element.style.setProperty('--table-delay', `${index * 30}ms`);
          element.classList.add('football-table-enter');
          if (favoriteIds.has(id)) element.classList.add('football-table-favorite-flash');
        }
      }
    });
    priorPositions.current = new Map(table.rows.map(row => [row.team.id, row.position]));
    priorRects.current = new Map(elements.map(element => [element.dataset.teamId!, element.offsetTop]));
    priorUpdate.current = table.fetchedAt;
    const stopMotion = () => { if (motion.matches) animations.forEach(animation => animation.cancel()); };
    motion.addEventListener('change', stopMotion);
    return () => {
      timers.forEach(window.clearTimeout); animations.forEach(animation => animation.cancel()); motion.removeEventListener('change', stopMotion);
      elements.forEach(element => { const indicator = element.querySelector('.football-position-change'); if (indicator) { indicator.textContent = ''; indicator.removeAttribute('aria-label'); } });
    };
  }, [table, favoriteIds, rows]);
  return <tbody ref={body}>{rows.map((row, index) => <TableRow key={row.team.id} row={row} favorite={favoriteIds.has(row.team.id)} zoneBoundary={index > 0 && row.zone !== rows[index - 1].zone} gap={index > 0 && row.position > rows[index - 1].position + 1} onTeam={onTeam} />)}</tbody>;
}
function TableRow({ row, favorite, gap, zoneBoundary, onTeam }: { row: FootballStanding; favorite: boolean; gap: boolean; zoneBoundary: boolean; onTeam: (team: FootballClub) => void }) {
  return <tr data-team-id={row.team.id} data-zone={row.zone} className={`${favorite ? 'football-standing-favorite' : ''} ${gap ? 'football-standing-gap' : ''} ${zoneBoundary ? 'football-zone-boundary' : ''}`} title={row.zoneLabel ? `Position ${row.position}: ${row.zoneLabel}` : undefined} onClick={event => { if (!(event.target as HTMLElement).closest('button')) onTeam(row.team); }}>
    <td className="football-table-position">{row.position}<span className="football-position-change" /></td>
    <th scope="row"><button type="button" className="football-table-team" title={row.team.name} aria-label={`Open ${row.team.name} matches`} onClick={() => onTeam(row.team)}><FootballLogo name={row.team.name} src={row.team.logo} /><span>{row.shortName}</span>{favorite ? <span className="football-standing-star" aria-label="Following">★</span> : null}</button></th>
    <td>{row.played}</td><td className="football-stat-extra">{row.won}</td><td className="football-stat-extra">{row.drawn}</td><td className="football-stat-extra">{row.lost}</td><td className="football-stat-extra football-goal-difference" data-sign={Math.sign(row.goalDifference)}>{row.goalDifference > 0 ? '+' : ''}{row.goalDifference}</td><td className="football-table-points">{row.points}</td><td className="football-table-form"><FootballFormDots form={row.form} /><span className="football-row-arrow" aria-hidden="true">›</span></td>
  </tr>;
}

function KnockoutBracket({ table, onTeam, favoriteIds }: { table: FootballStandingsSnapshot; onTeam: (team: FootballClub) => void; favoriteIds: ReadonlySet<string> }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const current = root.current?.querySelector<HTMLElement>(`[data-round="${table.currentRound}"]`);
    const scroller = root.current?.querySelector<HTMLElement>('.football-bracket-scroll');
    if (current && scroller) scroller.scrollLeft = current.offsetLeft - scroller.offsetLeft;
  }, [table.currentRound]);
  return <div ref={root} className="football-bracket"><p className="football-context">Scores are the total over both legs, except the final. TBD means the teams or score are not set yet.</p>
    <ScrollRegion label="Champions League knockout rounds" className="football-bracket-scroll"><div className="football-bracket-rounds">{table.rounds.map(round => <section key={round.id} data-round={round.id} className="football-bracket-round" aria-label={round.name}><h4>{round.name}{round.id === table.currentRound ? <span>Current round</span> : null}</h4><div>{round.ties.map(tie => <article key={tie.id} className="football-bracket-tie">{tie.teams.map((entry, index) => entry.team ? <button key={entry.team.id} type="button" title={entry.team.name} className={entry.winner ? 'football-bracket-winner' : ''} onClick={() => onTeam(entry.team!)}><FootballLogo name={entry.team.name} src={entry.team.logo} /><span>{entry.shortName}{favoriteIds.has(entry.team.id) ? ' ★' : ''}</span><strong>{entry.score ?? 'TBD'}</strong></button> : <div key={index} className="football-bracket-tbd"><FootballLogo name="TBD" /><span>TBD</span><span>TBD</span></div>)}<small>{tie.label}</small></article>)}</div></section>)}</div></ScrollRegion>
  </div>;
}

export function FootballLeagueTables({ ref, leagues, favoriteIds, ready, onToggleTeam, onOpenMatch, dashboardMatches, dashboardData, now, selectedLeague, onSelectLeague }: {
  ref?: Ref<FootballTablesHandle>; leagues: string[]; favoriteIds: ReadonlySet<string>; ready: boolean;
  onToggleTeam: (team: FootballClub) => void; onOpenMatch: (match: FootballMatch, data?: FootballCompetitionData) => void; dashboardMatches: FootballMatch[]; dashboardData: Map<string, FootballCompetitionData>; now: number; selectedLeague: string; onSelectLeague: (league: string) => void;
}) {
  const active = leagues.includes(selectedLeague) ? selectedLeague : leagues[0];
  const root = useRef<HTMLElement>(null);
  const [tables, setTables] = useState<Record<string, FootballStandingsSnapshot>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const inFlight = useRef(new Set<string>());
  const mounted = useRef(true);
  const [full, setFull] = useState(false);
  const [moreStats, setMoreStats] = useState(false);
  const [view, setView] = useState<'table' | 'knockout'>('table');
  const [team, setTeam] = useState<FootballClub>();
  const teamTrigger = useRef<HTMLElement | null>(null);
  const openTeam = (club: FootballClub) => { teamTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setTeam(club); };
  const closeTeam = () => {
    const id = team?.id;
    setTeam(undefined);
    queueMicrotask(() => {
      const trigger = teamTrigger.current;
      const fallback = root.current?.querySelector<HTMLElement>(`tr[data-team-id="${id}"] button`) ?? root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      (trigger?.isConnected && trigger !== document.body ? trigger : fallback)?.focus({ preventScroll: true });
    });
  };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const load = useCallback(async (league: string, force = false) => {
    if (inFlight.current.has(league)) return;
    const cached = tableCache.get(league);
    if (!force && cached && Date.now() - Date.parse(cached.fetchedAt) < 900_000) { setTables(previous => ({ ...previous, [league]: cached })); return; }
    inFlight.current.add(league);
    setPending(previous => ({ ...previous, [league]: true }));
    try {
      const response = await fetch(`/api/football/standings?league=${encodeURIComponent(league)}`, { signal: AbortSignal.timeout(35_000), cache: 'no-store' });
      const result: unknown = await response.json();
      if (!response.ok || !isFootballTable(result, league)) throw new Error("Couldn't load the table. Try again");
      if (!mounted.current) return;
      tableCache.set(league, result);
      setTables(previous => ({ ...previous, [league]: result }));
      setErrors(previous => ({ ...previous, [league]: result.error ?? '' }));
    } catch {
      if (mounted.current) {
        if (cached) setTables(previous => ({ ...previous, [league]: cached }));
        setErrors(previous => ({ ...previous, [league]: "Couldn't load the table. Try again" }));
      }
    } finally {
      inFlight.current.delete(league);
      if (mounted.current) setPending(previous => ({ ...previous, [league]: false }));
    }
  }, []);
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setFull(false); setMoreStats(false); setView('table');
      if (active && ready) void load(active);
    });
    return () => { cancelled = true; };
  }, [active, ready, load]);
  const choose = (league: string) => { onSelectLeague(league); setFull(false); setMoreStats(false); setView('table'); };
  useImperativeHandle(ref, () => ({ open: league => {
    choose(league);
    root.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    document.getElementById(`football-table-tab-${league}`)?.focus({ preventScroll: true });
  }, refresh: () => { tableCache.clear(); if (active) void load(active, true); } }));
  const table = tables[active];
  const knockoutView = active === 'uefa.champions' && !!table?.knockoutStarted && view === 'knockout';
  const error = errors[active];
  const loading = !!pending[active] || !!active && !table && !error;
  const league = footballCompetition(active);
  const caption = active === 'uefa.champions' ? 'Champions League' : league?.name;
  const tableNewer = !!table && Date.parse(table.fetchedAt) >= (Date.parse(dashboardData.get(active)?.fetchedAt ?? '') || 0);
  const combinedMatches = useMemo(() => [...new Map((tableNewer ? [...dashboardMatches, ...table?.matches ?? []] : [...table?.matches ?? [], ...dashboardMatches]).map(match => [match.id, match])).values()], [table, dashboardMatches, tableNewer]);
  const teamMatches = team ? combinedMatches.filter(match => match.home.id === team.id || match.away.id === team.id) : [];
  const next = teamMatches.filter(match => match.state === 'in' || match.state === 'pre' && Date.parse(match.date) >= now).sort((a, b) => (a.state === 'in' ? -1 : 0) - (b.state === 'in' ? -1 : 0) || Date.parse(a.date) - Date.parse(b.date)).slice(0, 1);
  const last = teamMatches.filter(match => match.state === 'post').sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 1);
  const matchData = useMemo(() => {
    const map = new Map(dashboardData);
    if (table && tableNewer) map.set(active, { id: active, fetchedAt: table.fetchedAt, validation: 'passed', cached: !!table.cached, stale: false, matches: table.matches });
    return map;
  }, [active, table, tableNewer, dashboardData]);
  const openMatch = (match: FootballMatch) => { setTeam(undefined); onOpenMatch(match, matchData.get(match.competition)); };
  const hiddenCount = table ? table.rows.length - visibleFootballStandings(table.rows, favoriteIds, false).length : 0;
  return <section ref={root} className="football-panel football-league-tables" aria-labelledby="football-league-tables-title">
    <div className="football-section-heading"><h2 id="football-league-tables-title">League tables</h2>{active ? <button className="football-button football-table-refresh" type="button" aria-label="Refresh table" title="Refresh this league table" aria-busy={loading} disabled={loading} onClick={() => void load(active, true)}>{loading ? <LoadingSpinner /> : <span aria-hidden="true">↻</span>}</button> : null}</div>
    {!leagues.length ? <p className="football-empty">Follow a league to see its table here.</p> : <>
      <div role="tabpanel" id={`football-table-panel-${active}`} aria-labelledby={`football-table-tab-${active}`} aria-busy={loading} className="football-table-panel">
        {error ? <div className="football-table-error" role="alert"><span>{table ? "Couldn't update the table. Showing the last saved table." : error}</span><button type="button" className="football-button" disabled={loading} onClick={() => void load(active, true)}>Try again</button></div> : null}
        {!table && loading ? <div role="status" aria-label="Loading league table" className="football-table-skeleton"><LoadingLabel>Loading table…</LoadingLabel>{Array.from({ length: 6 }, (_, index) => <div key={index} />)}</div> : null}
        {table && !table.rows.length ? <div className="football-empty"><p>Table not available yet</p><span>This league may be between seasons. Check back when the next table is ready.</span></div> : null}
        {table?.rows.length ? <>
          <div className="football-table-toolbar"><h3>{caption}{active === 'uefa.champions' ? <TableHelp label="League phase format" explanation="36 teams share one table. Each plays 8 matches. The top 8 go through; the next 16 enter playoffs." /> : null}</h3>
            {active === 'uefa.champions' && table.knockoutStarted ? <div role="group" aria-label="Champions League view"><button type="button" className="football-button" aria-pressed={view === 'table'} onClick={() => setView('table')}>League phase</button><button type="button" className="football-button" aria-pressed={view === 'knockout'} onClick={() => setView('knockout')}>Knockout</button></div> : null}
            {!knockoutView ? <button type="button" className="football-button football-more-stats" aria-expanded={moreStats} aria-controls="football-table-scroll" onClick={() => setMoreStats(value => !value)}>{moreStats ? 'Fewer stats' : 'More stats'}</button> : null}
          </div>
          {active === 'uefa.champions' && !table.knockoutStarted ? <p className="football-context">{table.knockoutMonth ? `Knockout stage starts in ${table.knockoutMonth}` : table.supplementaryUnavailable ? 'Knockout dates could not be loaded.' : 'Knockout dates not listed yet.'}</p> : null}
          {knockoutView ? <KnockoutBracket table={table} onTeam={openTeam} favoriteIds={favoriteIds} /> : <>
            <p className="football-table-open-hint">Select a team to see its next match and last result <span aria-hidden="true">›</span></p><p className="football-table-hint">{full ? `All ${table.rows.length} teams` : hiddenCount === table.rows.length - 6 ? 'Top 6 teams' : 'Top 6, plus your teams and their neighbours'} · Last 5 matches: newest on the right</p>
            <div id="football-table-scroll" className={`football-table-scroll ${full ? 'football-table-expanded' : ''} ${moreStats ? 'football-table-more' : ''}`} tabIndex={0} role="region" aria-label={`${caption} standings. Scroll for more teams${moreStats ? ' and stats' : ''}.`}>
              <table className="football-standings"><caption className="sr-only">{caption} table. Select a team to see its next match and last result.</caption><colgroup><col className="football-col-position" /><col className="football-col-team" />{statHeaders.map(([name]) => <col key={name} className={['W', 'D', 'L', 'GD'].includes(name) ? 'football-col-stat football-stat-extra' : 'football-col-stat'} />)}<col className="football-col-form" /></colgroup><thead><tr><th scope="col"><span aria-label="Position">#</span></th><th scope="col">Team</th>{statHeaders.map(([name, explanation]) => <th key={name} scope="col" className={['W', 'D', 'L', 'GD'].includes(name) ? 'football-stat-extra' : undefined}>{name}<TableHelp label={name} explanation={explanation} /></th>)}<th scope="col">Form<TableHelp label="Form" explanation="Last 5 matches. W = Won, D = Draw, L = Lost. Newest on the right." /></th></tr></thead>
                <TableRows key={active} table={table} favoriteIds={favoriteIds} full={full} onTeam={openTeam} />
              </table>
            </div>
            <div className="football-table-footer">{hiddenCount > 0 ? <button type="button" className="football-button" aria-expanded={full} aria-controls="football-table-scroll" onClick={() => setFull(value => !value)}>{full ? 'Show fewer teams' : `Show full table (${table.rows.length} teams)`}</button> : null}<span>★ Your teams</span></div>
            <div className="football-table-legend" aria-label="Qualification and relegation zones">{footballTableLegend(table.rows).map(group => <span data-zone={group.zone} key={`${group.zone}:${group.start}`}>{group.text}</span>)}</div>
          </>}
          {table.supplementaryUnavailable ? <p className="football-context">Recent form and some match details could not be loaded. <button type="button" className="football-text-link" onClick={() => void load(active, true)}>Try again</button></p> : null}
        </> : null}
        {table ? <p className="football-table-updated">Last updated {mytDay(table.fetchedAt) === mytDay(now) ? footballTime(table.fetchedAt) : footballFriendlyDate(table.fetchedAt, now)} · ESPN</p> : null}
      </div>
    </>}
    {team ? <FootballDialog title={team.name} onClose={closeTeam}><div className="football-table-team-overview"><FootballLogo name={team.name} src={team.logo} /><button type="button" className="football-button football-follow-button" aria-pressed={favoriteIds.has(team.id)} aria-label={`${favoriteIds.has(team.id) ? 'Unfollow' : 'Follow'} ${team.name}`} disabled={!ready} onClick={() => onToggleTeam(team)}><span aria-hidden="true">{favoriteIds.has(team.id) ? '★' : '☆'}</span> {favoriteIds.has(team.id) ? 'Following' : `Follow ${team.name}`}</button></div><MatchGroup title={next[0]?.state === 'in' ? 'Playing now' : 'Next match'} matches={next} favoriteTeamIds={favoriteIds} data={matchData} now={now} onOpen={openMatch} emptyMessage="Next match not listed yet." /><MatchGroup title="Last result" matches={last} favoriteTeamIds={favoriteIds} data={matchData} now={now} onOpen={openMatch} emptyMessage="Last result not available yet." /><p className="football-context">Matches from ESPN’s available schedules.</p></FootballDialog> : null}
  </section>;
}
