import { useState } from 'react';
import { ArrowUpRight, CalendarDays, Info, ListFilter, MapPin, Trophy } from 'lucide-react';
import { InfoTooltip } from '../components/common/InfoTooltip';
import { LoadingLabel } from '../components/common/LoadingIndicator';
import { PageHeader } from '../components/common/PageHeader';
import { useBadminton } from '../hooks/useBadminton';
import { BadmintonResults } from '../components/badminton/BadmintonResults';
import { BADMINTON_LEVELS } from '../types/badminton';
import type { BadmintonTournament } from '../types/badminton';
import { BADMINTON_REFRESH_MS, badmintonDateRange, badmintonDay, badmintonStatus } from '../utils/badminton';
import './badminton.css';

type BadmintonView = 'ongoing' | 'upcoming' | 'recent';
const views: { id: BadmintonView; label: string }[] = [{ id: 'ongoing', label: 'Ongoing' }, { id: 'upcoming', label: 'Upcoming' }, { id: 'recent', label: 'Recent' }];

function TournamentCard({ tournament, today, saved, expanded, onResults }: { tournament: BadmintonTournament; today: string; saved: boolean; expanded: boolean; onResults: () => void }) {
  const state = badmintonStatus(tournament, today);
  const current = state === 'ongoing';
  const dates = new Intl.DateTimeFormat('en-MY', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).formatRange(new Date(`${tournament.startDate}T12:00:00Z`), new Date(`${tournament.endDate}T12:00:00Z`));
  return <article className={`badminton-tournament${current ? ' badminton-tournament-current' : ''}`} aria-label={tournament.name}>
    <div className="badminton-card-top">
      <span className="badminton-trophy-tile"><Trophy size={18} aria-hidden="true" /></span>
      <div className="badminton-tournament-title"><h3>{tournament.name}</h3><span className="badminton-level"><span>{tournament.level.startsWith('Super ') || tournament.level === 'World Tour Finals' ? 'BWF World Tour' : 'BWF'} · {tournament.level}</span></span></div>
      <span className={`badminton-status badminton-status-${state}`}><span className="badminton-status-dot" aria-hidden="true" /><span>{current ? saved ? 'Scheduled now · saved' : <>Ongoing<span className="sr-only"> · by calendar</span></> : state === 'upcoming' ? 'Upcoming' : 'Dates ended'}</span></span>
    </div>
    <div className="badminton-metadata">
      <p><CalendarDays size={14} aria-hidden="true" /><span>{dates}</span></p>
      <p><MapPin size={14} aria-hidden="true" /><span>{tournament.location}</span></p>
    </div>
    <div className="badminton-card-footer">
      <button className="ui-button ui-secondary badminton-result-toggle" type="button" aria-expanded={expanded} aria-controls={`badminton-results-${tournament.id}`} onClick={onResults}><ListFilter size={13} aria-hidden="true" /><span>{expanded ? 'Hide matches' : 'View matches'}</span></button>
      <a className="badminton-event-link" href={tournament.url} target="_blank" rel="noopener noreferrer"><span>Draws & results</span><ArrowUpRight size={13} aria-hidden="true" /><span className="sr-only"> for {tournament.name} (opens in a new tab)</span></a>
      <a className="badminton-source-link" href={tournament.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label={`Calendar source for ${tournament.name} (opens in a new tab)`}>Calendar source<ArrowUpRight size={13} aria-hidden="true" /></a>
    </div>
  </article>;
}

export function BadmintonPage() {
  const { snapshot, loading, error, now, refresh, retryAt } = useBadminton();
  const [view, setView] = useState<BadmintonView>('ongoing');
  const [level, setLevel] = useState('all');
  const [selectedResults, setSelectedResults] = useState('auto');
  const [resultsRevision, setResultsRevision] = useState(0);
  const today = badmintonDay(now);
  const inWindow = !!snapshot && today >= snapshot.windowStart && today <= snapshot.windowEnd;
  const saved = !!snapshot && (!!error || !!snapshot.warning || snapshot.cached || now - Date.parse(snapshot.fetchedAt) >= BADMINTON_REFRESH_MS);
  const events = inWindow ? snapshot.tournaments : [];
  const filtered = events.filter(event => level === 'all' || event.level === level);
  const list = filtered.filter(event => badmintonStatus(event, today) === view).sort((a, b) => view === 'recent' ? b.endDate.localeCompare(a.endDate) : a.startDate.localeCompare(b.startDate));
  const resultTournament = selectedResults === 'auto' && view === 'ongoing' ? list[0] : list.find(event => event.id === selectedResults);
  const next = filtered.filter(event => badmintonStatus(event, today) === 'upcoming').sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const timestamp = snapshot ? new Intl.DateTimeFormat('en-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(snapshot.fetchedAt)) : '';

  return <div className="page-shell badminton-page">
    <PageHeader eyebrow="Badminton · BWF" eyebrowIcon={<img className="sport-header-logo sport-header-logo-bwf" src="/badminton/bwf-logo.png" alt="" width={1024} height={828} />} title="Badminton" description="Major BWF tournaments, starting with what’s on now." accent="green" control={<button className="football-button badminton-refresh" type="button" disabled={loading || retryAt > now} aria-label="Refresh badminton calendar" aria-busy={loading} onClick={() => { refresh(); setResultsRevision(value => value + 1); }}>{loading ? <LoadingLabel>Refreshing…</LoadingLabel> : '↻ Refresh'}</button>} />

    <div className="badminton-freshness" role="status">
      <span className="badminton-timezone">MYT · UTC+8</span>
      <span>{snapshot ? `${saved || snapshot.cached ? 'Saved calendar' : 'Calendar checked'} · ${timestamp} MYT` : loading ? 'Loading the official calendar…' : 'Calendar unavailable'}</span>
    </div>
    {error || snapshot?.warning || snapshot && !inWindow ? <p className="badminton-notice" role="status"><Info size={17} aria-hidden="true" /><span>{!inWindow && snapshot ? 'The saved calendar does not cover today. Refresh to load the current tournaments.' : error ?? snapshot?.warning} {inWindow ? 'Showing the dated calendar below.' : ''}</span></p> : null}

    <section aria-labelledby="badminton-events-title">
      <div className="badminton-section-heading">
        <span className="badminton-heading-group">
          <h2 id="badminton-events-title">BWF tournaments</h2>
          <InfoTooltip
            label="About tournament views"
            explanation="Ongoing shows tournaments within their published dates. Upcoming shows the next main events (dates may change). Recent shows recently ended tournaments. Open a tournament for match results and schedules where reported coverage is available."
            className="badminton-info-tip"
          />
        </span>
        <span>{new Intl.DateTimeFormat('en-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(now))}</span>
      </div>
      <div className="badminton-toolbar">
        <div className="badminton-views" role="group" aria-label="Tournament period">
          {views.map(item => <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => setView(item.id)}><span>{item.label}</span>{inWindow ? <span className="badminton-count">{filtered.filter(event => badmintonStatus(event, today) === item.id).length}</span> : null}</button>)}
        </div>
        <label className="badminton-filter"><span>Level</span><select value={level} onChange={event => setLevel(event.target.value)} aria-label="Tournament level"><option value="all">All main events</option>{BADMINTON_LEVELS.map(item => <option key={item}>{item}</option>)}</select></label>
      </div>
      {list.length ? <div className="badminton-tournaments">{list.map(tournament => <TournamentCard key={tournament.id} tournament={tournament} today={today} saved={saved} expanded={resultTournament?.id === tournament.id} onResults={() => setSelectedResults(resultTournament?.id === tournament.id ? 'none' : tournament.id)} />)}</div> : <div className="badminton-empty">
        <CalendarDays size={26} aria-hidden="true" />
        <h3>{!inWindow ? loading ? 'Loading tournaments…' : 'Current calendar unavailable' : view === 'ongoing' ? 'No main tournament scheduled now' : view === 'upcoming' ? 'No upcoming tournaments listed' : 'No recent tournaments listed'}</h3>
        <p>{!inWindow ? 'Use the official BWF calendar while we reconnect.' : level !== 'all' ? 'Try all main events or another tournament period.' : view === 'ongoing' ? 'A quiet week on the main tour. Check what’s coming next.' : 'Check another period or the official calendar for more events.'}</p>
        {inWindow && level !== 'all' ? <button type="button" className="ui-button ui-secondary" onClick={() => setLevel('all')}>Show all main events</button> : inWindow && view === 'ongoing' && next ? <button type="button" className="ui-button ui-secondary" onClick={() => setView('upcoming')}>View upcoming tournaments</button> : <a className="badminton-event-link" href="https://bwfworldtour.bwfbadminton.com/calendar/" target="_blank" rel="noopener noreferrer">Official BWF calendar<ArrowUpRight size={16} aria-hidden="true" /></a>}
      </div>}
    </section>

    {resultTournament ? <BadmintonResults key={resultTournament.id} tournament={resultTournament} revision={resultsRevision} /> : null}

    {view === 'ongoing' && next ? <aside className="badminton-next" aria-label="Next tournament"><div><span className="badminton-next-label">Up next · {next.level}</span><strong>{next.name}</strong><span>{badmintonDateRange(next.startDate, next.endDate)}</span></div><button type="button" className="ui-button ui-secondary" onClick={() => setView('upcoming')}><span>View upcoming</span><ArrowUpRight size={16} aria-hidden="true" /></button></aside> : null}

    <details className="badminton-about"><summary><Info size={16} aria-hidden="true" /><span>Coverage & data sources</span></summary><div>
      <p><strong>Main events:</strong> Super 300, 500, 750 and 1000, World Tour Finals, and explicitly classified senior world individual/team championships when listed. Super 100, junior, age-group senior, para and lower-tier circuit events are excluded.</p>
      <p>Dates come from the <a href="https://www.badminton.or.jp/tournament" target="_blank" rel="noopener noreferrer">Badminton Association of Japan</a>. Finals dates are checked against the <a href="https://www.yonexifb.com/uk/the-event/the-hsbc-bwf-world-tour" target="_blank" rel="noopener noreferrer">French Open organiser’s calendar</a>. Association coverage may be incomplete. {snapshot ? `This snapshot covers ${badmintonDateRange(snapshot.windowStart, snapshot.windowEnd)}.` : ''}</p>
      <p>“Ongoing” compares the Malaysia calendar date with published start/end dates. It does not confirm a match is live or an event has finished. The calendar refreshes every 15 minutes while visible and on return or reconnect when due. Saved calendars retain their original check time.</p>
      <p>Inline results and schedules use <a href="https://badmintonworldtour.com/" target="_blank" rel="noopener noreferrer">Badminton World Tour</a>, an independent publisher. Reports refresh every five minutes while visible and show both the check time and the publisher’s update time. Coverage and publication speed vary. Match dates follow the tournament’s local calendar. Schedule times are converted to MYT only when the source time zone is confirmed; “followed by” times are estimates. Scheduled matches are never treated as completed results because time has passed. BWF’s official draws, scores and match times remain available through each event link.</p>
    </div></details>
  </div>;
}
