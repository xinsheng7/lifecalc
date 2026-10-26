import { LoadingLabel } from '../common/LoadingIndicator';
import { useEffect, useState } from 'react';
import { footballCompetition } from '../../data/footballCompetitions';
import { FOOTBALL_DIRECTORY_KEY, isFootballTeamDirectory } from '../../state/footballFavorites';
import type { FootballClub, FootballMatch, FootballTeamDirectory } from '../../types/football';
import { footballFriendlyDate } from '../../utils/football';
import { FootballLogo } from './FootballCommon';
import { footballTeamStyle } from './FootballMotion';

const recentStarClicks = new Map<string, number>();
export function FootballStar({ selected, name, disabled, onClick }: { selected: boolean; name: string; disabled?: boolean; onClick: () => void }) {
  const [clicks, setClicks] = useState(() => Date.now() - (recentStarClicks.get(name) ?? 0) < 400 ? 1 : 0);
  return <button type="button" className="football-star" aria-pressed={selected} aria-label={`${selected ? 'Unfavorite' : 'Favorite'} ${name}`} title={`${selected ? 'Following' : 'Not following'} ${name}. Click to ${selected ? 'unfollow' : 'follow'}.`} disabled={disabled} onClick={() => {
    for (const [key, time] of recentStarClicks) if (Date.now() - time > 400) recentStarClicks.delete(key);
    recentStarClicks.set(name, Date.now());
    setClicks(value => value + 1); onClick();
  }}><span key={clicks} className={clicks ? 'football-star-feedback' : undefined} onAnimationEnd={() => recentStarClicks.delete(name)} aria-hidden="true">{selected ? '★' : '☆'}</span></button>;
}

export function MyFootballTeams({ teams, ready, nextMatches, now, loading, onManage, onOpen, onToggle }: {
  teams: FootballClub[]; ready: boolean; nextMatches: Map<string, FootballMatch>; now: number; loading: boolean;
  onManage: () => void; onOpen: (team: FootballClub) => void; onToggle: (team: FootballClub) => void;
}) {
  return <section className="football-my-teams" aria-labelledby="football-my-teams-title">
    <div className="football-section-heading"><h2 id="football-my-teams-title">My Teams</h2><button className="football-button" type="button" onClick={onManage} disabled={!ready}>Edit my teams</button></div>
    {!ready ? <p className="football-context"><LoadingLabel>Loading saved favorites…</LoadingLabel></p> : null}
    <div className="football-my-team-grid">{teams.map(team => {
      const next = nextMatches.get(team.id);
      const startsIn = next ? Date.parse(next.date) - now : undefined;
      const soon = !!next?.timeConfirmed && startsIn !== undefined && startsIn > 0 && startsIn <= 86_400_000;
      const opponent = next?.home.id === team.id ? next.away : next?.home;
      const tooltipId = `football-next-${team.id}`;
      return <article className="football-my-team" key={team.id} style={footballTeamStyle(team.id)}>
        <button type="button" className="football-my-team-open" onClick={() => onOpen(team)} aria-label={`Open ${team.name} fixtures`} aria-describedby={next ? tooltipId : undefined}>
          <span className="football-team-identity"><FootballLogo src={team.logo} name={team.name} /><span className="football-my-team-copy">
            <strong>{team.name}</strong>
            <span className="football-team-next">{next ? <><span className="football-team-next-label">Next:</span>{' '}<time className="football-team-next-time" dateTime={next.date} data-soon={soon || undefined}>{footballFriendlyDate(next.date, now, next.timeConfirmed)}</time></> : loading ? <LoadingLabel>Checking next match…</LoadingLabel> : 'Next match not listed'}</span>
          </span></span>
        </button><FootballStar name={team.name} selected disabled={!ready} onClick={() => onToggle(team)} />
        {next ? <span className="football-team-next-details" role="tooltip" id={tooltipId}>
          <strong className="football-team-next-opponent">vs {opponent?.name} · <span>{next.home.id === team.id ? 'Home match' : 'Away match'}</span></strong>
          <span className="football-team-next-league">{footballCompetition(next.competition)?.name.replace(/^(UEFA|FIFA) /, '')}{!next.timeConfirmed ? ' · Time not set' : ''}</span>
        </span> : null}
      </article>;
    })}</div>
    {!teams.length ? <p className="football-empty">No favorite teams yet. Use Edit my teams to find a club or national team.</p> : null}
  </section>;
}

