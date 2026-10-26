import { FootballLogo } from '../football/FootballCommon';
import type { NbaGame, NbaLeaderStat } from '../../types/nba';

const nbaLeaderCategories: { stat: NbaLeaderStat; label: string }[] = [
  { stat: 'points', label: 'Points' },
  { stat: 'rebounds', label: 'Rebounds' },
  { stat: 'assists', label: 'Assists' },
];

export function NbaGameLeaders({ game }: { game: NbaGame }) {
  if (game.state !== 'post') return null;
  return <section className="nba-game-leaders" aria-labelledby="nba-game-leaders-title">
    <h3 id="nba-game-leaders-title">Team leaders</h3>
    <div className="nba-leader-teams">{(['home', 'away'] as const).map(side => {
      const team = game[side];
      return <section className="nba-leader-team" key={side} aria-label={`${team.name} player leaders`}>
        <h4><FootballLogo src={team.logo} name={team.abbreviation} /><span>{team.name}</span></h4>
        <dl>{nbaLeaderCategories.map(({ stat, label }) => {
          const players = team.leaders?.[stat] ?? [];
          return <div className="nba-leader-category" key={stat}><dt>{label}{players.length > 1 ? <span> · tied</span> : null}</dt><dd>{players.length ? players.map(player => <span className="nba-leader-player" key={player.id}><span>{player.name}</span><strong>{player.value}</strong></span>) : <span className="nba-leader-missing">Not reported</span>}</dd></div>;
        })}</dl>
      </section>;
    })}</div>
  </section>;
}
