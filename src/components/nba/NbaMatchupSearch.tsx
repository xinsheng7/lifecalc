import { useNbaTeams } from '../../hooks/useNbaTeams';
import { useState } from 'react';
import { useNbaScores } from '../../hooks/useNbaScores';
import { nbaDate, nbaIsStale, nbaMytDay, nbaTime } from '../../utils/nba';
import { LoadingLabel } from '../common/LoadingIndicator';
import { FootballDialog } from '../football/FootballCommon';
import { NbaGameOverview } from './NbaGameOverview';
import { NbaScheduleTable } from './NbaScheduleTable';
import type { NbaGame } from '../../types/nba';

export function findNbaMatchups(games: NbaGame[], teamId: string, query: string, now: number): NbaGame[] {
  const clean = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const search = clean(query);
  if (search.length < 2) return [];
  return games.filter(game => {
    const opponent = game.home.id === teamId ? game.away : game.away.id === teamId ? game.home : undefined;
    if (!opponent || ![opponent.name, opponent.abbreviation].some(value => clean(value).includes(search))) return false;
    if (game.state === 'post') return false;
    if (game.state === 'in') return true;
    return game.timeConfirmed ? Date.parse(game.date) > now : nbaMytDay(game.date) >= nbaMytDay(now);
  }).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function MatchupSearchContent({ initialTeam }: { initialTeam?: string }) {
  const {teams}=useNbaTeams();
  const [teamId, setTeamId] = useState(initialTeam ?? teams[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>();
  const { snapshot, loading, error, now, refresh, retryAt } = useNbaScores(true);
  const matches = snapshot ? findNbaMatchups(snapshot.games, teamId, query, now) : [];
  const selected = snapshot?.games.find(game => game.id === selectedId);
  const stale = snapshot && (nbaIsStale(snapshot, now) || !!error || !!snapshot.warning);
  const notice = error ?? snapshot?.warning;
  const fallbackNote = notice && /schedule/i.test(notice) ? undefined : snapshot ? 'Showing the last validated season schedule.' : 'Try again when ESPN is available.';
  return <div className="nba-matchup-search">
    <p className="nba-context">Search published matchups for the current ESPN season. Times are in MYT (UTC+8).</p>
    <div className="nba-matchup-fields">
      <div><label htmlFor="nba-matchup-team">My team</label><select id="nba-matchup-team" value={teamId} onChange={event => setTeamId(event.target.value)}>{!teams.length&&<option value="">No followed teams</option>}{teams.map(team => <option value={team.id} key={team.id}>{team.name}</option>)}</select></div>
      <div><label htmlFor="nba-matchup-opponent">Opponent</label><input id="nba-matchup-opponent" type="search" value={query} maxLength={80} onChange={event => setQuery(event.target.value)} placeholder="Team name or abbreviation" /></div>
    </div>
    <div className="nba-matchup-status" aria-live="polite">
      {snapshot ? <span>{snapshot.seasonInfo?.name ?? 'Current season'} · ESPN · Updated {nbaDate(snapshot.fetchedAt)}, {nbaTime(snapshot.fetchedAt)} MYT{stale ? ' · Refresh due' : snapshot.cached ? ' · Cached' : ''}</span> : loading ? <LoadingLabel>Loading the full season</LoadingLabel> : <span>Season schedule unavailable.</span>}
    </div>
    {notice ? <div className="nba-matchup-notice" role="status"><div className="nba-matchup-notice-copy"><strong>{notice}</strong>{fallbackNote ? <span>{fallbackNote}</span> : null}</div><button type="button" className="football-button nba-matchup-retry" disabled={loading || retryAt > now} onClick={() => void refresh(true)}>Retry</button></div> : null}
    {snapshot && query.trim().length >= 2 ? matches.length ? <><p className="nba-context" role="status">{matches.length} upcoming or live {matches.length === 1 ? 'matchup' : 'matchups'} found.</p><NbaScheduleTable games={matches} snapshot={snapshot} now={now} teamId={teamId} onOpen={setSelectedId} /></> : <p className="nba-empty" role="status">No upcoming matchup found for this search in the published season. ESPN may not have announced future games yet.</p> : query.trim().length < 2 ? <p className="nba-context">Enter at least 2 letters, such as Warriors or GSW.</p> : null}
    {selected && snapshot ? <NbaGameOverview key={selected.id} game={selected} snapshot={snapshot} now={now} onClose={() => setSelectedId(undefined)} /> : null}
  </div>;
}

export function NbaMatchupSearch({ teamId }: { teamId?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="nba-matchup-trigger" aria-haspopup="dialog" onClick={() => setOpen(true)}>Find a matchup <span aria-hidden="true">↗</span></button>
    {open ? <FootballDialog title="Find a matchup" titleId="nba-matchup-dialog-title" className="nba-dialog nba-matchup-dialog" onClose={() => setOpen(false)}><MatchupSearchContent key={teamId ?? 'all'} initialTeam={teamId} /></FootballDialog> : null}
  </>;
}
