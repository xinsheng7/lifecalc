import { FootballLogo } from '../football/FootballCommon';
import { NbaResultSummary } from './NbaResultsList';
import { NBA_FAVORITE_TEAM_ID } from '../../data/nbaTeams';
import type { NbaGame, NbaSnapshot } from '../../types/nba';
import { nbaDate, nbaDayLabel, nbaGameStatus, nbaIsStale, nbaTime } from '../../utils/nba';

export function NbaGameTeams({ game }: { game: NbaGame }) {
  return <div className="nba-game-teams">{(['home', 'away'] as const).map(side => {
    const team = game[side];
    const opponent = game[side === 'home' ? 'away' : 'home'];
    const losingScore = game.state === 'post' && team.score !== undefined && opponent.score !== undefined && team.score < opponent.score;
    return <div className={`nba-game-team${game.state === 'post' && team.winner ? ' nba-winner' : ''}`} key={side}>
      <FootballLogo src={team.logo} name={team.abbreviation} />
      <span className="nba-team-name">{team.name}<small>{side === 'home' ? 'Home' : 'Away'}</small></span>
      {team.score !== undefined && ['in', 'post'].includes(game.state) ? <strong className={`nba-score${losingScore ? ' nba-score-loser' : ''}`}>{team.score}</strong> : null}
    </div>;
  })}</div>;
}

export function NbaGameCard({ game, snapshot, now, onOpen, teamId }: { game: NbaGame; snapshot: NbaSnapshot; now: number; onOpen: (id: string) => void; teamId?: string }) {
  const live = game.state === 'in' && !nbaIsStale(snapshot, now);
  const favorite = game.home.id === NBA_FAVORITE_TEAM_ID || game.away.id === NBA_FAVORITE_TEAM_ID;
  if (game.state === 'post') return <div className={`nba-today-result${favorite ? ' nba-result-favorite' : ''}`}><NbaResultSummary game={game} teamId={teamId} onOpen={onOpen} today={{ snapshot, now }} /></div>;
  return <button type="button" className={`nba-game-card${live ? ' nba-game-live' : ''}${favorite ? ' nba-game-favorite' : ''}`} onClick={() => onOpen(game.id)} aria-label={`Open ${game.away.name} at ${game.home.name}`}>
    <span className="nba-game-meta"><span className={live ? 'nba-live-label' : ''}>{nbaGameStatus(game, snapshot, now)}</span><span>{favorite ? '★ 76ers' : 'NBA'}</span></span>
    <NbaGameTeams game={game} />
    <span className="nba-game-footer"><time dateTime={game.date} title={nbaDate(game.date)}>{nbaDayLabel(game.date, now)} · {game.timeConfirmed ? `${nbaTime(game.date)} MYT` : 'Time TBC'}</time><span aria-hidden="true">↗</span></span>
  </button>;
}
