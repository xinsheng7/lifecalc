import { useNbaTeams } from '../../hooks/useNbaTeams';
import { useEffect, useRef, useState } from 'react';
import { ScrollRegion } from '../common/ScrollRegion';
import { FootballLogo } from '../football/FootballCommon';
import { LoadingLabel } from '../common/LoadingIndicator';
import { NBA_FAVORITE_TEAM_ID } from '../../data/nbaTeams';
import { useNbaStandings } from '../../hooks/useNbaStandings';
import { nbaDate, nbaTime } from '../../utils/nba';
import type { NbaStandingRow, NbaStandingsGroup, NbaStandingsStat, NbaStandingsView } from '../../types/nbaStandings';
import './nbaStandings.css';

const nbaStandingColumns: { key: NbaStandingsStat; label: string; description: string }[] = [
  { key: 'wins', label: 'W', description: 'Wins' }, { key: 'losses', label: 'L', description: 'Losses' },
  { key: 'winpercent', label: 'PCT', description: 'Winning percentage' }, { key: 'gamesbehind', label: 'GB', description: 'Games behind' },
  { key: 'home', label: 'HOME', description: 'Home record' }, { key: 'road', label: 'AWAY', description: 'Away record' },
  { key: 'vsdiv', label: 'DIV', description: 'Division record' }, { key: 'vsconf', label: 'CONF', description: 'Conference record' },
  { key: 'avgpointsfor', label: 'PPG', description: 'Points per game' }, { key: 'avgpointsagainst', label: 'OPP PPG', description: 'Opponent points per game' },
  { key: 'differential', label: 'DIFF', description: 'Average point differential' }, { key: 'streak', label: 'STRK', description: 'Current streak' },
  { key: 'lasttengames', label: 'L10', description: 'Record in last 10 games' },
];
const nbaCupColumns: typeof nbaStandingColumns = [
  ...nbaStandingColumns.filter(column => ['wins', 'losses', 'winpercent', 'gamesbehind', 'home', 'road', 'avgpointsfor', 'avgpointsagainst'].includes(column.key)),
  { key: 'pointsfor', label: 'PF', description: 'Cup group points scored' }, { key: 'pointsagainst', label: 'PA', description: 'Cup group points conceded' },
  { key: 'pointdifferential', label: 'DIFF', description: 'Total Cup group point differential' },
  nbaStandingColumns.find(column => column.key === 'streak')!,
];
type NbaStandingsSort = { key: NbaStandingsStat; direction: 'ascending' | 'descending' } | undefined;
const nbaSortableStats: NbaStandingsStat[] = ['wins', 'losses', 'winpercent', 'gamesbehind', 'avgpointsfor', 'avgpointsagainst', 'differential', 'pointsfor', 'pointsagainst', 'pointdifferential'];
function nbaSortValue(row: NbaStandingRow, key: NbaStandingsStat): number | undefined {
  const value = row.stats[key];
  if (key === 'gamesbehind' && value === '-') return 0;
  if (!value || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return undefined;
  return Number(value);
}
function NbaStandingsHeader({ columns, sort, onSort }: { columns: typeof nbaStandingColumns; sort: NbaStandingsSort; onSort: (key: NbaStandingsStat) => void }) {
  return <thead><tr><th scope="col">Team</th>{columns.map(column => {
    const sortable = nbaSortableStats.includes(column.key), current = sort?.key === column.key ? sort.direction : undefined;
    return <th scope="col" key={column.key} data-stat={column.key} aria-sort={current}>{sortable ? <button type="button" className="nba-standing-sort" onClick={() => onSort(column.key)} aria-label={`Sort by ${column.description}${current ? `, ${current}` : ''}`} title="Select to cycle through descending, ascending, and standings order"><abbr title={column.description}>{column.label}</abbr><span aria-hidden="true">{current === 'ascending' ? '↑' : current === 'descending' ? '↓' : '↕'}</span></button> : <abbr title={column.description}>{column.label}</abbr>}</th>;
  })}</tr></thead>;
}
function NbaStandingsTable({ group, view, sort, onSort }: { group: NbaStandingsGroup; view: NbaStandingsView; sort: NbaStandingsSort; onSort: (key: NbaStandingsStat) => void }) {
  const {ids:followedIds}=useNbaTeams();
  const columns = view === 'cup' ? nbaCupColumns : nbaStandingColumns;
  const title = group.conference ? `${group.conference} · ${group.name}` : group.name;
  const noGames = (view === 'cup' || view === 'conference') && group.rows.every(row => row.stats.wins === '0' && row.stats.losses === '0');
  const rows = group.rows.map((row, index) => ({ row, rank: index + 1 }));
  if (sort) rows.sort((a, b) => {
    const left = nbaSortValue(a.row, sort.key), right = nbaSortValue(b.row, sort.key);
    if (left === undefined || right === undefined) return left === undefined && right === undefined ? a.rank - b.rank : left === undefined ? 1 : -1;
    return (sort.direction === 'ascending' ? left - right : right - left) || a.rank - b.rank;
  });
  const groupRef = useRef<HTMLElement>(null), mirrorRef = useRef<HTMLDivElement>(null), stickyRef = useRef<HTMLDivElement>(null);
  const [sticky, setSticky] = useState(false);
  useEffect(() => {
    const section = groupRef.current, mirror = mirrorRef.current, holder = stickyRef.current;
    const region = section?.querySelector<HTMLElement>('.nba-standings-scroll');
    const head = region?.querySelector<HTMLElement>('thead');
    if (!section || !mirror || !holder || !region || !head) return;
    const update = () => {
      const mobile = document.querySelector<HTMLElement>('.mobile-header');
      const top = mobile && getComputedStyle(mobile).position === 'sticky' && getComputedStyle(mobile).display !== 'none' ? Math.max(0, mobile.getBoundingClientRect().bottom) : 0;
      holder.style.setProperty('--nba-standings-sticky-top', `${top}px`);
      const bounds = section.getBoundingClientRect();
      setSticky(head.getBoundingClientRect().top < top && bounds.bottom > top + head.getBoundingClientRect().height);
      if (mirror.scrollLeft !== region.scrollLeft) mirror.scrollLeft = region.scrollLeft;
    };
    const syncBack = () => { if (region.scrollLeft !== mirror.scrollLeft) region.scrollLeft = mirror.scrollLeft; };
    window.addEventListener('scroll', update, true); window.addEventListener('resize', update); region.addEventListener('scroll', update, { passive: true }); mirror.addEventListener('scroll', syncBack, { passive: true });
    const frame = requestAnimationFrame(update);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); region.removeEventListener('scroll', update); mirror.removeEventListener('scroll', syncBack); };
  }, []);
  useEffect(() => { const region = groupRef.current?.querySelector<HTMLElement>('.nba-standings-scroll'); if (sticky && region && mirrorRef.current) mirrorRef.current.scrollLeft = region.scrollLeft; }, [sticky]);
  return <section ref={groupRef} className="nba-standings-group" aria-label={title}>
    <div className="nba-standings-group-heading"><h3>{group.name}{group.conference ? <span>{group.conference}</span> : null}</h3><span>{group.rows.length} teams</span></div>
    <div className="nba-standings-sticky" ref={stickyRef}><div ref={mirrorRef} className="nba-standings-mirror" hidden={!sticky}><table className="nba-standings-table" role="presentation"><NbaStandingsHeader columns={columns} sort={sort} onSort={onSort} /></table></div></div>
    <ScrollRegion label={`${title} standings columns`} className="nba-standings-scroll" scrollbar="subtle"><table className="nba-standings-table" aria-label={`${title} standings`}>
      <NbaStandingsHeader columns={columns} sort={sort} onSort={onSort} />
      <tbody>{rows.map(({ row, rank }) => {
        const favorite = followedIds.includes(row.team.id) && row.team.id === NBA_FAVORITE_TEAM_ID;
        const followed = followedIds.includes(row.team.id);
        return <tr key={row.team.id} className={`${followed ? 'nba-standing-followed' : ''}${view === 'conference' && !noGames && !sort && (rank === 6 || rank === 10) ? ' nba-standing-boundary' : ''}`}>
          <th scope="row"><span className="nba-standing-team"><span className="nba-standing-position">{noGames ? '—' : rank}</span><FootballLogo src={row.team.logo} name={row.team.abbreviation} /><span className="nba-standing-name"><span className="nba-standing-full-name">{row.team.name}</span><abbr className="nba-standing-abbreviation" title={row.team.name} aria-label={row.team.name}>{row.team.abbreviation}</abbr>{favorite ? <span className="nba-standing-star" aria-label="Favorite team" title="Favorite team"> ★</span> : null}</span></span></th>
          {columns.map(column => { const value = row.stats[column.key], differential = ['differential', 'pointdifferential'].includes(column.key); const positive = value && (differential && Number(value) > 0 || column.key === 'streak' && /^W\d+$/i.test(value)); const negative = value && (differential && Number(value) < 0 || column.key === 'streak' && /^L\d+$/i.test(value)); return <td key={column.key} className={positive ? 'nba-standing-positive' : negative ? 'nba-standing-negative' : undefined}>{value ?? '—'}</td>; })}
        </tr>;
      })}</tbody>
    </table></ScrollRegion>
  </section>;
}
function NbaStandingsContent({ view, season }: { view: NbaStandingsView; season?: string }) {
  const { snapshot, loading, error, now, retryAt, refresh } = useNbaStandings(view, season);
  const [sort, setSort] = useState<NbaStandingsSort>();
  const changeSort = (key: NbaStandingsStat) => setSort(current => current?.key !== key ? { key, direction: 'descending' } : current.direction === 'descending' ? { key, direction: 'ascending' } : undefined);
  const stale = snapshot && now >= Date.parse(snapshot.refreshAt);
  const cupNotStarted = view === 'cup' && snapshot?.groups.every(group => group.rows.every(row => row.stats.wins === '0' && row.stats.losses === '0'));
  const columns = view === 'cup' ? nbaCupColumns : nbaStandingColumns;
  return <>
    <div className="nba-standings-freshness" aria-live="polite"><span>{loading ? 'Updating standings…' : snapshot ? `${error || snapshot.warning ? 'Saved standings' : stale ? 'Refresh due' : snapshot.cached ? 'Cached standings' : 'Updated'} · ${nbaDate(snapshot.fetchedAt)}, ${nbaTime(snapshot.fetchedAt)} MYT` : 'Standings unavailable'}</span><button className="football-button" type="button" disabled={loading || now < retryAt} onClick={() => void refresh(true)}>Refresh standings</button></div>
    {error || snapshot?.warning ? <p className="football-notice" role="status">{error ?? snapshot?.warning}{snapshot ? ' Showing the last validated table with its original timestamp.' : ''}</p> : null}
    {snapshot ? <><p className="nba-context">{snapshot.season} · {view === 'cup' ? 'NBA Cup group play' : 'Regular season'}{cupNotStarted ? ' · No group games reported yet.' : ''}</p><div className="nba-standings-groups">{snapshot.groups.map(group => <NbaStandingsTable key={`${group.conference ?? ''}-${group.name}`} group={group} view={view} sort={sort} onSort={changeSort} />)}</div><details className="nba-standings-glossary"><summary>Statistics glossary</summary><dl>{columns.map(column => <div key={column.key}><dt>{column.label}</dt><dd>{column.description}</dd></div>)}</dl></details><p className="nba-context">Default table order and statistics are provided by ESPN. A dash means the statistic was not reported. {view === 'cup' ? 'Cup totals include group games only.' : 'Records reflect regular-season games.'}{view === 'conference' ? ' Lines mark current positions 6 and 10, not qualification.' : ''}</p></> : <p className="nba-empty">{loading ? <LoadingLabel>Loading standings</LoadingLabel> : 'Standings are unavailable. Try Refresh standings.'}</p>}
  </>;
}
function NbaStandingsPanel({ season }: { season?: string }) {
  const [view, setView] = useState<NbaStandingsView>('conference');
  return <div className="nba-standings-panel"><div className="nba-standings-switch" role="group" aria-label="Standings view">{(['league', 'conference', 'division', 'cup'] as const).map(option => <button type="button" key={option} className="football-button" aria-pressed={view === option} onClick={() => setView(option)}>{option === 'cup' ? 'NBA Cup' : option[0].toUpperCase() + option.slice(1)}</button>)}</div><NbaStandingsContent key={`${view}-${season ?? ''}`} view={view} season={season} /></div>;
}
export function NbaStandings({ season }: { season?: string }) {
  return <section className="nba-section nba-standings-section" aria-labelledby="nba-standings-title"><div className="football-section-heading"><h2 id="nba-standings-title">NBA standings{season ? <span className="nba-schedule-season">{season}</span> : null}</h2></div><div id="nba-standings-panel"><NbaStandingsPanel season={season} /></div></section>;
}
