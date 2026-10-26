import { useState, type CSSProperties } from 'react';
import type { F1Resource } from '@/src/types/f1';
import { calculateTitleRace, type TitleEvent, type TitleRace } from '@/src/utils/f1TitleRace';
import { f1TeamStyle } from '@/src/utils/f1TeamTheme';
import { F1Icon } from './F1Icon';
import { F1Media } from './F1Media';
import { F1TeamLink } from './F1TeamLink';
import { F1DriverLink } from './F1DriverLink';
import { F1WdcScenarioDialog } from './F1WdcScenarioDialog';
import { F1CountryFlag } from './F1CountryFlag';
import { F1ClinchDialog } from './F1ClinchDialog';
import { F1PointsRange } from './F1RacingMotion';

const dateFormat = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
const checkFormat = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' });
function eventDate(event: TitleEvent) { return dateFormat.format(new Date(`${event.date}T${event.time ?? '12:00:00Z'}`)); }
function eventName(event: TitleEvent) { return `${event.race.name}${event.kind === 'sprint' ? ' · Sprint' : ''}`; }
// Distribute the last rows too: seven contenders become 3 / 2 / 2.
function contenderSpan(index: number, count: number, columns: number) {
  const rows = Math.ceil(count / columns);
  const size = Math.floor(count / rows);
  const largerRows = count % rows;
  return 6 / (index < largerRows * (size + 1) ? size + 1 : size);
}
// Checking data again does not invalidate edits. Only calculation inputs do.
function snapshotKey(title: TitleRace) {
  return JSON.stringify([title.drivers, title.events.map(event => [event.id, event.date, event.time, event.points, event.race.name, event.race.country])]);
}
type Snapshot = { title: TitleRace; driverId: string; basis: string; checkedAt: string; provisional: boolean; signature: string; version: number };

