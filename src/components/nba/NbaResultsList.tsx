import { useId, useState } from 'react';
import { FootballLogo } from '../football/FootballCommon';
import { NBA_FAVORITE_TEAM_ID, NBA_TEAMS } from '../../data/nbaTeams';
import type { NbaGame, NbaSnapshot, NbaTeam } from '../../types/nba';
import { nbaDate, nbaDayLabel, nbaGameStatus, nbaScheduleGroup, nbaSeasonLabel, nbaTime } from '../../utils/nba';

function ResultTeam({ team, side, position, winner, result }: { team: NbaTeam; side: 'home' | 'away'; position: 'left' | 'right'; winner: boolean; result?: 'WIN' | 'LOSS' | 'TIE' }) {
  const compact = NBA_TEAMS.find(followed => followed.id === team.id)?.shortName ?? team.abbreviation;
  return <span className={`nba-result-team nba-result-team-${position}${winner ? ' nba-result-winner' : ''}`} data-team-id={team.id}>
    <FootballLogo src={team.logo} name={team.abbreviation} />
    <span className="nba-result-team-copy"><span className="nba-result-team-heading"><strong title={team.name}><span className="nba-result-team-full">{team.name}</span><span className="nba-result-team-compact">{compact}</span></strong>{result ? <span className="nba-result-label" data-result={result} aria-label={`${team.name}: ${result}`} title={`${team.name}: ${result}`}>{result}</span> : null}</span><small>{side === 'home' ? 'Home' : 'Away'}</small></span>
  </span>;
}

export function NbaResultSummary({ game, teamId, onOpen, today }: { game: NbaGame; teamId?: string; onOpen: (id: string) => void; today?: { snapshot: NbaSnapshot; now: number } }) {
  const team = [game.home, game.away].find(side => side.id === teamId);
  const left = team ?? game.away, right = left.id === game.home.id ? game.away : game.home;
  const scored = left.score !== undefined && right.score !== undefined;
  const leftWin = scored && left.score! > right.score!, rightWin = scored && right.score! > left.score!;
  const result = team && scored ? leftWin ? 'WIN' : rightWin ? 'LOSS' : 'TIE' : undefined;
  const favorite = game.home.id === NBA_FAVORITE_TEAM_ID || game.away.id === NBA_FAVORITE_TEAM_ID;
  return <button className={`nba-result-open${today ? ' nba-result-today' : ''}`} type="button" aria-label={`Open ${game.away.name} at ${game.home.name}`} onClick={() => onOpen(game.id)}>
    {today ? <span className="nba-game-meta"><span className="nba-result-status">{nbaGameStatus(game, today.snapshot, today.now)}</span><span>{favorite ? '★ 76ers' : 'NBA'}</span></span> : <span className="nba-result-meta"><time dateTime={game.date} title={`${nbaDate(game.date)} · MYT`}>{nbaDate(game.date).replace(/,? \d{4}$/, '')}</time><span className="nba-result-status">{game.status}</span></span>}
    <span className="nba-result-board">
      <ResultTeam team={left} side={left.id === game.home.id ? 'home' : 'away'} position="left" winner={leftWin} result={result} />
      <span className="nba-result-score" aria-label={`${left.abbreviation} ${left.score ?? 'not reported'}, ${right.abbreviation} ${right.score ?? 'not reported'}`}><strong className={rightWin ? 'nba-score-loser' : undefined}>{left.score ?? '—'}</strong><span>–</span><strong className={leftWin ? 'nba-score-loser' : undefined}>{right.score ?? '—'}</strong></span>
      <ResultTeam team={right} side={right.id === game.home.id ? 'home' : 'away'} position="right" winner={rightWin} />
    </span>
    {today ? <span className="nba-game-footer"><time dateTime={game.date} title={nbaDate(game.date)}>{nbaDayLabel(game.date, today.now)} · {game.timeConfirmed ? `${nbaTime(game.date)} MYT` : 'Time TBC'}</time><span aria-hidden="true">↗</span></span> : null}
  </button>;
}

function ResultLeaders({ team, id }: { team: NbaTeam; id: string }) {
  return <dl className="nba-result-leaders" id={id} aria-label={`${team.name} player leaders`}>{([
    ['points', 'Points'], ['rebounds', 'Rebounds'], ['assists', 'Assists'],
  ] as const).map(([stat, label]) => {
    const players = team.leaders?.[stat] ?? [];
    return <div className="nba-result-stat" key={stat} data-label={`High ${stat}`}><dt>{label}{players.length > 1 ? ' · tied' : ''}</dt><dd>{players.length ? <><strong>{players[0].value}</strong><span>{players.map(player => <span key={player.id}>{player.name}</span>)}</span></> : <span className="nba-result-stat-missing">Not reported</span>}</dd></div>;
  })}</dl>;
}

function ResultCard({ game, teamId, onOpen }: { game: NbaGame; teamId?: string; onOpen: (id: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const leadersId = useId();
  const team = [game.home, game.away].find(side => side.id === teamId);
  const favorite = game.home.id === NBA_FAVORITE_TEAM_ID || game.away.id === NBA_FAVORITE_TEAM_ID;
  const recordLabel = `${nbaSeasonLabel(game.seasonType)} record at this game: ${team?.record ?? 'not reported'}`;
  return <li className={`nba-result-card${favorite ? ' nba-result-favorite' : ''}`}>
    <NbaResultSummary game={game} teamId={teamId} onOpen={onOpen} />
    {team ? <><div className="nba-result-actions"><span className="nba-result-record" title={recordLabel} aria-label={recordLabel}><strong>{team.record ?? '—'}</strong><span>W–L</span></span><button type="button" className="nba-result-expand" aria-expanded={expanded} aria-controls={leadersId} onClick={() => setExpanded(value => !value)}>{expanded ? 'Hide team leaders' : 'Team leaders'}<span className="nba-expand-chevron" aria-hidden="true">⌄</span></button></div>{expanded ? <ResultLeaders team={team} id={leadersId} /> : <div id={leadersId} hidden />}</> : null}
  </li>;
}

export function NbaResultsList({ games, teamId, onOpen }: { games: NbaGame[]; teamId?: string; onOpen: (id: string) => void }) {
  const groups: { label: string; games: NbaGame[] }[] = [];
  for (const game of games) {
    const label = nbaScheduleGroup(game), previous = groups.at(-1);
    if (previous?.label === label) previous.games.push(game);
    else groups.push({ label, games: [game] });
  }
  return <div className="nba-results-list">{groups.map((group, index) => {
    const first = group.games[0], phase = nbaSeasonLabel(first.seasonType);
    const month = group.label.slice(0, group.label.indexOf(' · '));
    return <section className="nba-results-group" aria-label={group.label} key={`${group.label}-${index}`}><div className="nba-results-group-heading"><h3>{month}</h3><span>{phase}</span></div><ul className="nba-result-cards" aria-label="Finished games in Malaysia time">{group.games.map(game => <ResultCard key={`${game.id}-${teamId ?? 'all'}`} game={game} teamId={teamId} onOpen={onOpen} />)}</ul></section>;
  })}</div>;
}
