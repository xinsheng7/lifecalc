import { useId, useLayoutEffect, useRef } from 'react';
import type { TitleRace } from '@/src/utils/f1TitleRace';
import { clinchConditions, singleSessionClinchOptions } from '@/src/utils/f1ClinchConditions';
import { openModalWithScrollLock } from '@/src/utils/scrollLock';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';
import { f1TeamStyle } from '@/src/utils/f1TeamTheme';
import { F1Icon } from './F1Icon';
import { F1CountryFlag } from './F1CountryFlag';

const dateFormat = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
export function F1ClinchDialog({ title, basis, provisional, onClose }: { title: TitleRace; basis: string; provisional: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null), headingId = useId();
  const backdropDismiss = useDialogBackdropDismiss(() => dialogRef.current?.close());
  const conditions = clinchConditions(title)!;
  const { event, leader, sessions, gained, points, wins, rivals, remaining, racesLeft } = conditions;
  const name = `${event.race.name}${event.kind === 'sprint' ? ' · Sprint' : ''}`;
  const keyRivals = rivals.filter(row => row.restricted);
  const singleSession = sessions.length === 1;
  const options = singleSessionClinchOptions(title);
  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    const trigger = document.activeElement as HTMLElement | null;
    const unlock = openModalWithScrollLock(dialog);
    return () => { dialog.close(); unlock(); trigger?.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={dialogRef} className="f1-team-dialog f1-clinch-dialog f1-team-themed" style={f1TeamStyle(leader.team, leader.teamId)} aria-labelledby={headingId} onClose={() => { if (!dialogRef.current?.open) onClose(); }} {...backdropDismiss}>
    <header className="f1-profile-heading"><div><span className="f1-profile-eyebrow">Earliest WDC clinch</span><h2 id={headingId}>{leader.name}’s path to the title</h2><p>{name} · {dateFormat.format(new Date(`${event.date}T${event.time ?? '12:00:00Z'}`))} MYT</p></div><button type="button" className="f1-profile-close" aria-label="Close clinch conditions" autoFocus onClick={() => dialogRef.current?.close()}><F1Icon name="close" /></button></header>
    <div className="f1-clinch-body scrollbar-hidden" tabIndex={0} role="region" aria-label="Clinch conditions">
      {options.length > 0 && <section aria-labelledby={`${headingId}-options`}><h3 id={`${headingId}-options`}>Clinch conditions by finish</h3><ul className="f1-clinch-options">{options.map(option => <li key={option.from}><div><strong>{option.from === option.to ? option.from === (event.kind === 'sprint' ? 9 : 11) ? 'Outside the points' : `P${option.from}` : option.to === (event.kind === 'sprint' ? 9 : 11) ? `P${option.from} or lower` : `P${option.from}–P${option.to}`}{option.points > 0 ? ` · ${option.from === option.to ? '' : 'at least '}${option.points} pts` : ''}</strong><small>{option.restrictions.some(row => row.position === undefined) ? 'Cannot secure the title under these assumptions' : option.restrictions.length === 0 ? 'Champion regardless of rival results' : option.restrictions.map(row => `${row.driver.name}: ${row.points === 0 ? 'outside the points' : `P${row.position} or lower`}`).join('; ')}</small></div></li>)}</ul><p>All listed rival limits must hold together. Equal points count only when GP wins settle the tiebreak.</p></section>}
      <section aria-labelledby={`${headingId}-wins`}><h3 id={`${headingId}-wins`}>{options.length ? 'Example: win the session' : `1. ${singleSession ? event.kind === 'sprint' ? 'Win the sprint' : 'Win the race' : 'Win these sessions'}`}</h3><ul className="f1-clinch-sessions">{sessions.map(session => <li key={session.id}><F1CountryFlag country={session.race.country} /><span>{session.race.name}{session.kind === 'sprint' ? ' · Sprint' : ''}</span><strong>P1 · +{session.points} pts</strong></li>)}</ul></section>
      {keyRivals.length ? <section aria-labelledby={`${headingId}-rivals`}><h3 id={`${headingId}-rivals`}>2. {singleSession ? 'These rivals must finish:' : 'These rivals must stay within these totals:'}</h3><ul className="f1-clinch-key-rivals">{keyRivals.map(({ driver, maximumGain, finish }) => <li key={driver.id}><div><strong>{driver.name}</strong><small>{finish ? `${finish.points} points or fewer` : 'Across the sessions above, combined'}</small></div><strong className="f1-clinch-finish">{finish ? finish.points === 0 ? 'Outside the points' : `P${finish.position} or lower` : `≤ ${maximumGain} pts`}</strong></li>)}</ul></section> : null}
      {rivals.length > keyRivals.length ? <p className="f1-clinch-others">{keyRivals.length ? 'Other remaining contenders cannot prevent the clinch under these results.' : 'Winning these sessions is enough. No other finishing restrictions are needed.'}</p> : null}
      <div className="f1-clinch-outcome" role="status"><div><span>Points after {singleSession ? event.kind === 'sprint' ? 'the sprint' : 'the race' : 'these sessions'}{options.length ? ' in this example' : ''}</span><strong>{points} pts</strong></div><strong>WDC secured*</strong></div>
      <p className="f1-clinch-assumptions">*{provisional ? 'Provisional snapshot. ' : ''}Assumes these results, full points and verified title tiebreaks.</p>
      <details className="f1-clinch-calculations"><summary>Show full calculations &amp; rival limits</summary>
        <h3>Points at the clinch</h3><p className="f1-clinch-total">{leader.points} current points + {gained} earned = <strong>{points} points</strong>.</p>
        <h3>All contender scoring limits</h3><p>Additional points allowed across the sessions above. All limits must hold together. Season ceilings include every remaining point afterwards.</p><ul className="f1-clinch-rivals">{rivals.map(({ driver, maximumGain, ceiling, countback }) => <li key={driver.id}><div><strong>{driver.name}</strong><small>{driver.points} current points</small></div><div><strong>{maximumGain === 0 ? 'No points' : `At most +${maximumGain}`}</strong><small>Season ceiling: {ceiling}{countback ? ' · loses on GP wins' : ''}</small></div></li>)}</ul>
        <h3>Why the title is secured</h3><p>Only {remaining} points per driver remain after this session. Even if {leader.name} scores nothing afterwards and a rival takes every remaining point, that rival cannot beat {points}{rivals.some(row => row.countback) ? ' on points or verified GP-win countback' : ' points'}.</p>
        {rivals.some(row => row.countback) ? <p>{leader.name} would have {wins} GP wins. At equal final points, the tied rivals can reach at most {rivals.filter(row => row.countback).map(row => `${row.driver.name}: ${row.driver.wins! + racesLeft} wins`).join('; ')}. Deeper countback is not assumed.</p> : null}
        <h3>Snapshot &amp; assumptions</h3><p>{basis}{provisional ? '. Some data may be delayed or awaiting a standings update.' : ''}</p><p>One sufficient path. Finishing-position limits use the full-points {event.kind === 'sprint' ? 'sprint' : 'Grand Prix'} scoring rules. Cancellations, reduced points and penalties can change the conditions. Across multiple sessions, limits apply to total points rather than a specific finishing order.</p>
      </details>
    </div>
  </dialog>;
}
