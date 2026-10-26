import type { F1Race } from '@/src/types/f1';
import { F1CountryFlag } from './F1CountryFlag';
import { F1TeamLink } from './F1TeamLink';
import { F1DriverLink } from './F1DriverLink';
import { F1Media } from './F1Media';
import { f1TeamStyle } from '@/src/utils/f1TeamTheme';

const DATE = new Intl.DateTimeFormat('en-MY', { day: '2-digit', month: 'short', timeZone: 'Asia/Kuala_Lumpur' });
export function F1RaceResultsTable({ races, season }: { races: F1Race[]; season: string }) {
  if (!races.length) return <div className="f1-empty"><strong>No completed races yet.</strong><p>Results will appear after each Grand Prix or sprint.</p></div>;
  return <table className="f1-results-table">
    <caption className="sr-only">{season} Grand Prix and sprint results · dates in Malaysia time</caption>
    <colgroup><col className="f1-results-col-race" /><col className="f1-results-col-date" /><col className="f1-results-col-winner" /><col className="f1-results-col-team" /><col className="f1-results-col-laps" /><col className="f1-results-col-time" /></colgroup>
    <thead><tr>{['Grand Prix', 'Date', 'Winner', 'Team', 'Laps', 'Time'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{races.map(race => <tr key={`${race.round}-${race.kind ?? 'race'}`} className={race.winner?.team ? 'f1-team-themed' : undefined} style={race.winner?.team ? f1TeamStyle(race.winner.team) : undefined}>
      <th scope="row"><div className="f1-results-identity"><F1CountryFlag country={race.country} /><span title={race.name}>{race.name.replace(/\s+Grand Prix\b/i, '')}</span></div></th>
      <td className="f1-results-date" title={race.time ? `${race.date} · ${race.time} UTC` : race.date}><time dateTime={`${race.date}T${race.time ?? '12:00:00Z'}`}>{DATE.format(new Date(`${race.date}T${race.time ?? '12:00:00Z'}`))}</time></td>
      <td className="f1-results-winner" data-label="Winner">{race.winner ? <div className="f1-results-identity"><F1Media key={race.winner.id ?? race.winner.name} type="driver" id={race.winner.id} name={race.winner.name} /><span className="f1-results-winner-copy"><F1DriverLink id={race.winner.id} name={race.winner.name}>{race.winner.name === 'Andrea Kimi Antonelli' ? 'Kimi Antonelli' : race.winner.name}</F1DriverLink>{race.winner.team ? <small className="f1-results-mobile-team"><F1TeamLink name={race.winner.team} /></small> : null}</span></div> : <span className="f1-results-pending">Result pending</span>}</td>
      <td className="f1-results-team">{race.winner?.team ? <div className="f1-results-identity"><F1TeamLink name={race.winner.team} /></div> : '—'}</td>
      <td className="f1-results-laps" data-label="Laps">{race.winner?.laps ?? '—'}</td>
      <td className="f1-results-time" data-label="Time">{race.winner?.time ?? '—'}</td>
    </tr>)}</tbody>
  </table>;
}
