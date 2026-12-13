import { FootballLogo } from '../football/FootballCommon';
import { NbaCupBadge } from './NbaCupBadge';
import { NBA_FAVORITE_TEAM_ID } from '../../data/nbaTeams';
import { NBA_TEAM_DIRECTORY as NBA_TEAMS } from '../../data/nbaTeamDirectory';
import type { NbaGame, NbaSnapshot, NbaTeam } from '../../types/nba';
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
  const scored = game.home.score !== undefined && game.away.score !== undefined;
  const final = game.state === 'post' && scored;
  const awayWon = final && game.away.score! > game.home.score!;
  const homeWon = final && game.home.score! > game.away.score!;
  const status = nbaGameStatus(game, snapshot, now);
  const followed = [game.away, game.home].find(team => team.id === teamId);
  const result = final && followed ? (followed.id === game.away.id ? awayWon : homeWon) ? 'WIN' : awayWon || homeWon ? 'LOSS' : 'TIE' : undefined;
  const side = (team: NbaTeam, location: 'away' | 'home') => {
    const winner = location === 'away' ? awayWon : homeWon;
    const compact = NBA_TEAMS.find(item => item.id === team.id)?.shortName ?? team.abbreviation;
    return <span className={`nba-today-team nba-result-team-${location === 'away' ? 'left' : 'right'}${winner ? ' nba-result-winner' : ''}`} data-team-id={team.id}>
      <FootballLogo src={team.logo} name={team.abbreviation} />
      <strong className="nba-today-team-name" title={team.name}>{compact}</strong>
      <small>{location === 'away' ? 'Away' : 'Home'}</small>
      <span aria-hidden="true" />
    </span>;
  };
  return <div className={`nba-today-result${live ? ' nba-game-live' : ''}${favorite ? ' nba-result-favorite' : ''}`}>
    <button type="button" className="nba-result-open nba-result-today" onClick={() => onOpen(game.id)} aria-label={`Open ${game.away.name} at ${game.home.name}`} aria-description={`${status}${result && followed ? ` · ${followed.name}: ${result}` : ''}${game.nbaCup ? `, ${game.nbaCup}` : ''}`}>
      <span className="nba-game-meta"><span className="nba-today-status-group"><span className={live ? 'nba-result-status nba-live-label' : 'nba-result-status'} title={status}>{status}</span>{result && followed ? <span className="nba-result-label" data-result={result} aria-label={`${followed.name}: ${result}`}>{result}</span> : null}</span><span className="nba-today-tag-group">{game.nbaCup ? <NbaCupBadge label={game.nbaCup} /> : null}<span className="nba-today-tag-label">{favorite ? '★ 76ers' : 'NBA'}</span></span></span>
      <span className="nba-result-board nba-today-board">
        {side(game.away, 'away')}
        {game.state === 'in' || game.state === 'post' ? <span className="nba-result-score" aria-label={`${game.away.abbreviation} ${game.away.score ?? 'not reported'}, ${game.home.abbreviation} ${game.home.score ?? 'not reported'}`}><strong className={homeWon ? 'nba-score-loser' : undefined}>{game.away.score ?? '—'}</strong><span>–</span><strong className={awayWon ? 'nba-score-loser' : undefined}>{game.home.score ?? '—'}</strong></span> : <span className="nba-result-score nba-result-versus" aria-label="versus">VS</span>}
        {side(game.home, 'home')}
      </span>
      <span className="nba-game-footer"><time dateTime={game.date} title={nbaDate(game.date)}>{nbaDayLabel(game.date, now)} · {game.timeConfirmed ? `${nbaTime(game.date)} MYT` : 'Time TBC'}</time><span aria-hidden="true">↗</span></span>
    </button>
  </div>;
}