export function F1ChampionshipDashboard({ standings, calendar, now, onRefresh, refreshing = false }: { standings?: F1Resource; calendar?: F1Resource; now: number; onRefresh?: () => void; refreshing?: boolean }) {
  const [scenario, setScenario] = useState<Snapshot>();
  const [clinch, setClinch] = useState<{ title: TitleRace; basis: string; provisional: boolean }>();
  const clinchDialog = clinch ? <F1ClinchDialog {...clinch} onClose={() => setClinch(undefined)} /> : null;
  const [view, setView] = useState<'cards' | 'compact'>('cards');
  const frozenSimulator = scenario ? <F1WdcScenarioDialog key={`${scenario.driverId}-${scenario.version}`} {...scenario} onClose={() => setScenario(undefined)} onRefresh={onRefresh} refreshing={refreshing} latestBasis="Latest data is incomplete. Your existing snapshot and edits are retained." refreshProvisional /> : null;
  if (!standings || !calendar) return <div className="f1-title-dashboard"><div className="f1-empty"><strong>Championship calculation is waiting for data.</strong><p>Both driver standings and the race calendar are needed. Use Refresh F1 data if either could not load.</p></div>{frozenSimulator}{clinchDialog}</div>;
  const title = calculateTitleRace(standings.data, calendar.data, now);
  if (title.unavailable) return <div className="f1-title-dashboard"><div className="f1-empty"><strong>Calculation unavailable</strong><p>{title.unavailable}</p></div>{frozenSimulator}{clinchDialog}</div>;
  const contenders = title.drivers.filter(row => row.status !== 'eliminated');
  const eliminated = title.drivers.filter(row => row.status === 'eliminated');
  const leader = title.drivers[0].driver;
  const uncertain = Boolean(standings.saved || calendar.saved || standings.error || calendar.error || standings.data.warning || calendar.data.warning);
  const signature = snapshotKey(title);
  const basis = `${standings.data.season} · ${standings.data.raceName ?? 'Published standings'} · Standings checked ${checkFormat.format(new Date(standings.fetchedAt))} MYT · Calendar checked ${checkFormat.format(new Date(calendar.fetchedAt))} MYT`;
  const checkedAt = Date.parse(standings.fetchedAt) <= Date.parse(calendar.fetchedAt) ? standings.fetchedAt : calendar.fetchedAt;
  const openScenario = (driverId: string, version = 0) => setScenario({ title, driverId, basis, checkedAt, provisional: uncertain || title.awaitingStandings, signature, version });
  const scale = Math.max(1, title.drivers[0].maximum);
  return <div className="f1-title-dashboard">
    {uncertain || title.awaitingStandings ? <details className="f1-data-notice" open={title.awaitingStandings || Boolean(standings.error || calendar.error)}><summary><F1Icon name="warning" />{title.awaitingStandings ? 'Results awaiting standings update' : standings.error || calendar.error ? 'Saved data · refresh unavailable' : 'Provisional championship snapshot'}<span className="f1-notice-toggle">Data details</span></summary><p role="status">{title.awaitingStandings ? 'Some sessions have started but are not yet included in these standings. Their points remain available here until the standings update. ' : ''}{uncertain ? 'Saved or potentially delayed data. Refresh to check the latest title picture.' : 'The title picture is provisional until those results are incorporated.'}</p></details> : null}
    <div className="f1-title-metrics">
      <div><span><F1Icon name="flag" />Grands Prix remaining</span><strong data-testid="title-races">{title.grandsPrix}</strong><small>{title.completed} of {calendar.data.races.length} included in standings</small></div>
      <div className="f1-title-primary-metric"><span><F1Icon name="trophy" />Points still available</span><strong data-testid="title-points">{title.points}</strong><small>Per driver · {title.grandsPrix} × 25{title.sprints ? ` + ${title.sprints} × 8 sprint points` : ''}</small></div>
      <div><span><F1Icon name="driver" />Drivers in contention</span><strong data-testid="title-contenders">{contenders.length}</strong><small>{eliminated.length} mathematically eliminated</small></div>
    </div>
    <p className="f1-sprint-context"><F1Icon name="clock" /><span data-testid="title-sprints">{title.sprints}</span> {title.sprints === 1 ? 'sprint' : 'sprints'} remaining{title.sprints ? ` · Up to ${title.sprints * 8} points per driver, included above` : ' · No additional sprint points'}</p>
    <section className="f1-title-timeline" aria-label="Championship timeline">
      <div className="f1-title-section-heading"><h3>Championship timeline</h3><span>Mathematical possibilities · not predictions</span></div>
      <div className="f1-title-window">
        <article className="f1-title-clinch f1-team-themed" style={f1TeamStyle(leader.team, leader.teamId)}>
          <span className="f1-title-eyebrow"><F1Icon name="trophy" />{title.clinched ? 'Title secured mathematically' : 'Earliest possible clinch'}</span>
          <h3>{title.clinched ? leader.name : title.earliest ? eventName(title.earliest) : 'Countback still unresolved'}</h3>
          {title.earliest && !title.clinched ? <strong>{eventDate(title.earliest)} · MYT</strong> : null}
          <p>{title.clinched ? 'Secured on points or verified GP-win countback.' : title.earliest ? `A possible title-clinching path for ${leader.name}. See the required results below.` : 'Deeper countback is needed to establish a champion.'}</p>
          {title.earliest && !title.clinched ? <button type="button" className="f1-clinch-action" aria-haspopup="dialog" aria-label={`${leader.name} clinch conditions at ${eventName(title.earliest)}`} onClick={() => setClinch({ title, basis, provisional: uncertain || title.awaitingStandings })}>View clinch conditions <span aria-hidden="true">→</span></button> : null}
        </article>
        <article><span className="f1-title-eyebrow"><F1Icon name="calendar" />{title.clinched ? 'Championship status' : 'Final scheduled points opportunity'}</span><h3>{title.clinched ? 'The title is already decided' : title.latest ? eventName(title.latest) : 'Season complete'}</h3>{title.latest && !title.clinched ? <strong>{eventDate(title.latest)} · MYT</strong> : null}<p>{title.clinched ? 'Remaining races can still change the other championship positions.' : title.latest ? 'Last chance to score. The title may be settled earlier; equal points require countback.' : 'No scheduled points remain. Equal totals require verified countback.'}</p></article>
      </div>
    </section>
    <div className="f1-title-section-heading"><h3>{title.clinched ? 'Champion' : 'Championship contenders'}</h3><div className="f1-view-switch" role="group" aria-label="Contender display">{(['cards', 'compact'] as const).map(id => <button type="button" className="f1-button" key={id} aria-pressed={view === id} onClick={() => setView(id)}><F1Icon name={id === 'cards' ? 'list' : 'table'} />{id === 'cards' ? 'Cards' : 'Compact standings'}</button>)}</div></div>
    <div className="f1-range-key"><span><i className="f1-key-earned" />Earned points</span><span><i className="f1-key-available" />Available to earn</span><span><i />Beyond driver’s ceiling</span><small>Shared scale: {scale} points. Individual ceilings cannot all be achieved together.</small></div>
    <div className={`f1-title-contenders${view === 'compact' ? ' f1-title-contenders-compact' : ''}`}>{contenders.map(({ driver, gap, maximum, status }, index) => <article key={driver.id} className="f1-title-driver f1-team-themed" style={{ ...f1TeamStyle(driver.team, driver.teamId), '--f1-span-two': contenderSpan(index, contenders.length, 2), '--f1-span-three': contenderSpan(index, contenders.length, 3) } as CSSProperties}>
      <div className="f1-title-driver-top"><F1Media type="driver" id={driver.id} name={driver.name} /><div><small title={status === 'contender' ? `P${driver.position} · Mathematically in contention` : undefined} aria-label={status === 'contender' ? `P${driver.position} · Mathematically in contention` : undefined}>P{driver.position} · {status === 'leader' ? title.clinched ? 'Champion' : 'Championship leader' : status === 'tie' ? 'Can tie · countback needed' : 'In contention'}</small><h4><F1DriverLink id={driver.id} name={driver.name} /></h4><F1TeamLink id={driver.teamId} name={driver.team} /></div></div>
      <dl><div><dt>Current</dt><dd>{driver.points}</dd></div><div><dt>Max possible</dt><dd>{maximum}</dd></div><div><dt>Gap to P1</dt><dd>{gap ? `−${Number(gap.toFixed(2))}` : 'Leader'}</dd></div></dl>
      <F1PointsRange earned={driver.points} available={title.points} scale={scale} delay={Math.min(index, 5) * 48} label={`${driver.points} earned; up to ${title.points} more available; ceiling ${maximum} on a shared ${scale}-point scale`} />
      <button type="button" className="f1-button f1-contender-action" aria-label={`${driver.name} WDC scenarios`} aria-haspopup="dialog" onClick={() => openScenario(driver.id)}><F1Icon name="trophy" />Explore WDC scenarios <span aria-hidden="true">→</span></button>
    </article>)}</div>
    {eliminated.length ? <details className="f1-title-eliminated"><summary>{eliminated.length} drivers mathematically eliminated</summary><p>Even their maximum remaining score cannot beat the leader’s current total or verified win countback.</p><ul>{eliminated.map(({ driver, maximum }) => <li key={driver.id}><span><F1DriverLink id={driver.id} name={driver.name} /></span><span>{driver.points} points · ceiling {maximum}</span></li>)}</ul></details> : null}
    {title.events.length ? <details className="f1-title-run-in" open><summary><F1Icon name="calendar" />The championship run-in</summary><p id="f1-run-in-meaning">Points left are available per driver after each session. Lead needed is the minimum whole-point lead for an outright points clinch, without relying on countback.</p><table className="f1-run-in-table" aria-describedby="f1-run-in-meaning"><caption className="sr-only">Remaining championship sessions · dates in Malaysia time</caption><thead><tr><th scope="col">Race</th><th scope="col">Points left</th><th scope="col">Lead needed</th></tr></thead><tbody>{title.events.map(event => <tr key={event.id}><th scope="row"><div className="f1-run-in-race"><F1CountryFlag country={event.race.country} /><div><strong>{eventName(event)}</strong><small>{eventDate(event)} · {event.pending ? 'Awaiting standings update' : `${event.points} points to win`}</small></div></div></th><td data-label="Points left">{event.pointsAfter}</td><td data-label="Lead needed">{event.pointsAfter + 1}+</td></tr>)}</tbody></table></details> : null}
    <p className="f1-scoring-note">{standings.data.season} full-points model · GP win 25 · Sprint win 8 · No fastest-lap bonus. Dates in MYT.</p>
    {scenario ? <F1WdcScenarioDialog key={`${scenario.driverId}-${scenario.version}`} {...scenario} onClose={() => setScenario(undefined)} onRefresh={onRefresh} refreshing={refreshing} latestBasis={basis} refreshProvisional={uncertain || title.awaitingStandings} snapshotChanged={scenario.signature !== signature} canRebuild={contenders.some(row => row.driver.id === scenario.driverId)} onRebuild={() => openScenario(scenario.driverId, scenario.version + 1)} /> : null}
    {clinchDialog}
  </div>;
}
