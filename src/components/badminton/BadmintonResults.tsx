import { Fragment, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, Clock3 } from 'lucide-react';
import { InfoTooltip } from '../common/InfoTooltip';
import { LoadingLabel } from '../common/LoadingIndicator';
import type { BadmintonTournament } from '../../types/badminton';
import { BADMINTON_DISCIPLINES } from '../../types/badmintonResults';
import type { BadmintonMatch } from '../../types/badmintonResults';
import { useBadmintonResults } from '../../hooks/useBadmintonResults';
import { BADMINTON_RESULTS_REFRESH_MS, badmintonGameWinner, badmintonGamesWon, badmintonMatchDay, badmintonScheduleTime } from '../../utils/badmintonResults';
import { BadmintonNationality } from './BadmintonNationality';

const roundNames: Record<string, string> = { SF: 'Semifinal', QF: 'Quarterfinal', R16: 'Round of 16', R32: 'Round of 32', 'Qual. QF': 'Qualification', Final: 'Final' };
function MatchResult({ match }: { match: BadmintonMatch }) {
  const gamesWon = badmintonGamesWon(match);
  const gameWinners = match.games.map(badmintonGameWinner);
  const retiredSide = match.status === 'retired' && match.winner !== undefined ? match.winner === 0 ? 1 : 0 : undefined;
  const incomplete = match.games.flatMap((_, index) => gameWinners[index] === undefined ? [index + 1] : []);
  const sideOrder = match.winner === 1 ? [1, 0] as const : [0, 1] as const;
  return <article className="badminton-match badminton-result-match" aria-label={`${match.sides[0].names.join(' / ')} versus ${match.sides[1].names.join(' / ')}`}>
    <div className="badminton-match-heading"><span>{BADMINTON_DISCIPLINES[match.discipline]} · {roundNames[match.round] ?? match.round}</span>{match.status !== 'retired' ? <span>{match.status === 'walkover' ? 'Walkover' : 'Completed'}</span> : null}</div>
    {sideOrder.map(index => { const side = match.sides[index]; return <Fragment key={index}><div className={`badminton-match-side${match.winner === index ? ' badminton-match-winner' : ''}`}>
      <div className="badminton-player"><span className="badminton-player-name">{side.names.join(' / ')}</span><span className="badminton-player-country"><BadmintonNationality key={side.country} code={side.country} />{match.winner === index && match.status !== 'retired' ? <span className="badminton-winner-label"><Check size={14} aria-hidden="true" /><span>Winner</span></span> : null}</span></div>
      {[0, 1, 2].map(game => {
        const score = match.games[game]?.[index];
        const unfinished = score !== undefined && gameWinners[game] === undefined;
        return <span className={`badminton-game-score${unfinished ? ' badminton-game-unfinished' : gameWinners[game] === index ? ' badminton-game-won' : ''}`} key={game} aria-label={`Game ${game + 1}: ${score ?? 'not played'}${unfinished ? ', unfinished' : gameWinners[game] === index ? ', won' : ''}`}>{score ?? '–'}</span>;
      })}
      <span className="badminton-games-total" aria-label={match.status === 'walkover' ? 'Games won: not played' : `Completed games won: ${gamesWon[index]}${match.status === 'retired' && match.winner === index ? '; won by retirement' : ''}`}><span>{match.status === 'walkover' ? '–' : gamesWon[index]}</span></span>
    </div>{match.winner === index && retiredSide !== undefined ? <div className="badminton-retirement-winner"><span className="badminton-winner-label"><Check size={14} aria-hidden="true" /><span>Winner (opponent retired)</span></span></div> : null}</Fragment>; })}
    <p className="badminton-match-court">{match.court}{match.status === 'retired' && incomplete.length ? ` · G${incomplete.join(', G')} unfinished` : ''}{match.status === 'retired' && retiredSide === undefined ? ' · Retiring side unconfirmed' : ''}{match.status === 'walkover' ? ' · Match awarded without completion' : ''}</p>
  </article>;
}

