import { useState } from 'react';
import type { Dispatch, MouseEvent, SetStateAction } from 'react';
import { SortablePlayerRow } from './SortablePlayer';
import { ScrollRegion } from '../common/ScrollRegion';
import { InfoTooltip } from '../common/InfoTooltip';
import { sortNbaPlayers } from '../../utils/nbaPlayerSort';
import { nbaRecentMatchup, nbaRecentPointsLabel, nbaTeamResult } from '../../utils/nbaRecentGames';
import type { NbaPlayerSort, NbaPlayerStat } from '../../utils/nbaPlayerSort';
import type { NbaPlayer, NbaPlayerIdentity, NbaRecentGame } from '../../types/nbaPlayers';
import type { NbaRecentState } from '../../hooks/useNbaRecentGames';

const columns: { key: NbaPlayerStat; label: string; description: string }[] = [
  { key: 'games', label: 'GP', description: 'Games played' },
  { key: 'points', label: 'PPG', description: 'Points per game' },
  { key: 'rebounds', label: 'RPG', description: 'Rebounds per game' },
  { key: 'assists', label: 'APG', description: 'Assists per game' },
  { key: 'fieldGoalPct', label: 'FG%', description: 'Field goal percentage' },
  { key: 'threePointPct', label: '3P%', description: 'Three-point percentage' },
];

function ListAvatar({ player, name, id }: { player?: NbaPlayer; name: string; id: string }) {
  const [failed, setFailed] = useState(false);
  const initials = name.split(/\s+/).map(part => part[0]).slice(0, 2).join('');
  return <span className="nba-player-list-avatar" style={{ viewTransitionName: `nba-player-${id}` }} aria-hidden="true">{player?.photo && !failed ? <img src={player.photo} alt="" loading="lazy" onError={() => setFailed(true)} /> : initials}</span>;
}

function showOverflowTitle(event: MouseEvent<HTMLElement>) {
  const element = event.currentTarget;
  element.title = element.scrollWidth > element.clientWidth ? element.textContent ?? '' : '';
}

function recentCard(game: NbaRecentGame, name: string) {
  const matchup = nbaRecentMatchup(game);
  const outcome = nbaTeamResult(game.score, game.result);
  const date = Number.isFinite(Date.parse(game.date)) ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(game.date)) : 'Date unavailable';
  const played = game.status === 'played' && typeof game.points === 'number' && Number.isFinite(game.points);
  const points = nbaRecentPointsLabel(game);
  const resultWord = outcome === 'W' ? 'win' : outcome === 'L' ? 'loss' : undefined;
  const label = [name, matchup, resultWord, played ? `${game.points} points` : game.status === 'dnp' ? 'Did not play' : 'Player game record unavailable', game.score, date].filter(Boolean).join(', ');
  return { matchup, outcome, date, played, points, label };
}

function RecentGames({ state, name, onRetry }: { state?: NbaRecentState; name: string; onRetry: () => void }) {
  const games = state?.data?.games ?? [];
  const slots = [...games.slice(-5).reverse(), ...Array.from({ length: Math.max(0, 5 - games.length) }, () => undefined)];
  return <div className="nba-recent-games-wrap"><div className="nba-recent-games" role="group" aria-label={`${name}: last five current-team regular-season games, newest on the left, oldest on the right`}>
    {slots.map((game, index) => {
      if (!game) return <span key={`empty-${index}`} className="nba-recent-empty" aria-label={state?.loading ? 'Loading recent games' : state?.error ? 'Recent games unavailable' : 'No game in this slot yet'}>—</span>;
      const card = recentCard(game, name);
      return <InfoTooltip key={game.id} className={`nba-recent-tile${!card.played ? ' nba-recent-no-points' : ''}${card.outcome === 'W' ? ' nba-recent-win' : card.outcome === 'L' ? ' nba-recent-loss' : ' nba-recent-neutral'}`} prefer="side" label={card.label} trigger={card.played ? game.points : game.status === 'dnp' ? 'DNP' : '—'} explanation={
        <span className="nba-recent-tip">
          <span className="nba-recent-tip-row"><strong>{card.matchup}</strong>{card.outcome ? <span className="nba-recent-tip-result" data-result={card.outcome}>{card.outcome === 'W' ? 'WIN' : 'LOSS'}</span> : null}</span>
          <span className="nba-recent-tip-meta">{card.date} · Final</span>
          <span className="nba-recent-tip-row"><span className="nba-recent-tip-pts">{card.points}</span>{game.score ? <span>{game.score}</span> : null}</span>
        </span>
      } />;
    })}
  </div>{state?.error || state?.data?.warning ? <button type="button" className="nba-recent-retry" onClick={onRetry} disabled={state.loading}>{state.cached && state.data ? 'Saved games · retry' : 'Games unavailable · retry'}</button> : null}</div>;
}

