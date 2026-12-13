import { LoadingLabel, LoadingSpinner } from '../common/LoadingIndicator';
import { useEffect, useState } from 'react';
import type { F1Resource, F1ResourceTab } from '@/src/types/f1';
import { fetchF1Resource } from '@/src/utils/f1Api';
import { isRaceInSession } from '@/src/utils/f1RaceStatus';
import { F1Countdown } from './F1Countdown';
import { F1CountryFlag } from './F1CountryFlag';
import { F1Media } from './F1Media';
import { f1TeamStyle } from '@/src/utils/f1TeamTheme';

type ResourceState = { resource?: F1Resource; loading: boolean; error?: string };
const RESOURCES: F1ResourceTab[] = ['calendar', 'drivers', 'teams'];
const DATE_SHORT = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' });
const DATE = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
const TIME = new Intl.DateTimeFormat('en-MY', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' });
const YEAR = new Intl.DateTimeFormat('en-CA', { year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });

export function F1DashboardCard({ onOpen }: { onOpen: (tab: F1ResourceTab) => void }) {
  const [now, setNow] = useState(Date.now);
  const [showStatus, setShowStatus] = useState(false);
  const season = String(new Date(now).getFullYear());
  const [resources, setResources] = useState<Record<F1ResourceTab, ResourceState>>({
    calendar: { loading: true }, drivers: { loading: true }, teams: { loading: true },
  });

  useEffect(() => {
    let active = true;
    const update = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      for (const id of RESOURCES) {
        void fetchF1Resource(season, id).then((resource) => {
          if (active) setResources((previous) => ({ ...previous, [id]: { resource, loading: false, error: resource.error } }));
        }).catch((error: unknown) => {
          if (active) setResources((previous) => ({ ...previous, [id]: {
            resource: previous[id].resource, loading: false,
            error: error instanceof Error ? error.message : 'F1 data is unavailable.',
          } }));
        });
      }
    };
    update();
    const timer = window.setInterval(update, 60_000);
    const clock = window.setInterval(() => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    }, 1000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    window.addEventListener('online', update);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.clearInterval(clock);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
      window.removeEventListener('online', update);
    };
  }, [season]);

  const calendar = resources.calendar;
  const races = calendar.resource?.data.races ?? [];
  const nextRace = races.find((race) => isRaceInSession(race, now, calendar.resource, calendar.error)
    || (!race.winner && !race.session?.cancelled && Date.parse(`${race.date}T${race.time ?? '23:59:59Z'}`) > now));
  const inSession = nextRace ? isRaceInSession(nextRace, now, calendar.resource, calendar.error) : false;
  const raceDate = nextRace ? new Date(`${nextRace.date}T${nextRace.time ?? '12:00:00Z'}`) : undefined;
  const checks = RESOURCES.flatMap((id) => resources[id].resource ? [Date.parse(resources[id].resource!.fetchedAt)] : []);
  const oldestCheck = checks.length ? new Date(Math.min(...checks)) : undefined;
  const hasWarning = RESOURCES.some((id) => resources[id].error || resources[id].resource?.data.warning
    || (resources[id].resource?.saved && now - Date.parse(resources[id].resource!.fetchedAt) > 120_000));
  const checking = RESOURCES.some((id) => resources[id].loading);
  const refreshDescription = `${oldestCheck ? `Checked ${DATE.format(oldestCheck)} · ${TIME.format(oldestCheck)} MYT. ` : ''}Updates every minute while you're here.`;

  return <section className="dashboard-module-card dashboard-f1-card" aria-labelledby="dashboard-f1-title">
    <div className="dashboard-module-heading">
      <div className="module-title-wrap">
        <div className="dashboard-f1-eyebrow-row">
          <p>Formula 1 · MYT</p>
          <button type="button" className={`dashboard-f1-status${hasWarning ? ' dashboard-f1-status-warning' : ''}`} title={refreshDescription} aria-label="F1 data status" aria-expanded={showStatus} aria-controls="dashboard-f1-data-status" onClick={() => setShowStatus((previous) => !previous)}>
            {checking ? <LoadingSpinner /> : <i className="dashboard-f1-status-dot" aria-hidden="true" />}<span>{hasWarning ? 'Limited' : checking ? 'Checking' : oldestCheck ? 'Data connected' : 'Unavailable'}</span>{hasWarning ? <small> · cached</small> : null}
          </button>
          <div id="dashboard-f1-data-status" className="dashboard-f1-status-popover" hidden={!showStatus}>
            <p>{refreshDescription}</p>
            <p>Data availability does not confirm a race is running. Race windows follow the published schedule.</p>
            {RESOURCES.map((id) => {
              const state = resources[id];
              const warning = state.error ?? state.resource?.data.warning;
              return warning || state.resource?.saved ? <div key={id}>
                <strong>{id === 'calendar' ? 'Calendar' : id === 'drivers' ? 'Drivers' : 'Teams'}</strong>
                {state.resource && (state.error || state.resource.saved) ? <small>Saved data</small> : null}
                {warning ? <p className="dashboard-f1-warning">{warning}</p> : null}
              </div> : null;
            })}
          </div>
        </div>
        <h2 id="dashboard-f1-title">Your F1 snapshot</h2>
      </div>
      <button type="button" aria-label="Open F1 details" onClick={() => onOpen('drivers')}>View details <span aria-hidden="true">→</span></button>
    </div>
    <div className="dashboard-f1-next-race">
      <div className="dashboard-f1-race-label">
        <span className="dashboard-f1-label">{inSession ? 'Scheduled race window' : 'Next Grand Prix'} · {season}</span>
      </div>
      {nextRace && raceDate ? <>
        <button type="button" className="dashboard-f1-race-name" onClick={() => onOpen('calendar')}>
          <F1CountryFlag country={nextRace.country} />{nextRace.name}
        </button>
        <span className="dashboard-f1-race-date">{(YEAR.format(raceDate) === YEAR.format(now) ? DATE_SHORT : DATE).format(raceDate)} · {nextRace.time ? TIME.format(raceDate) : 'Time TBC'}</span>
        {inSession ? <small className="dashboard-f1-event-state">Within the scheduled session · track activity unconfirmed</small> : <F1Countdown key={`${season}-${nextRace.round}`} race={nextRace} onStartReached={setNow} compact />}
      </> : <strong className="dashboard-f1-empty">{calendar.loading ? <LoadingLabel>Loading race calendar…</LoadingLabel> : calendar.error && !calendar.resource ? 'Calendar unavailable' : races.length ? 'No upcoming races' : 'No races published yet'}</strong>}
    </div>
    <dl className="dashboard-f1-leaders">
      {(['drivers', 'teams'] as const).map((id) => {
        const state = resources[id];
        const leader = state.resource?.data.standings.find((row) => row.position === '1');
        return <div className="dashboard-f1-leader f1-team-themed" style={f1TeamStyle(id === 'drivers' ? leader?.team : leader?.name, id === 'drivers' ? leader?.teamId : leader?.id)} key={id}>
          <dt>{id === 'drivers' ? 'Driver leader' : 'Team leader'}</dt>
          <dd>
            {leader ? <>
              <div className="dashboard-f1-person">
                <F1Media key={leader.id} type={id === 'drivers' ? 'driver' : 'team'} id={leader.id} name={leader.name} />
                <strong>{leader.name}</strong><span>{leader.points} pts</span>
              </div>
              <small className="dashboard-f1-source">{state.resource?.data.raceName ? `Through ${state.resource.data.raceName}` : state.resource?.data.round ? `Through round ${state.resource.data.round}` : 'Published standings'}</small>
            </> : <strong className="dashboard-f1-empty">{state.loading ? <LoadingLabel>Loading…</LoadingLabel> : state.error ? 'Unavailable' : 'No standings yet'}</strong>}
          </dd>
        </div>;
      })}
    </dl>
  </section>;
}