function ScheduledMatch({ match }: { match: BadmintonMatch }) {
  const time = badmintonScheduleTime(match);
  return <article className="badminton-match badminton-scheduled-match" aria-label={`${match.sides[0].names.join(' / ')} versus ${match.sides[1].names.join(' / ')}`}>
    <div className="badminton-match-heading"><span>{BADMINTON_DISCIPLINES[match.discipline]} · {roundNames[match.round] ?? match.round}</span><span>Scheduled</span></div>
    <div className="badminton-match-time"><Clock3 size={16} aria-hidden="true" /><div><strong>{time.label}</strong><span>{time.qualifier}</span></div></div>
    {match.sides.map((side, index) => <div className="badminton-match-side" key={index}>
      <div className="badminton-player"><span className="badminton-player-name">{side.names.join(' / ')}</span><span className="badminton-player-country"><BadmintonNationality key={side.country} code={side.country} /></span></div>
    </div>)}
    <p className="badminton-match-court">{match.court}{match.order ? ` · Match ${match.order}` : ''}</p>
  </article>;
}

export function BadmintonResults({ tournament, revision }: { tournament: BadmintonTournament; revision: number }) {
  const { report, error, loading, refresh, retryAt, now } = useBadmintonResults(tournament.id, revision);
  const [view, setView] = useState<'results' | 'schedule'>('results');
  const [requestedDay, setRequestedDay] = useState('latest');
  const [requestedScheduleDay, setRequestedScheduleDay] = useState('next');
  const [discipline, setDiscipline] = useState('all');
  const [showAll, setShowAll] = useState(false);
  const finished = (report?.matches ?? []).filter(match => match.status !== 'scheduled');
  const scheduled = (report?.matches ?? []).filter(match => match.status === 'scheduled');
  const days = [...new Set((report?.matches ?? []).map(match => match.date))].sort().reverse();
  const scheduleDays = [...new Set(scheduled.map(match => match.date))].sort();
  const latestFinished = [...finished].sort((a, b) => b.date.localeCompare(a.date))[0]?.date;
  const nextDay = scheduleDays.find(date => scheduled.some(match => {
    // Compare calendar days in the source's explicit time zone, falling back to MYT.
    const today = new Date(now + (match.scheduledTime?.utcOffsetMinutes ?? 480) * 60_000).toISOString().slice(0, 10);
    return match.date === date && date >= today;
  }));
  const scheduleDay = scheduleDays.includes(requestedScheduleDay) ? requestedScheduleDay : nextDay ?? scheduleDays.at(-1);
  const resultDay = days.includes(requestedDay) ? requestedDay : latestFinished ?? days[0];
  const isSchedule = view === 'schedule';
  const day = isSchedule ? scheduleDay : resultDay;
  const availableDays = isSchedule ? scheduleDays : days;
  const matches = (isSchedule ? scheduled : finished).filter(match => match.date === day && (discipline === 'all' || match.discipline === discipline));
  if (isSchedule) matches.sort((a, b) => (a.scheduledTime?.local ?? '99:99').localeCompare(b.scheduledTime?.local ?? '99:99') || a.court.localeCompare(b.court, undefined, { numeric: true }) || (a.order ?? 1000) - (b.order ?? 1000));
  const visible = showAll ? matches : matches.slice(0, 8);
  const stale = !!report && (!!error || !!report.warning || now - Date.parse(report.fetchedAt) >= BADMINTON_RESULTS_REFRESH_MS);
  const time = (value: string) => new Intl.DateTimeFormat('en-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
  return <section className="badminton-results" id={`badminton-results-${tournament.id}`} aria-labelledby="badminton-results-title">
    <div className="badminton-results-heading">
      <div className="badminton-results-title-block">
        <h2 id="badminton-results-title">{isSchedule ? 'Match schedule' : 'Match results'}</h2>
        <span className="badminton-results-event-pill">{tournament.name}</span>
      </div>
      <button className="badminton-refresh" type="button" onClick={refresh} disabled={loading || retryAt > now} aria-label="Refresh badminton matches" aria-busy={loading}>
        {loading ? <LoadingLabel>Refreshing…</LoadingLabel> : '↻ Refresh matches'}
      </button>
    </div>
    {error ? <p className="badminton-notice" role="status">{error}{report ? ' Showing the last verified report.' : ' The official BWF link is still available above.'}</p> : null}
    {!report && loading ? <p className="badminton-results-feedback" role="status">Loading matches…</p> : null}
    {report ? <>
      <div className="badminton-match-navigation">
        <div className="badminton-views" role="group" aria-label="Match view">
          <button type="button" aria-pressed={!isSchedule} onClick={() => { setView('results'); setShowAll(false); }}><span>Results</span></button>
          <button type="button" aria-pressed={isSchedule} onClick={() => { setView('schedule'); setShowAll(false); }}><span>Schedule</span>{nextDay ? <span className="badminton-count">{scheduled.filter(match => match.date === nextDay).length}</span> : null}</button>
        </div>
        {!isSchedule && nextDay ? <span className="badminton-schedule-next">Next match day: {badmintonMatchDay(nextDay)}</span> : null}
      </div>
      <div className="badminton-results-controls">
        <label className="badminton-filter-field">
          <span className="badminton-filter-label">Match day</span>
          <span className="badminton-select-wrap">
            <select aria-label="Match day" disabled={!availableDays.length} value={day ?? ''} onChange={event => { (isSchedule ? setRequestedScheduleDay : setRequestedDay)(event.target.value); setShowAll(false); }}>
              {!availableDays.length ? <option value="">No schedule published</option> : availableDays.map(value => <option key={value} value={value}>{badmintonMatchDay(value)}</option>)}
            </select>
            <ChevronDown size={14} className="badminton-select-chevron" aria-hidden="true" />
          </span>
        </label>
        <label className="badminton-filter-field">
          <span className="badminton-filter-label">Event</span>
          <span className="badminton-select-wrap">
            <select aria-label="Badminton event" value={discipline} onChange={event => { setDiscipline(event.target.value); setShowAll(false); }}>
              <option value="all">All events</option>
              {Object.entries(BADMINTON_DISCIPLINES).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
            <ChevronDown size={14} className="badminton-select-chevron" aria-hidden="true" />
          </span>
        </label>
        <span className="badminton-results-count">
          <strong>{matches.length} {isSchedule ? matches.length === 1 ? 'scheduled match' : 'scheduled matches' : matches.length === 1 ? 'result' : 'results'}</strong>
          {day ? <span className="badminton-results-count-day">· {badmintonMatchDay(day)}</span> : null}
        </span>
      </div>
      {!isSchedule && matches.length ? <div className="badminton-score-guide">
        <div className="badminton-score-guide-main">
          <span className="badminton-guide-item">
            <span className="badminton-guide-keys" aria-hidden="true"><kbd>G1</kbd><kbd>G2</kbd><kbd>G3</kbd></span>
            <span>Points</span>
          </span>
          <span className="badminton-guide-item">
            <span className="badminton-score-example" aria-hidden="true">2</span>
            <span>Games won</span>
          </span>
        </div>
        {matches.some(match => match.status === 'retired') ? <span className="badminton-score-guide-status">Unfinished games excluded</span> : null}
      </div> : null}
      {matches.length ? <div className="badminton-match-grid">{visible.map(match => isSchedule ? <ScheduledMatch key={match.id} match={match} /> : <MatchResult key={match.id} match={match} />)}</div> : <p className="badminton-results-empty">{isSchedule ? scheduled.length ? 'No scheduled matches published for this selection.' : 'No upcoming schedule published yet. Check again later or use the official BWF link above.' : `No completed results published for this selection.${day && report.matches.some(match => match.date === day && match.status === 'scheduled') ? ' Select Schedule to see the published fixtures.' : ''}`}</p>}
      {matches.length > 8 ? <button type="button" className="ui-button ui-secondary badminton-results-more" onClick={() => setShowAll(value => !value)}>{showAll ? `Show fewer ${isSchedule ? 'matches' : 'results'}` : `Show all ${matches.length} ${isSchedule ? 'matches' : 'results'}`}</button> : null}
    </> : null}
    <div className="badminton-results-meta">
      <span className="badminton-results-source">
        Source: {report ? <a href={report.sourceUrl} target="_blank" rel="noopener noreferrer">Badminton World Tour<ArrowUpRight size={13} aria-hidden="true" /></a> : 'Badminton World Tour'}
      </span>
      {report ? <span role="status" className="badminton-results-feedback">
        {stale ? 'Saved' : 'Checked'} {time(report.fetchedAt)} MYT · Updated {time(report.sourceUpdatedAt)} MYT
      </span> : null}
      <InfoTooltip
        label="About match coverage"
        explanation="Independent coverage from Badminton World Tour, not a live BWF feed. Dates follow the tournament's local calendar. Times are shown in MYT when the source time zone is confirmed; 'followed by' times are estimates."
        className="badminton-info-tip"
      />
    </div>
  </section>;
}
