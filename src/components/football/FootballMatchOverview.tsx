import { footballCompetition } from '../../data/footballCompetitions';
import type { FootballClub, FootballCompetitionData, FootballMatch } from '../../types/football';
import { footballDataDetails, footballFreshnessWarning, footballFriendlyDate, footballLateNight, footballMatchIsStale, footballMatchStatus, footballResult, footballResultSummary, footballTime, mytDay } from '../../utils/football';
import { FootballMatchTeams } from './FootballCommon';
import { FootballCountdown } from './FootballMotion';

export function FootballMatchOverview({ match, data, now, teamIds, knownTeams, ready, onToggleTeam, onCompetition }: {
  match: FootballMatch; data?: FootballCompetitionData; now: number; teamIds: ReadonlySet<string>;
  knownTeams: FootballClub[]; ready: boolean; onToggleTeam: (team: FootballClub) => void; onCompetition: () => void;
}) {
  const competition = footballCompetition(match.competition);
  const stale = footballMatchIsStale(data, now, match);
  const warning = footballFreshnessWarning(data, now, match);
  const result = footballResult(match, teamIds);
  const summary = footballResultSummary(match);
  const upcomingCountdown = !stale && match.state === 'pre' && match.timeConfirmed && Date.parse(match.date) > now;
  return <div className="football-match-overview">
    <div className="football-overview-heading">
      <div><strong>{competition?.name}</strong>{upcomingCountdown ? <FootballCountdown match={match} now={now} /> : <span className={match.state === 'in' && !stale ? 'football-status football-status-live' : 'football-status'}>{footballMatchStatus(match, stale, now)}</span>}</div>
      {competition ? <button type="button" className="football-button football-guide-button" onClick={onCompetition}>ⓘ What is {competition.name}?</button> : null}
    </div>
    <div className="football-detail-summary football-overview-score">
      <FootballMatchTeams match={match} favoriteTeamIds={teamIds} />
      {summary ? <div className="football-overview-result"><h3>{summary}</h3>{result?.tag ? <span className="football-result" data-result={result.tag}>{result.tag}{result.favoriteName ? ` · ${result.favoriteName}` : ''}</span> : null}</div> : null}
      {match.home.penalties !== undefined && match.away.penalties !== undefined ? <span>Penalties: {match.home.penalties}–{match.away.penalties}</span> : null}
    </div>
    <div className="football-overview-location">
      <span className="football-match-time"><time dateTime={match.date}>{footballFriendlyDate(match.date, now, match.timeConfirmed)}</time>{!match.timeConfirmed ? ' · Time not set' : ''}{footballLateNight(match) ? <span>· After midnight</span> : null}</span>
      {match.venue ? <span>{match.venue}</span> : null}
    </div>
    {match.note ? <p>{match.note}</p> : null}
    {warning ? <p className="football-context football-overview-warning">{warning === 'Stale' ? 'This update may be old. Refresh to check.' : warning === 'Unverified' ? 'This match update still needs checking.' : 'Match updates are unavailable. Refresh to try again.'}</p> : null}
    <div className="football-match-team-actions" role="group" aria-label="Follow teams">{[match.home, match.away].filter(team => !!team.id).map(team => {
      const club = knownTeams.find(item => item.id === team.id) ?? { id: team.id!, name: team.name, logo: team.logo, competitions: [match.competition] };
      const selected = teamIds.has(club.id);
      return <button key={club.id} type="button" className="football-button football-follow-button" aria-pressed={selected} aria-label={`${selected ? 'Unfollow' : 'Follow'} ${club.name}`} disabled={!ready} onClick={() => onToggleTeam(club)}><span aria-hidden="true">{selected ? '★' : '☆'}</span><span>{selected ? 'Following' : 'Follow'} {club.name}</span></button>;
    })}</div>
    {match.link ? <div className="football-overview-external"><a href={match.link} target="_blank" rel="noreferrer">See full stats on ESPN ↗</a><span>Opens ESPN in a new tab. You’ll leave this site.</span></div> : null}
    <p className="football-context">{data?.fetchedAt ? `Updated ${mytDay(data.fetchedAt) === mytDay(now) ? footballTime(data.fetchedAt) : footballFriendlyDate(data.fetchedAt, now)} · ESPN` : 'Source: ESPN'}</p>
    <details className="football-overview-data"><summary>About this data</summary><p>{footballDataDetails(data, now, match)}</p>{match.stage ? <p>Match stage: {match.stage}</p> : null}</details>
  </div>;
}
