import { LoadingLabel } from '../common/LoadingIndicator';
import { useEffect, useId, useState } from 'react';
import type { F1CircuitHistory } from '@/src/types/f1Circuit';
import { fetchCircuitHistory } from '@/src/utils/f1CircuitApi';
import { F1DriverLink } from './F1DriverLink';
import { F1TeamLink } from './F1TeamLink';
import { F1Media } from './F1Media';

const winnerDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export function F1TrackWinners({ circuitId }: { circuitId: string }) {
  const headingId = useId();
  const [data, setData] = useState<F1CircuitHistory>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    fetchCircuitHistory(circuitId).then(history => { if (active) setData(history); }, reason => { if (active) setError(reason instanceof Error && reason.name !== 'TimeoutError' ? reason.message : 'Recent winners could not be loaded. Please try again.'); });
    return () => { active = false; };
  }, [circuitId, attempt]);
  return <section className="f1-track-winners" aria-labelledby={headingId} aria-busy={!data && !error}>
    <h3 id={headingId}>Recent winners</h3>
    <p className="f1-track-winners-intro">Up to five recent published Grand Prix wins at this circuit. Sprints excluded.</p>
    {!data && !error ? <p role="status"><LoadingLabel>Loading recent winners…</LoadingLabel></p> : error ? <div className="f1-track-winners-error" role="status"><p>{error}</p><button type="button" className="f1-button" onClick={() => { setError(undefined); setAttempt(value => value + 1); }}>Retry recent winners</button></div> : data?.winners.length ? <ol className="f1-track-winners-list">{data.winners.map(winner => <li key={`${winner.season}-${winner.round}`}>
      <div className="f1-track-winner-year"><strong>{winner.season}</strong><time dateTime={winner.date}>{winnerDate.format(new Date(`${winner.date}T12:00:00Z`))}</time></div>
      <F1Media type="driver" id={winner.driver.id} name={winner.driver.name} />
      <div className="f1-track-winner-copy"><strong><F1DriverLink id={winner.driver.id} name={winner.driver.name} /></strong>{winner.team ? <F1TeamLink id={winner.team.id} name={winner.team.name} logo={false} /> : <small>Team not published</small>}{data.winners.some(other => other !== winner && other.season === winner.season) ? <small>{winner.race}</small> : null}</div>
    </li>)}</ol> : <p>No published Grand Prix winners are available for this circuit yet.</p>}
    <small className="f1-track-winners-source">Results: <a href={`https://api.jolpi.ca/ergast/f1/circuits/${encodeURIComponent(circuitId)}/results/1/`} target="_blank" rel="noopener noreferrer">Jolpica race archive ↗</a> · Race layouts may have changed.</small>
  </section>;
}
