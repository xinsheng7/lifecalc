import { useLayoutEffect, useId, useMemo, useRef, useState } from 'react';
import { openModalWithScrollLock } from '@/src/utils/scrollLock';
import type { TitleRace } from '@/src/utils/f1TitleRace';
import { changeScenarioPosition, countbackScenario, evaluateScenario, eventPoints, makeScenario, personalPointsTargets, scenarioDrivers, GRAND_PRIX_POINTS, SPRINT_POINTS, type ScenarioPositions } from '@/src/utils/f1WdcScenarios';
import { f1TeamStyle } from '@/src/utils/f1TeamTheme';
import { handleTabListKeyDown } from '@/src/utils/accessibility';
import { F1Icon } from './F1Icon';
import { F1Media } from './F1Media';
import { F1DriverLink } from './F1DriverLink';
import { F1TeamLink } from './F1TeamLink';
import { F1CountryFlag } from './F1CountryFlag';
import { F1PointsRange, useF1RankMotion } from './F1RacingMotion';

const dateFormat = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' });
const checkFormat = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' });
const resultLabel = { points: 'Wins WDC in this scenario · points', wins: 'Wins WDC in this scenario · race wins', countback: 'Title unresolved · deeper countback needed', lost: 'Cannot win under the selected results', invalid: 'Complete valid results to calculate' };
interface Props {
  title: TitleRace; driverId: string; basis: string; checkedAt?: string; provisional: boolean; onClose: () => void;
  onRefresh?: () => void; refreshing?: boolean; latestBasis?: string; refreshProvisional?: boolean;
  snapshotChanged?: boolean; canRebuild?: boolean; onRebuild?: () => void;
}
export function F1WdcScenarioDialog({ title, driverId, basis, checkedAt, provisional, onClose, onRefresh, refreshing = false, latestBasis, refreshProvisional, snapshotChanged = false, canRebuild = true, onRebuild }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null), configRef = useRef<HTMLElement>(null), resultsRef = useRef<HTMLElement>(null), workspaceRef = useRef<HTMLDivElement>(null), headingId = useId(), sectionId = useId();
  const [moreContent, setMoreContent] = useState({ config: false, results: false, workspace: false });
  const scrollFrame = useRef(0);
  const drivers = useMemo(() => scenarioDrivers(title), [title]);
  const driver = drivers.find(row => row.id === driverId)!;
  const targets = useMemo(() => personalPointsTargets(title, driverId), [title, driverId]);
  const tiedExample = useMemo(() => countbackScenario(title, driverId), [title, driverId]);
  const lowest = targets.find(row => row.status === 'points');
  const maxPath = title.events.map(() => 1);
  const [positions, setPositions] = useState(() => makeScenario(title, driverId, maxPath));
  const [baseline, setBaseline] = useState(positions);
  const [preset, setPreset] = useState('maximum');
  const [tab, setTab] = useState<'builder' | 'requirements'>('builder');
  const [filter, setFilter] = useState('');
  const [expandedEvent, setExpandedEvent] = useState<string>();
  const [pending, setPending] = useState<'reset' | 'rebuild'>();
  const [checked, setChecked] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [showStandings, setShowStandings] = useState(() => window.matchMedia('(min-width: 1000px)').matches);
  const result = useMemo(() => evaluateScenario(title, driverId, positions), [title, driverId, positions]);
  const selected = result.totals.find(row => row.driver.id === driverId)!;
  const standingsRef = useRef<HTMLTableSectionElement>(null);
  useF1RankMotion(standingsRef, `${showStandings}:${result.totals.map(row => `${row.driver.id}:${row.final}`).join('|')}`);
  const pointsScale = Math.max(1, ...result.totals.map(row => row.final));
  const front = result.totals[0];
  // Resolve the winner independently of the selected driver's verdict, including unknown wins.
  const frontResult = useMemo(() => evaluateScenario(title, front.driver.id, positions), [title, front.driver.id, positions]);
  const champion = frontResult.status === 'points' || frontResult.status === 'wins' ? front : undefined;
  const margin = champion && result.totals[1] ? Number((champion.final - result.totals[1].final).toFixed(2)) : undefined;
  const rivals = drivers.filter(row => row.id !== driverId);
  const filteredTargets = targets.filter(row => filter === '' || row.final === Number(filter));
  const revealConfiguration = () => {
    cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = requestAnimationFrame(() => {
      if (!configRef.current || !workspaceRef.current) return;
      configRef.current.scrollTo({ top: 0 });
      if (window.matchMedia('(max-width: 999px)').matches) {
        const workspace = workspaceRef.current;
        const top = configRef.current.getBoundingClientRect().top - workspace.getBoundingClientRect().top + workspace.scrollTop;
        workspace.scrollTo({ top });
      }
    });
  };
  const applyPreset = (id: string, next: ScenarioPositions) => {
    setPositions(next); setBaseline(next); setPreset(id); setTab('builder'); setPending(undefined);
    setAnnouncement('Scenario loaded. Live championship results updated.');
    revealConfiguration();
  };
  const load = (id: string, path: number[], pressure = false) => applyPreset(id, makeScenario(title, driverId, path, pressure));
  const confirm = () => {
    if (pending === 'rebuild') onRebuild?.();
    else load('maximum', maxPath);
    setPending(undefined);
  };
  useLayoutEffect(() => {
    const dialog = dialogRef.current; if (!dialog) return;
    const trigger = document.activeElement as HTMLElement | null;
    const unlock = openModalWithScrollLock(dialog);
    return () => { cancelAnimationFrame(scrollFrame.current); dialog.close(); unlock(); trigger?.focus({ preventScroll: true }); };
  }, []);
  useLayoutEffect(() => {
    const regions = { config: configRef.current!, results: resultsRef.current!, workspace: workspaceRef.current! };
    const measure = () => {
      const next = Object.fromEntries(Object.entries(regions).map(([key, element]) => [key,
        element.scrollHeight - element.clientHeight - element.scrollTop > 1,
      ])) as typeof moreContent;
      setMoreContent(previous => Object.keys(next).every(key => previous[key as keyof typeof next] === next[key as keyof typeof next]) ? previous : next);
    };
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    for (const element of Object.values(regions)) {
      element.addEventListener('scroll', measure, { passive: true });
      observer?.observe(element);
      // Content height changes when race editors, standings or rules expand.
      for (const child of element.children) observer?.observe(child);
    }
    measure();
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      for (const element of Object.values(regions)) element.removeEventListener('scroll', measure);
    };
  }, []);
  return <dialog ref={dialogRef} className="f1-team-dialog f1-wdc-dialog f1-team-themed" style={f1TeamStyle(driver.team, driver.teamId)} aria-labelledby={headingId} onClose={() => { if (!dialogRef.current?.open) onClose(); }} onClick={event => {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialogRef.current?.close();
  }}>
    <header className="f1-profile-heading"><div><span className="f1-profile-eyebrow">WDC simulator workspace · Hypothetical results</span><h2 id={headingId}><span aria-hidden="true"><F1Media type="driver" id={driver.id} name={driver.name} eager /></span><span className="f1-profile-title">{driver.name} · Road to WDC</span></h2></div><button type="button" className="f1-profile-close" aria-label="Close WDC scenarios" autoFocus onClick={() => dialogRef.current?.close()}><F1Icon name="close" /></button></header>
    <div className="f1-wdc-snapshot">
      <details className="f1-wdc-data-details"><summary><F1Icon name="clock" />{snapshotChanged ? 'Updated data available · snapshot retained' : provisional ? 'Provisional snapshot · data details' : 'Stable snapshot · data details'}{checkedAt ? <small className="f1-wdc-check-time">Checked <time dateTime={checkedAt}>{checkFormat.format(new Date(checkedAt))} MYT</time></small> : null}</summary><div className="scrollbar-hidden" tabIndex={0} role="region" aria-label="Snapshot data details"><p className="f1-wdc-basis">{basis}. Results keep this snapshot until you explicitly rebuild.</p>{provisional ? <p>Standings or calendar may be delayed. Unincorporated session points remain available; these scenarios are provisional.</p> : null}{checked || snapshotChanged ? <p>{latestBasis}{refreshProvisional ? ' · Latest check is still provisional or using saved data.' : ''}</p> : null}{snapshotChanged && !canRebuild ? <p>The selected driver is no longer a contender in the new snapshot. Close this workspace to review the updated championship.</p> : null}</div></details>
      <div className="f1-wdc-data-actions">{onRefresh ? <button type="button" className="f1-button" disabled={refreshing} aria-busy={refreshing} onClick={() => { setChecked(true); onRefresh(); }}><F1Icon name="refresh" className={refreshing ? 'f1-spinning' : ''} />{refreshing ? 'Checking…' : 'Check for newer data'}</button> : null}{snapshotChanged && onRebuild ? <button type="button" className="f1-button" disabled={refreshing || !canRebuild} onClick={() => setPending('rebuild')}>Rebuild with new data</button> : null}</div>
    </div>
    <div className="f1-wdc-tabs" role="tablist" aria-label="WDC workspace sections" onKeyDown={handleTabListKeyDown}>{([['builder', 'Scenario Builder'], ['requirements', 'Points Requirements']] as const).map(([id, label]) => <button type="button" role="tab" key={id} id={`${sectionId}-${id}`} aria-controls={`${sectionId}-${id}-panel`} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} className="f1-button" onClick={() => { setTab(id); revealConfiguration(); }}>{label}</button>)}</div>
    {pending ? <div className="f1-wdc-confirm" role="alert"><p>{pending === 'rebuild' ? 'Rebuild from the latest standings? Your current race edits will be replaced by the Win All preset.' : 'Reset every race to Win All? Your current race edits will be replaced.'}</p><button type="button" className="f1-button" onClick={confirm}>{pending === 'rebuild' ? 'Confirm rebuild' : 'Confirm reset'}</button><button type="button" className="f1-button" onClick={() => setPending(undefined)}>Keep current scenario</button></div> : null}
    <div className="f1-wdc-scroll-shell">
    <div ref={workspaceRef} className="f1-wdc-workspace scrollbar-hidden" tabIndex={0} role="region" aria-label="WDC workspace">
      <section ref={configRef} className="f1-wdc-config scrollbar-hidden" aria-label="Scenario configuration" tabIndex={0}>
        <div id={`${sectionId}-builder-panel`} role="tabpanel" aria-labelledby={`${sectionId}-builder`} hidden={tab !== 'builder'} tabIndex={0}>
          <div className="f1-title-section-heading"><h3>Build a title scenario</h3><span>{title.grandsPrix} GPs · {title.sprints} sprints</span></div>
          <div className="f1-wdc-presets" role="group" aria-label="Scenario presets">
            <button type="button" className="f1-button" aria-pressed={preset === 'maximum'} onClick={() => load('maximum', maxPath)}><F1Icon name="trophy" />Win All</button>
            <button type="button" className="f1-button" aria-pressed={preset === 'minimum'} disabled={!lowest} onClick={() => lowest && load('minimum', lowest.positions)}><F1Icon name="flag" />Minimum Required</button>
            <button type="button" className="f1-button" aria-pressed={preset === 'pressure'} onClick={() => load('pressure', maxPath, true)}><F1Icon name="driver" />Rivals Score Too</button>
            {tiedExample ? <button type="button" className="f1-button" aria-pressed={preset === 'countback'} onClick={() => applyPreset('countback', tiedExample)}>Win on Countback</button> : null}
            <button type="button" className="f1-button" aria-pressed={preset === 'custom'} onClick={() => { setPreset('custom'); setExpandedEvent(title.events[0]?.id); }}>Custom Results</button>
          </div>
          <p className="f1-wdc-preset-note">{preset === 'maximum' ? `${driver.name} wins every remaining session; other contenders score zero.` : preset === 'minimum' ? 'Minimum attainable points to pass rivals’ current totals, if rivals score zero. One possible finishing order; this does not guarantee the title.' : preset === 'pressure' ? 'The selected driver wins every session. Rivals take available places while staying below that final total. This is one example, not their maximum possible scores.' : preset === 'countback' ? 'An equal-points example won through a greater verified number of Grand Prix victories.' : 'Custom hypothetical results. Edit any event below; points and championship results update immediately.'}</p>
          <div className="f1-title-section-heading"><h3>Race-by-race outcomes</h3><button type="button" className="f1-button" onClick={() => setPending('reset')}>Reset scenario</button></div>
          <p className="f1-wdc-editor-note">Edit an event to assign finishes. An occupied position swaps drivers; multiple drivers may score zero. Unused places can be filled by eliminated drivers or remain unawarded for DNFs.</p>
          {!title.events.length ? <p>No sessions remain in this snapshot. The results reflect the published points and verified win countback.</p> : null}
          <div className="f1-wdc-events">{title.events.map(event => {
            const position = positions[event.id]?.[driverId] ?? 0;
            return <details key={event.id} open={expandedEvent === event.id}>
              <summary aria-expanded={expandedEvent === event.id} aria-controls={`${sectionId}-event-${event.id}`} onClick={e => { e.preventDefault(); setExpandedEvent(previous => previous === event.id ? undefined : event.id); }}><span><F1CountryFlag country={event.race.country} /><span>{event.race.name}{event.kind === 'sprint' ? ' · Sprint' : ''}<small>{dateFormat.format(new Date(`${event.date}T${event.time ?? '12:00:00Z'}`))} MYT{event.pending ? ' · Results pending' : ''}</small></span></span><strong>{position ? `P${position}` : 'No points'} · +{eventPoints(event, position)}</strong><span className="f1-wdc-edit-affordance">{expandedEvent === event.id ? 'Close ↑' : 'Edit results ↓'}</span></summary>
              <div id={`${sectionId}-event-${event.id}`} className="f1-wdc-event-editor">{drivers.map(row => <label key={row.id}><span>{row.name}{row.id === driverId ? ' · Selected' : ''}</span><select aria-label={`${row.name} at ${event.race.name}${event.kind === 'sprint' ? ' Sprint' : ''}`} value={positions[event.id]?.[row.id] ?? 0} onChange={e => { setPositions(previous => changeScenarioPosition(previous, event.id, row.id, Number(e.target.value))); setPreset('custom'); setAnnouncement('Finishes updated. Occupied scoring positions are swapped automatically.'); }}>{(event.kind === 'sprint' ? SPRINT_POINTS : GRAND_PRIX_POINTS).map((points, place) => <option key={place} value={place}>{place ? `P${place} · ${points} points` : 'No points / DNF'}</option>)}</select></label>)}</div>
              <div className="f1-wdc-race-reset"><span>Reset restores this event’s loaded preset.</span><button type="button" className="f1-button" onClick={() => { setPositions(previous => ({ ...previous, [event.id]: { ...baseline[event.id] } })); setPreset('custom'); setAnnouncement(`${event.race.name} reset to the loaded preset.`); }}>Reset this event</button></div>
            </details>;
          })}</div>
        </div>
        <div id={`${sectionId}-requirements-panel`} role="tabpanel" aria-labelledby={`${sectionId}-requirements`} hidden={tab !== 'requirements'} tabIndex={0}>
          <h3>Points requirements</h3>
          <div className="f1-wdc-requirement"><span>Minimum points if rivals score zero</span><strong>{lowest?.gained ?? '—'} <small>additional points</small></strong><p>{lowest ? `${lowest.final} final points is the lowest attainable outright points target. It only wins if all rivals stay below that final total.` : 'No outright points target is available. Check equal-points routes below.'} A zero-point target is conditional, not a guaranteed championship.</p></div>
          <p className="f1-wdc-intro">{targets.length} attainable scores that could beat or tie rivals’ current points. Load a total to see a concrete example. Tied targets retain the path with the most GP wins; deeper countback stays unresolved.</p>
          <label className="f1-wdc-filter">Filter by final points<input type="number" min="0" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Show all totals" /></label>
          <div className="f1-wdc-table-scroll" role="region" aria-label="All attainable WDC points targets"><table className="f1-wdc-table f1-wdc-targets-table"><caption className="sr-only">Personal points targets, conditional on rivals scoring zero</caption><thead><tr>{['Gain', 'Final points', 'Possible title route', 'Example'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{filteredTargets.map(row => <tr key={row.gained}><td data-label="Gain">+{row.gained}</td><th scope="row" data-label="Final points">{row.final}</th><td className="f1-wdc-target-route">{row.status === 'points' ? 'Outright points win' : row.status === 'wins' ? 'Race-win countback' : 'Tie · deeper countback needed'}<small>Up to {row.wins} additional GP wins</small></td><td><button type="button" className="f1-button" aria-label={`Load ${row.final} point example`} onClick={() => load('custom', row.positions)}>Load</button></td></tr>)}</tbody></table></div>{!filteredTargets.length ? <p>No attainable target matches these final points.</p> : null}
        </div>
        <details className="f1-wdc-rules"><summary>Scoring rules & assumptions</summary><p className="f1-source">Full-points results: GP 25–18–15–12–10–8–6–4–2–1; sprint 8–7–6–5–4–3–2–1. No fastest-lap bonus (2025 onwards). All title contenders are shown; eliminated drivers fill unused places and cannot win the championship. Equal points use verified GP wins; second places and deeper race countback, plus qualifying countback where the season requires it, stay unresolved without verified data. Cancellations, penalties, reduced points and driver changes are not simulated. <a href="https://www.fia.com/regulation/category/110" target="_blank" rel="noreferrer">FIA season regulations</a>.</p></details>
      </section>
      <aside ref={resultsRef} className="f1-wdc-results scrollbar-hidden" aria-label="Live championship results" tabIndex={0}>
        <div className="f1-title-section-heading"><h3>Championship results</h3><span>Live · hypothetical</span></div>
        <div className={`f1-wdc-champion f1-wdc-verdict f1-wdc-verdict-${result.status}`} role="status" aria-label="Championship result" aria-live="polite" aria-atomic="true">
          <span>{champion ? 'Simulated champion' : 'Simulated title status'}</span>
          <strong>{champion?.driver.name ?? resultLabel[result.status]}</strong>
          {champion ? <small>{champion.final} final points · {margin === undefined ? 'No remaining title rivals' : margin ? `${margin}-point winning margin` : 'Won on verified GP wins'}</small> : null}
          {champion?.driver.id !== driverId ? <p>{champion ? <strong>{resultLabel[result.status]}</strong> : null}{champion ? '. ' : ''}{result.reason}</p> : null}
        </div>
        <div className="f1-wdc-metrics"><div><span>Current points</span><strong>{driver.points}</strong></div><div><span>Simulated gain</span><strong>+{selected.gained}</strong></div><div><span>Projected final</span><strong>{selected.final}</strong></div></div>
        <details className="f1-wdc-final-standings" open={showStandings} onToggle={event => setShowStandings(event.currentTarget.open)}><summary>Final championship standings <span>{drivers.length} contenders</span></summary>
          <div className="f1-wdc-table-scroll" role="region" aria-label="Projected contender standings"><table className="f1-wdc-table f1-wdc-standings"><caption className="sr-only">Simulated championship points; tied rows require verified countback</caption><thead><tr>{['Contender', 'Current', 'Gained', 'Final', 'GP wins'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody ref={standingsRef}>{result.totals.map((row, index) => <tr key={row.driver.id} data-driver-id={row.driver.id} style={f1TeamStyle(row.driver.team, row.driver.teamId)} className={`${row.driver.id === driverId ? 'f1-wdc-selected-row' : ''} ${row.driver.id === champion?.driver.id ? 'f1-wdc-champion-row' : ''}`}><th scope="row"><div className="f1-wdc-person"><span className="f1-wdc-standing-rank" aria-hidden="true">{index + 1}</span><F1Media type="driver" id={row.driver.id} name={row.driver.name} /><span><F1DriverLink id={row.driver.id} name={row.driver.name} /><small><F1TeamLink id={row.driver.teamId} name={row.driver.team} logo={false} /></small>{row.driver.id === driverId ? <small className="f1-wdc-standing-selected">Selected driver</small> : null}</span></div></th><td data-label="Current">{row.driver.points}</td><td data-label="Gained">+{row.gained}</td><td data-label="Final"><strong>{row.final}<span className="f1-wdc-compact-unit"> pts</span></strong><F1PointsRange earned={row.driver.points} available={row.gained} scale={pointsScale} compact label={`${row.driver.name}: ${row.driver.points} current plus ${row.gained} simulated points`} /><small className="f1-wdc-compact-points" aria-label={`${row.driver.points} current points plus ${row.gained} simulated gain`}>{row.driver.points} + {row.gained}</small></td><td data-label="GP wins">{row.wins ?? 'Unknown'}</td></tr>)}</tbody></table></div>
          <details className="f1-wdc-standings-breakdown"><summary>Points breakdown &amp; GP wins</summary><table className="f1-wdc-table f1-wdc-breakdown-table"><caption className="sr-only">Detailed simulated championship points and GP wins</caption><thead><tr>{['Contender', 'Current', 'Gained', 'Final', 'GP wins'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{result.totals.map(row => <tr key={row.driver.id}><th scope="row">{row.driver.name}</th><td>{row.driver.points}</td><td>+{row.gained}</td><td>{row.final}</td><td>{row.wins ?? 'Unknown'}</td></tr>)}</tbody></table><p className="f1-wdc-table-note">GP wins include current verified wins and simulated race victories. Equal points and wins require deeper countback; tied row order is not a confirmed classification.</p></details>
          <p className="f1-wdc-table-note f1-wdc-standing-mobile-note">GP wins include current verified wins and simulated race victories. Equal points and wins require deeper countback; tied row order is not a confirmed classification.</p>
          {result.totals.some((row, index) => index > 0 && row.final === result.totals[index - 1].final) ? <p className="f1-wdc-table-note f1-wdc-standing-tie-note">Tied row order remains provisional until countback is verified.</p> : null}
        </details>
        <details className="f1-wdc-limits"><summary>Rival scoring limits</summary><p>For an outright points win at {selected.final}, every rival must finish below {selected.final}. These are conditional limits.</p><ul>{rivals.map(rival => <li key={rival.id}><span>{rival.name}</span><strong>{selected.final > rival.points ? `< ${selected.final} final points · gain < ${Number((selected.final - rival.points).toFixed(2))}` : `Already on ${rival.points} · cannot be beaten outright at this target`}</strong></li>)}</ul></details>
      </aside>
    </div>
    <span className="f1-wdc-scroll-fade f1-wdc-scroll-fade-config" aria-hidden="true" hidden={!moreContent.config} />
    <span className="f1-wdc-scroll-fade f1-wdc-scroll-fade-results" aria-hidden="true" hidden={!moreContent.results} />
    <span className="f1-wdc-scroll-fade f1-wdc-scroll-fade-workspace" aria-hidden="true" hidden={!moreContent.workspace} />
    </div>
    <span className="sr-only" role="status">{announcement}</span>
  </dialog>;
}