function readTeamDirectory() {
  try { const value: unknown = JSON.parse(localStorage.getItem(FOOTBALL_DIRECTORY_KEY) ?? 'null'); return isFootballTeamDirectory(value) ? value : undefined; } catch { return undefined; }
}

function clubContext(team: FootballClub) {
  const regions = [...new Set(team.competitions.map(id => footballCompetition(id)?.region).filter(Boolean))];
  return [regions.join(' / '), team.competitions.map(id => footballCompetition(id)?.name).filter(Boolean).join(' · ')].filter(Boolean).join(' — ') || 'Supported schedule coverage not reported';
}

export function FootballTeamManager({ teams, knownTeams, onToggle, onMove }: { teams: FootballClub[]; knownTeams: FootballClub[]; onToggle: (team: FootballClub) => void; onMove: (id: string, direction: -1 | 1) => void }) {
  const [directory, setDirectory] = useState<FootballTeamDirectory | undefined>(readTeamDirectory);
  const [loading, setLoading] = useState(() => !directory || directory.stale || Date.now() - Date.parse(directory.fetchedAt) > 6 * 3600_000);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(20);
  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    void fetch('/api/football/teams', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]), cache: 'no-store' })
      .then(async response => { const value: unknown = await response.json(); if (!response.ok || !isFootballTeamDirectory(value)) throw new Error('Unavailable'); return value; })
      .then(value => { setDirectory(value); try { localStorage.setItem(FOOTBALL_DIRECTORY_KEY, JSON.stringify(value)); } catch { /* Optional directory cache. */ } })
      .catch(() => { if (!controller.signal.aborted) setError('Team search could not update. You can still search cached teams and current fixtures.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [loading]);
  const catalog = new Map<string, FootballClub>();
  for (const club of [...(directory?.teams ?? []), ...knownTeams, ...teams]) {
    const prior = catalog.get(club.id);
    catalog.set(club.id, { ...club, competitions: [...new Set([...(prior?.competitions ?? []), ...club.competitions])] });
  }
  const searchText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const matches = query.trim().length < 2 ? [] : [...catalog.values()].filter(team => searchText(team.name).includes(searchText(query.trim()))).sort((a, b) => a.name.localeCompare(b.name));
  return <div className="football-team-manager">
    <h3>Your favorite teams</h3><div className="football-team-management-list">{teams.map((team, index) => <div className="football-managed-team" key={team.id}><FootballLogo src={team.logo} name={team.name} /><strong>{team.name}</strong><div className="football-team-actions"><button type="button" className="football-button" aria-label={`Move ${team.name} up`} disabled={index === 0} onClick={() => onMove(team.id, -1)}>↑</button><button type="button" className="football-button" aria-label={`Move ${team.name} down`} disabled={index === teams.length - 1} onClick={() => onMove(team.id, 1)}>↓</button><FootballStar name={team.name} selected onClick={() => onToggle(team)} /></div></div>)}</div>
    {!teams.length ? <p>No favorite teams. Search below to add one.</p> : null}
    <label className="football-team-search-label" htmlFor="football-team-search">Find a team</label><input id="football-team-search" className="football-team-search" type="search" placeholder="Search teams, e.g. Madrid" value={query} onChange={event => { setQuery(event.target.value); setLimit(20); }} />
    <p className="football-context" role="status">{loading ? <LoadingLabel>Updating the team directory…</LoadingLabel> : query.trim().length < 2 ? 'Enter at least 2 letters. Search covers the ten supported competitions.' : `${matches.length} matching ${matches.length === 1 ? 'team' : 'teams'}.`}</p>
    {error ? <p className="football-notice">{error} <button type="button" className="football-button" onClick={() => { setError(''); setLoading(true); }}>Retry team search</button></p> : null}
    {directory?.stale ? <p className="football-context">Some competition directories are unavailable; results may be incomplete.</p> : null}
    {query.trim().length >= 2 && !loading && !matches.length ? <p>No matching teams in the available directory. Try another name; provider coverage can vary.</p> : null}
    <div className="football-team-search-results">{matches.slice(0, limit).map(team => <div className="football-search-team" key={team.id}><FootballLogo src={team.logo} name={team.name} /><div><strong>{team.name}</strong><small>{clubContext(team)}</small></div><FootballStar name={team.name} selected={teams.some(item => item.id === team.id)} onClick={() => onToggle(team)} /></div>)}</div>
    {matches.length > limit ? <button type="button" className="football-button" onClick={() => setLimit(value => value + 20)}>Show more teams</button> : null}
  </div>;
}
