import { FootballLogo } from '../football/FootballCommon';
import { NBA_FAVORITE_TEAM_ID } from '../../data/nbaTeams';
import type { NbaGame, NbaSnapshot } from '../../types/nba';
import { nbaDate, nbaGameStatus, nbaScheduleGroup, nbaTime } from '../../utils/nba';

export function NbaScheduleTable({ games, snapshot, now, teamId, onOpen }: { games: NbaGame[]; snapshot: NbaSnapshot; now: number; teamId?: string; onOpen: (id: string) => void }) {
  if (!games.length) return null;
  const groups: { label: string; games: NbaGame[] }[] = [];
  for (const game of games) {
    const label = nbaScheduleGroup(game), previous = groups.at(-1);
    if (previous?.label === label) previous.games.push(game);
    else groups.push({ label, games: [game] });
  }
  return <div className="nba-schedule-table-shell">
    <table className="nba-schedule-table" aria-label="Game schedule in Malaysia time" role="table">
      <colgroup><col className="nba-col-date" /><col className="nba-col-matchup" /><col className="nba-col-outcome" /></colgroup>
      <thead><tr role="row"><th scope="col" role="columnheader">Date</th><th scope="col" role="columnheader">{teamId ? 'Opponent' : 'Matchup'}</th><th scope="col" role="columnheader">Time (MYT)</th></tr></thead>
      {groups.map((group, index) => <tbody key={`${group.label}-${index}`} aria-label={group.label}><tr className="nba-schedule-group" role="row"><th scope="rowgroup" colSpan={3}>{group.label}</th></tr>{group.games.map(game => {
        const team = [game.home, game.away].find(side => side.id === teamId);
        const opponent = team?.id === game.home.id ? game.away : game.home;
        const favorite = game.home.id === NBA_FAVORITE_TEAM_ID || game.away.id === NBA_FAVORITE_TEAM_ID;
        const status = nbaGameStatus(game, snapshot, now);
        return <tr key={game.id} role="row" className={`nba-schedule-row${favorite ? ' nba-schedule-row-favorite' : ''}`} onClick={event => { event.currentTarget.querySelector('button')?.focus({ preventScroll: true }); onOpen(game.id); }}>
          <td className="nba-schedule-date" data-label="Date" role="cell"><time dateTime={game.date}>{nbaDate(game.date)}</time></td>
          <td className="nba-schedule-matchup-cell" data-label={team ? 'Opponent' : 'Matchup'} role="cell">
            <button type="button" className="nba-schedule-open" aria-label={`Open ${game.away.name} at ${game.home.name}`} onClick={event => { event.stopPropagation(); onOpen(game.id); }}>
              {team ? <><span className="nba-schedule-location" aria-label={team.id === game.home.id ? 'Home game' : 'Away game'}>{team.id === game.home.id ? 'vs' : '@'}</span><FootballLogo src={opponent.logo} name={opponent.abbreviation} /><span>{opponent.name}</span></> : <span className="nba-schedule-matchup"><span><FootballLogo src={game.away.logo} name={game.away.abbreviation} />{game.away.name}</span><span className="nba-schedule-at">at</span><span><FootballLogo src={game.home.logo} name={game.home.abbreviation} />{game.home.name}</span></span>}
            </button>
          </td>
          <td className="nba-schedule-outcome" data-label="Time (MYT)" role="cell"><time dateTime={game.date}>{game.timeConfirmed ? nbaTime(game.date) : 'Time TBC'}</time>{game.state !== 'pre' || status !== 'Scheduled' ? <small>{status}</small> : null}</td>
        </tr>;
      })}</tbody>)}
    </table>
  </div>;
}
