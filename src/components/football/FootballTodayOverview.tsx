import { LoadingLabel } from '../common/LoadingIndicator';
import type { FootballCompetitionData, FootballMatch } from '../../types/football';
import { footballFriendlyDate, footballFreshnessWarning, footballMatchIsStale } from '../../utils/football';
import { MatchRow } from './FootballCommon';

export function FootballTodayOverview({ today, highlights, next, nextLabel, data, now, loading, available, favoriteTeamIds, onToday, onOpen }: {
  today: FootballMatch[]; highlights: FootballMatch[]; next?: FootballMatch; nextLabel: string; data: Map<string, FootballCompetitionData>; now: number; loading: boolean; available: boolean;
  onToday: () => void; onOpen: (match: FootballMatch) => void;
  favoriteTeamIds: ReadonlySet<string>;
}) {
  const live = today.filter(match => match.state === 'in' && !footballMatchIsStale(data.get(match.competition), now, match));
  const unverified = today.filter(match => footballMatchIsStale(data.get(match.competition), now, match));
  const scheduled = today.filter(match => match.state === 'pre' && Date.parse(match.date) >= now);
  const results = today.filter(match => match.state === 'post');
  const coverageMissing = !available || [...data.values()].some(item => !item.fetchedAt || item.error);
  const nextWarning = next ? footballFreshnessWarning(data.get(next.competition), now, next) : undefined;
  const hasFavorite = (match: FootballMatch) => favoriteTeamIds.has(match.home.id ?? '') || favoriteTeamIds.has(match.away.id ?? '');
  const noFavoriteToday = favoriteTeamIds.size > 0 && !today.some(hasFavorite);
  const combinedSummary = noFavoriteToday && !live.length && !coverageMissing && !unverified.some(match => match.state === 'in');
  return <section className="football-today football-panel" aria-labelledby="football-today-title">
    <div className="football-section-heading"><h2 id="football-today-title">Today's matches</h2></div>
    {!available ? <p className="football-context">{loading ? <LoadingLabel>Checking today’s schedules…</LoadingLabel> : 'Today’s schedules are unavailable. Refresh to try again.'}</p> : <>
      {noFavoriteToday && !combinedSummary ? <p className="football-today-subtitle">{coverageMissing ? 'None of your teams are listed today in the available schedules.' : 'None of your teams play today'}</p> : null}
      <p className="football-today-summary">{combinedSummary ? 'No live matches, and none of your teams play today. ' : live.length ? `${live.length} ${live.length === 1 ? 'match' : 'matches'} live right now. ` : unverified.some(match => match.state === 'in') ? 'No matches confirmed live right now. ' : 'No matches live right now. '}{scheduled.length ? `${scheduled.length} still to start.` : ''}</p>
      {unverified.length ? <p className="football-context">Some match updates are old or need checking. Refresh to check them.</p> : coverageMissing ? <p className="football-context">Some leagues could not be checked. There may be more matches today.</p> : null}
      {highlights.length ? <div className="football-match-grid football-today-highlights">{highlights.map(match => <MatchRow key={match.id} match={match} data={data.get(match.competition)} now={now} onOpen={onOpen} favoriteTeamIds={favoriteTeamIds} />)}</div> : null}
      <p className="football-today-results">{results.length} {results.length === 1 ? 'match' : 'matches'} finished today.</p>
      <div className="football-today-actions">{today.length ? <><span className="football-preview-note">Showing {highlights.length} of {today.length}</span><button type="button" className="football-button" onClick={onToday}>See all {today.length} {today.length === 1 ? 'match' : 'matches'} →</button></> : <span className="football-context">{coverageMissing ? 'No matches found in the available schedules.' : 'No matches listed for today.'}</span>}{!today.length && next ? <button type="button" className="football-next-link" onClick={() => onOpen(next)}><span>{nextLabel}</span><strong>{next.home.name} vs {next.away.name}</strong><span>{footballFriendlyDate(next.date, now, next.timeConfirmed)}{!next.timeConfirmed ? ' · Time not set' : ''}{nextWarning ? ` · ${nextWarning}` : ''}</span></button> : null}</div>
    </>}
  </section>;
}
