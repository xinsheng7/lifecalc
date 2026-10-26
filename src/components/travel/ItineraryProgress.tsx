import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import type { ItineraryStop } from '@/src/types/travel';
import { formatCurrency } from '@/src/utils/formatters';

type PlanningTask = 'nights' | 'journeys' | 'sights';
export function ItineraryProgress({ stops, budgetNights, nightlyStayCostMyr, fares, journeyCount, completedJourneys, onTask }: {
  stops: ItineraryStop[]; budgetNights: number; nightlyStayCostMyr: number; fares: number[]; journeyCount: number;
  completedJourneys: number; onTask: (task: PlanningTask) => void;
}) {
  const nights = stops.reduce((sum, stop) => sum + stop.nights, 0);
  const stay = stops.reduce((sum, stop) => sum + stop.nights * (stop.estimatedNightlyStayMyr ?? nightlyStayCostMyr), 0);
  const fare = fares.reduce((sum, value) => sum + value, 0);
  const tasks: { id: PlanningTask; label: string; complete: boolean }[] = [
    { id: 'nights', label: `Allocate ${budgetNights} budgeted nights`, complete: stops.length > 0 && nights === budgetNights },
    { id: 'journeys', label: journeyCount ? `Estimate ${journeyCount} journeys` : 'Add a journey', complete: journeyCount > 0 && completedJourneys === journeyCount },
    { id: 'sights', label: 'Add sightseeing plans', complete: stops.length > 0 && stops.every(stop => Boolean(stop.highlights?.trim())) },
  ];
  const completed = tasks.filter(task => task.complete).length;
  const amount = (value: number) => <dd style={{ fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(12, formatCurrency(value).length)} * 1.7), 22px)` }}>{formatCurrency(value)}</dd>;
  return <section className="card japan-trip-progress" aria-labelledby="japan-progress-title">
    <div className="japan-progress-heading"><h2 id="japan-progress-title">Trip planning progress</h2><span className="japan-task-count" aria-label={`${completed} of 3 planning tasks complete`}>{completed} / 3</span><InfoTooltip label="About route budget estimates" explanation="Complete each task by allocating the budgeted nights, adding duration, fare and transfer estimates to every journey, and adding sights to every stop. Stay plan uses planned nights × the nightly estimate for all rooms. Fares include only current journeys with saved per-person estimates and may be partial. These estimates never change the trip budget." /></div>
    <progress aria-label="Planning tasks complete" max="3" value={completed} />
    <ul className="japan-planning-tasks">{tasks.map(task => <li key={task.id}><button type="button" onClick={() => onTask(task.id)}><span className={task.complete ? 'japan-task-indicator is-complete' : 'japan-task-indicator'} aria-label={task.complete ? 'Complete' : 'To do'}>{task.complete ? '✓' : ''}</span><span>{task.label}</span><span aria-hidden="true">›</span></button></li>)}</ul>
    {nights > budgetNights ? <p className="japan-progress-warning">{nights - budgetNights} {nights - budgetNights === 1 ? 'night' : 'nights'} above budget</p> : null}
    <details className="japan-progress-details"><summary>Route budget & allocation</summary>
      <p className="japan-progress-nights"><strong>{nights} / {budgetNights}</strong> nights allocated</p>
      <dl className="japan-route-budget"><div><dt>Stay plan · all rooms</dt>{amount(stay)}</div><div><dt>Fares · per person</dt>{fares.length ? amount(fare) : <dd className="japan-progress-unset">Not set</dd>}</div></dl>
      <p className="japan-progress-coverage">{fares.length} / {journeyCount} journeys priced</p>
    </details>
  </section>;
}
