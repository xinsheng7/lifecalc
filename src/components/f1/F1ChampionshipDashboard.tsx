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
import { F1ChampionCelebration, F1PointsRange, useF1ReducedMotion } from './F1RacingMotion';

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
  const [view, setView] = useState<'cards' | 'compact'>('compact');
  const [celebrationBurst, setCelebrationBurst] = useState(0);
  const reducedMotion = useF1ReducedMotion();
  const frozenSimulator = scenario ? <F1WdcScenarioDialog key={`${scenario.driverId}-${scenario.version}`} {...scenario} onClose={() => setScenario(undefined)} onRefresh={onRefresh} refreshing={refreshing} latestBasis="Latest data is incomplete. Your existing snapshot and edits are retained." refreshProvisional /> : null;
  if (!standings || !calendar) return <div className="f1-title-dashboard"><div className="f1-empty"><strong>Championship calculation is waiting for data.</strong><p>Both driver standings and the race calendar are needed. Use Refresh F1 data if either could not load.</p></div>{frozenSimulator}{clinchDialog}</div>;
  const title = calculateTitleRace(standings.data, calendar.data, now);
  if (title.unavailable) return <div className="f1-title-dashboard"><div className="f1-empty"><strong>Calculation unavailable</strong><p>{title.unavailable}</p></div>{frozenSimulator}{clinchDialog}</div>;
  const contenders = title.drivers.filter(row => row.status !== 'eliminated');
  const eliminated = title.drivers.filter(row => row.status === 'eliminated');
  const leader = title.drivers[0].driver;
  const runnerUp = title.drivers[1]?.driver;
  const winningMargin = runnerUp ? Number((leader.points - runnerUp.points).toFixed(2)) : undefined;
  const seasonComplete = title.clinched && title.events.length === 0;
  const warningText = standings.data.warning ?? calendar.data.warning;
  const uncertain = Boolean(standings.saved || calendar.saved || standings.error || calendar.error || warningText);
  const signature = snapshotKey(title);
  const basis = `${standings.data.season} · ${standings.data.raceName ?? 'Published standings'} · Standings checked ${checkFormat.format(new Date(standings.fetchedAt))} MYT · Calendar checked ${checkFormat.format(new Date(calendar.fetchedAt))} MYT`;
  const checkedAt = Date.parse(standings.fetchedAt) <= Date.parse(calendar.fetchedAt) ? standings.fetchedAt : calendar.fetchedAt;
  const openScenario = (driverId: string, version = 0) => setScenario({ title, driverId, basis, checkedAt, provisional: uncertain || title.awaitingStandings, signature, version });
  const scale = Math.max(1, title.drivers[0].maximum);
  const totalRaces = Math.max(1, calendar.data.races.length);
  const totalDrivers = Math.max(1, title.drivers.length);
  const noticeTone = title.awaitingStandings || standings.error || calendar.error ? 'alert' : 'info';
  return <div className="f1-title-dashboard">
    {uncertain || title.awaitingStandings ? <details className="f1-data-notice" data-tone={noticeTone} open={title.awaitingStandings || Boolean(standings.error || calendar.error)}><summary><F1Icon name={noticeTone === 'alert' ? 'warning' : 'clock'} /><span>{title.awaitingStandings ? 'Results awaiting standings update' : standings.error || calendar.error ? 'Saved data · refresh unavailable' : 'Provisional championship snapshot'}</span><span className="f1-notice-toggle">Data details</span></summary><p role="status">{title.awaitingStandings ? 'Some sessions have started but are not yet included in these standings. Their points remain available here until the standings update. ' : ''}{warningText ? `${warningText} ` : uncertain ? 'Saved or potentially delayed data. Refresh to check the latest title picture. ' : 'The title picture is provisional until those results are incorporated. '}{warningText ? <a href={`https://www.formula1.com/en/results/${standings.data.season}/drivers`} target="_blank" rel="noreferrer">Check official standings</a> : null}</p></details> : null}
    <div className={`f1-title-metrics${seasonComplete ? ' f1-title-metrics-complete' : ''}`} style={seasonComplete ? f1TeamStyle(leader.team, leader.teamId) : undefined}>
      <div>
        <span><F1Icon name="calendar" />Races left</span>
        <div className="f1-metric-value"><strong data-testid="title-races">{title.grandsPrix}</strong><span className="f1-metric-unit">/ {calendar.data.races.length}</span></div>
        <div className="f1-metric-meter" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.round((title.completed / totalRaces) * 100))}%` }} /></div>
        <small>{title.completed} completed</small>
      </div>
      <div className="f1-title-primary-metric">
        <span><F1Icon name="trophy" />Max points left</span>
        <div className="f1-metric-value"><strong data-testid="title-points">{title.points}</strong><span className="f1-metric-unit">per driver</span></div>
        <div className="f1-metric-chips">
          <span className="f1-metric-chip">{title.grandsPrix} GP × 25</span>
          <span className="f1-metric-chip"><span data-testid="title-sprints">{title.sprints}</span> {title.sprints === 1 ? 'sprint' : 'sprints'}{title.sprints ? ` × 8 (+${title.sprints * 8})` : ''}</span>
        </div>
      </div>
      <div>
        <span><F1Icon name="driver" />In contention</span>
        <div className="f1-metric-value"><strong data-testid="title-contenders">{contenders.length}</strong><span className="f1-metric-unit">/ {title.drivers.length}</span></div>
        <div className="f1-metric-meter" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.round((contenders.length / totalDrivers) * 100))}%` }} /></div>
        <small>{eliminated.length} eliminated</small>
      </div>
    </div>
    <section className={`f1-title-timeline${title.clinched ? ' f1-title-timeline-clinched' : ''}`} aria-label="Championship timeline">
      <div className="f1-title-section-heading">
        <h3>{seasonComplete ? 'World Drivers’ Championship' : 'Championship timeline'}</h3>
        <span className="f1-timeline-tag" title={seasonComplete ? 'No remaining championship sessions' : 'Mathematical possibilities · not predictions'}>
          {seasonComplete ? (uncertain || title.awaitingStandings ? 'Saved snapshot' : 'Season complete') : 'Math model · not prediction'}
        </span>
      </div>
      {title.clinched ? (
        <div className={`f1-title-clinched-banner f1-champion-celebration f1-team-themed${seasonComplete ? ' f1-champion-crowned' : ''}`} style={f1TeamStyle(leader.team, leader.teamId)}>
          <F1ChampionCelebration burstId={celebrationBurst} />
          <div className="f1-champion-hero-top">
            <div className="f1-clinched-identity">
              <div className="f1-champion-avatar">
                <F1Media type="driver" id={leader.id} name={leader.name} eager />
                <span className="f1-champion-crown" aria-hidden="true"><F1Icon name="trophy" /></span>
              </div>
              <div className="f1-champion-copy">
                <span className="f1-champion-badge">
                  <F1Icon name="trophy" />
                  {seasonComplete ? `${standings.data.season} World Champion` : 'Title secured'}
                </span>
                <h3>Congratulations, <F1DriverLink id={leader.id} name={leader.name} />!</h3>
                <div className="f1-champion-meta">
                  <F1TeamLink id={leader.teamId} name={leader.team} />
                  <span className="f1-champion-summary">
                    {seasonComplete
                      ? `Crowned after all ${title.completed} completed rounds`
                      : `Clinched with ${title.grandsPrix} ${title.grandsPrix === 1 ? 'race' : 'races'} remaining`}
                  </span>
                </div>
              </div>
            </div>
            {!reducedMotion ? (
              <button type="button" className="f1-celebrate-replay" onClick={() => setCelebrationBurst(count => count + 1)} aria-label="Replay championship celebration">
                <F1Icon name="sparkle" />
                Celebrate
              </button>
            ) : null}
          </div>
          <div className="f1-champion-highlights">
            <dl className="f1-champion-stats" aria-label={`${leader.name} championship summary`}>
              <div><dt>{seasonComplete ? 'Final points' : 'Current points'}</dt><dd>{leader.points}</dd></div>
              {leader.wins !== null ? <div><dt>Race wins</dt><dd>{leader.wins}</dd></div> : null}
              {winningMargin !== undefined && runnerUp ? <div><dt>Lead over P2</dt><dd>+{winningMargin}<small>{runnerUp.familyName ?? runnerUp.name}</small></dd></div> : null}
            </dl>
            <div className="f1-timeline-chips">
              <span className="f1-timeline-chip f1-timeline-chip-accent">Points / win countback</span>
              {title.grandsPrix ? <span className="f1-timeline-chip">{title.grandsPrix} {title.grandsPrix === 1 ? 'race' : 'races'} left for P2–P{title.drivers.length}</span> : null}
            </div>
          </div>
        </div>
      ) : (
        <div className="f1-title-window">
          <article className="f1-title-clinch f1-team-themed" style={f1TeamStyle(leader.team, leader.teamId)}>
            <span className="f1-title-eyebrow"><F1Icon name="trophy" />Earliest clinch</span>
            <div className="f1-timeline-race">
              {title.earliest ? <F1CountryFlag country={title.earliest.race.country} /> : null}
              <h3>{title.earliest ? eventName(title.earliest) : 'Countback unresolved'}</h3>
            </div>
            <div className="f1-timeline-meta">
              <span className="f1-timeline-chip">{title.earliest ? `${eventDate(title.earliest)} · MYT` : 'Deeper countback needed'}</span>
              {title.earliest ? <button type="button" className="f1-clinch-action" aria-haspopup="dialog" aria-label={`${leader.name} clinch conditions at ${eventName(title.earliest)}`} onClick={() => setClinch({ title, basis, provisional: uncertain || title.awaitingStandings })}>View clinch conditions <span aria-hidden="true">→</span></button> : null}
            </div>
          </article>
          <article className="f1-title-finale">
            <span className="f1-title-eyebrow"><F1Icon name="calendar" />Final points</span>
            <div className="f1-timeline-race">
              {title.latest ? <F1CountryFlag country={title.latest.race.country} /> : null}
              <h3>{title.latest ? eventName(title.latest) : 'Season complete'}</h3>
            </div>
            <div className="f1-timeline-meta">
              {title.latest ? <span className="f1-timeline-chip">{eventDate(title.latest)} · MYT</span> : null}
              <span className="f1-timeline-chip">Countback if tied</span>
            </div>
          </article>
        </div>
      )}
    </section>
    <div className="f1-title-section-heading"><h3>{title.clinched ? 'Champion' : 'Championship contenders'}</h3><div className="f1-view-switch" role="group" aria-label="Contender display">{(['compact', 'cards'] as const).map(id => <button type="button" className="f1-button" key={id} aria-pressed={view === id} onClick={() => setView(id)}><F1Icon name={id === 'compact' ? 'table' : 'list'} />{id === 'compact' ? 'Compact standings' : 'Cards'}</button>)}</div></div>
    {seasonComplete ? (
      <div className="f1-range-key"><span><i className="f1-key-earned" />Final championship points</span><small>Season complete after {title.completed} {title.completed === 1 ? 'round' : 'rounds'}. Final winning total: {scale} points.</small></div>
    ) : (
      <div className="f1-range-key"><span><i className="f1-key-earned" />Earned points</span><span><i className="f1-key-available" />Available to earn</span><span><i />Beyond driver’s ceiling</span><small>Shared scale: {scale} points. Individual ceilings cannot all be achieved together.</small></div>
    )}
    <div className={`f1-title-contenders${view === 'compact' ? ' f1-title-contenders-compact' : ''}`}>{contenders.map(({ driver, gap, maximum, status }, index) => <article key={driver.id} className={`f1-title-driver f1-team-themed${title.clinched && status === 'leader' ? ' f1-title-driver-champion' : ''}`} style={{ ...f1TeamStyle(driver.team, driver.teamId), '--f1-span-two': contenderSpan(index, contenders.length, 2), '--f1-span-three': contenderSpan(index, contenders.length, 3) } as CSSProperties}>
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