export function NbaPlayerList({ favorites, players, failed, loading, allCached, mixedSeasons, sort, setSort, onRetry, recentGames, onRetryRecent }: { sort?: NbaPlayerSort; setSort: Dispatch<SetStateAction<NbaPlayerSort | undefined>>; favorites: NbaPlayerIdentity[]; players: Record<string, NbaPlayer>; failed: string[]; loading: boolean; allCached: boolean; mixedSeasons: boolean; onRetry: () => void; recentGames: Record<string, NbaRecentState>; onRetryRecent: () => void }) {
  const rows = sortNbaPlayers(favorites, players, sort);
  const available = favorites.flatMap(({ id }) => players[id] ? [players[id]] : []);
  const dates = available.map(player => Date.parse(player.fetchedAt)).filter(Number.isFinite);
  const oldest = dates.length ? new Date(Math.min(...dates)) : undefined;
  const games = available.flatMap(player => !player.seasonStatsUnavailable && player.games && /^\d+$/.test(player.games) && Number(player.games) > 0 ? [Number(player.games)] : []);
  const smallSampleCount = games.filter(count => count < 10).length;
  const showSmallSampleNotice = smallSampleCount > games.length / 2;
  const leaders = Object.fromEntries(columns.filter(({ key }) => key !== 'games' && key !== 'minutes').map(({ key }) => {
    const values = available.flatMap(player => !player.seasonStatsUnavailable && player[key] && /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(player[key]!) ? [Number(player[key])] : []);
    return [key, !mixedSeasons && values.length > 1 && Math.max(...values) > Math.min(...values) ? Math.max(...values) : undefined];
  }));
  const changeSort = (key: NbaPlayerSort['key']) => setSort(current => ({ key, direction: current?.key === key ? current.direction === 'asc' ? 'desc' : 'asc' : key === 'player' ? 'asc' : 'desc' }));
  const header = (key: NbaPlayerSort['key'], label: string, description: string) => <th key={key} data-stat={key} scope="col" aria-sort={sort?.key === key ? sort.direction === 'asc' ? 'ascending' : 'descending' : undefined} data-sorted={sort?.key === key || undefined}><button type="button" onClick={() => changeSort(key)} aria-label={`Sort by ${description}`} title={`${description}${key === 'games' ? ' / current team games completed when available' : ''} · Click to sort ${sort?.key === key && sort.direction === 'desc' ? 'ascending' : key === 'player' && sort?.key !== key ? 'ascending' : 'descending'}`}><span className="nba-player-sort-label">{label}<span className="nba-player-sort-arrow" aria-hidden="true">{sort?.key === key ? sort.direction === 'asc' ? '↑' : '↓' : '↕'}</span></span></button></th>;
  return <div className="nba-player-list">
    <p className="nba-player-hidden-stats-note">More statistics are available beside each player’s name.</p>
    <div className="nba-player-list-info">
      <div className="nba-player-list-meta">
        {allCached ? <span className="nba-players-cache-badge" title="Showing saved ESPN player statistics">Cached</span> : null}
        <span className="nba-player-update-chip" title={oldest ? `Oldest available player data: ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeStyle: 'long', timeZone: 'Asia/Kuala_Lumpur' }).format(oldest)} (Malaysia time)` : undefined}>
          {oldest ? `Oldest update · ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }).format(oldest)} MYT` : 'Waiting for player data'}
        </span>
      </div>
      <div className="nba-player-list-meta-actions">
        {showSmallSampleNotice ? <span className="nba-player-sample-notice">Most players: &lt; 10 GP; volatile</span> : smallSampleCount ? <span className="nba-player-sample-notice">* &lt; 10 GP; volatile</span> : null}
        <span className="nba-player-list-legend">
          <span className="nba-player-legend-dot" aria-hidden="true" />
          <span>Highest among shown players</span>
          <InfoTooltip label="About player statistics and ordering" explanation="When performance values differ, the highest shown values are highlighted in orange, including ties. Values from different seasons are not compared; percentages have no minimum-attempt qualification. Drag the handle in Custom Order to rearrange players. Selecting a column sorts the table and disables dragging until you restore the saved order." />
        </span>
        {sort ? <button type="button" className="football-button" onClick={() => setSort(undefined)}>Restore saved order</button> : null}
      </div>
    </div>
    <ScrollRegion label="Player statistics table" className="nba-player-list-scroll" shellClassName="nba-player-list-shell" scrollbar="subtle" cueLabels={{ back: 'Previous statistics', forward: 'More statistics' }}>
      <table className="nba-player-list-table" aria-label="NBA player regular season statistics">
        <colgroup><col className="nba-player-list-player-column" />{columns.map(column => <col key={column.key} data-stat={column.key} className={column.key === 'games' ? 'nba-player-list-games-column' : 'nba-player-list-stat-column'} />)}<col data-stat="recent" className="nba-player-list-recent-column" /></colgroup>
        <thead><tr>{header('player', 'Player', 'player name')}{columns.map(column => header(column.key, column.label, column.description))}<th data-stat="recent" scope="col" className="nba-recent-heading"><span className="nba-recent-heading-main">Last 5 PTS<InfoTooltip label="About Last 5 PTS" explanation="Last five completed regular-season games for this player's current team, not their last five appearances. Newest is on the left, oldest on the right. Green means a team win and red means a team loss, including when the player did not play. Gray means the team result is unknown or the slot is empty. A dash indicates a missing player record or an empty slot. DNP means the player did not play. A missing record does not confirm they sat. WIN or LOSS is the team's result from the game score, not from the player's points." /></span><span className="nba-recent-heading-dir" aria-hidden="true">← Newest</span></th></tr></thead>
        <tbody>{rows.map(favorite => {
          const player = players[favorite.id], error = failed.includes(favorite.id);
          const details = [player?.teamAbbreviation || player?.team, player?.jersey !== undefined ? `#${player.jersey}` : undefined, player?.position, mixedSeasons ? player?.season : undefined, !allCached && (player?.cached || error && !!player) ? 'Cached' : undefined].filter(Boolean).join(' · ');
          return <SortablePlayerRow key={favorite.id} id={favorite.id} name={favorite.name} disabled={!!sort}>{handle => <>
            <th scope="row" data-sorted={sort?.key === 'player' || undefined}><div className="nba-player-list-identity">{handle}<ListAvatar key={player?.photo ?? favorite.id} id={favorite.id} player={player} name={favorite.name} /><div><div className="nba-player-name-with-stats"><strong onMouseEnter={showOverflowTitle}>{favorite.name}</strong><InfoTooltip className="nba-player-full-stats-help" label={`${favorite.name} full statistics`} trigger={<span aria-hidden="true">ⓘ</span>} explanation={<span className="nba-player-full-stats"><strong>{favorite.name} · {player?.season??'Season not reported'}</strong>{columns.map(column=><span key={column.key}>{column.description}: {player?.seasonStatsUnavailable?'Not reported':player?.[column.key]??'Not reported'}</span>)}{recentGames[favorite.id]?.data?.games.length?<><strong>Last five current-team games</strong>{recentGames[favorite.id].data!.games.slice(-5).reverse().map(game=>{const card=recentCard(game,favorite.name);return <span key={game.id}>{card.matchup} · {card.date} · {card.points}{card.outcome?' · '+card.outcome:''}{game.score?' · '+game.score:''}</span>;})}</>:<span>Recent game details are unavailable.</span>}</span>}/></div><span className="nba-player-list-details" title={player?.team ? [player.team, player.jersey !== undefined ? `#${player.jersey}` : undefined, player.position].filter(Boolean).join(' · ') : undefined}>{player?.teamLogo ? <img className="nba-player-team-logo" src={player.teamLogo} alt="" aria-hidden="true" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} /> : null}{player ? details || 'Team and position not reported' : loading && !error ? 'Loading ESPN stats…' : 'Stats unavailable'}</span>{error || player?.warning ? <span className="nba-player-list-error">{player ? 'Refresh failed · saved stats' : 'Could not load stats'} <button type="button" onClick={onRetry} disabled={loading}>Retry</button></span> : null}</div><a className="nba-player-list-link" href={`https://www.espn.com/nba/player/stats/_/id/${favorite.id}`} target="_blank" rel="noreferrer" aria-label={`${favorite.name} stats on ESPN (opens in a new tab)`} title={player ? `View on ESPN · Updated ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(player.fetchedAt))} MYT` : 'View on ESPN'}>↗</a></div></th>
            {columns.map(column => { const value = player?.seasonStatsUnavailable ? undefined : player?.[column.key]; const highest = value !== undefined && leaders[column.key] !== undefined && Number(value) === leaders[column.key]; const smallSample = column.key === 'games' && !showSmallSampleNotice && value !== undefined && Number(value) > 0 && Number(value) < 10; const waiting = loading && !player && !error; const teamTotal = column.key === 'games' && value !== undefined ? player?.teamGames : undefined; const label = teamTotal !== undefined ? `${value} games played out of ${teamTotal} completed team games` : value; return <td key={column.key} data-stat={column.key} aria-label={waiting ? 'Loading stats' : value === undefined ? 'Not reported' : `${label}${smallSample ? ', fewer than 10 games' : ''}`} title={teamTotal !== undefined ? label : undefined} data-sorted={sort?.key === column.key || undefined} data-leader={highest || undefined}><span className="nba-player-stat-value">{value === undefined ? '—' : teamTotal !== undefined ? `${value} / ${teamTotal}` : value}{smallSample ? <span className="nba-player-sample-mark" title="Fewer than 10 games played">*</span> : null}</span></td>; })}
            <td data-stat="recent" className="nba-recent-cell"><RecentGames state={recentGames[favorite.id]} name={favorite.name} onRetry={onRetryRecent} /></td>
          </>}</SortablePlayerRow>;
        })}</tbody>
      </table>
    </ScrollRegion>
  </div>;
}
