import { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Sparkles } from 'lucide-react';
import { formatLeaveRange } from '@/src/data/workLeave';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_WORK_LOG_STATE, normalizeWorkLogState } from '@/src/state/defaults';
import type { TravelBudgetState } from '@/src/types/travel';
import type { WorkLeaveEntry, WorkLogState } from '@/src/types/work';
import { addDaysIso, calculateTripLeaveAlignment } from '@/src/utils/travelPlanner';

interface TripLeaveCardProps {
  budget: TravelBudgetState;
  onChangeBudget: (update: (current: TravelBudgetState) => TravelBudgetState) => void;
}

export function TripLeaveCard({ budget, onChangeBudget }: TripLeaveCardProps) {
  const [workLog, setWorkLog] = useLocalStorage<WorkLogState>(
    'lifecalc.workLog',
    DEFAULT_WORK_LOG_STATE,
    normalizeWorkLogState,
  );
  const [statusMessage, setStatusMessage] = useState('');

  const alignment = useMemo(
    () =>
      calculateTripLeaveAlignment({
        startDate: budget.startDate,
        endDate: budget.endDate,
        workLog,
      }),
    [budget.startDate, budget.endDate, workLog],
  );

  const handleStartChange = (nextStart: string) => {
    setStatusMessage('');
    onChangeBudget(current => {
      if (!nextStart) {
        const next = { ...current };
        delete next.startDate;
        delete next.endDate;
        return next;
      }
      const autoEnd = current.endDate && current.endDate >= nextStart
        ? current.endDate
        : addDaysIso(nextStart, Math.max(0, current.durationDays - 1));
      return { ...current, startDate: nextStart, endDate: autoEnd };
    });
  };

  const handleEndChange = (nextEnd: string) => {
    setStatusMessage('');
    onChangeBudget(current => {
      if (!nextEnd) {
        const next = { ...current };
        delete next.endDate;
        return next;
      }
      const nextStart = current.startDate && current.startDate <= nextEnd
        ? current.startDate
        : nextEnd;
      return { ...current, startDate: nextStart, endDate: nextEnd };
    });
  };

  const handleSyncDuration = () => {
    if (!alignment.hasDates || alignment.calendarDays < 1) return;
    onChangeBudget(current => ({
      ...current,
      durationDays: alignment.calendarDays,
      durationNights: Math.max(0, alignment.calendarDays - 1),
    }));
    setStatusMessage(`Synced trip duration to ${alignment.calendarDays} days / ${Math.max(0, alignment.calendarDays - 1)} nights.`);
  };

  const handleAddToWorkAl = async () => {
    if (!alignment.hasDates || !alignment.startDate || !alignment.endDate) return;
    const label = budget.destinationName.trim() || 'Travel trip';
    const confirmed = window.confirm(
      `Add ${formatLeaveRange(alignment.startDate, alignment.endDate)} (${alignment.alDaysRequired} AL ${alignment.alDaysRequired === 1 ? 'day' : 'days'}) for "${label}" to your Work Annual Leave Calendar?`,
    );
    if (!confirmed) return;

    const entry: WorkLeaveEntry = {
      id: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `leave-${crypto.randomUUID()}`
        : `leave-${Date.now()}`,
      startDate: alignment.startDate,
      endDate: alignment.endDate,
      note: label,
    };
    await setWorkLog(current => ({
      ...current,
      leaveEntries: [...(current.leaveEntries ?? []), entry],
    }));
    setStatusMessage(`Added "${label}" to Work Annual Leave Calendar.`);
  };

  const applySuggestion = (startDate: string, endDate: string) => {
    setStatusMessage('');
    onChangeBudget(current => ({ ...current, startDate, endDate }));
  };

  const durationDiffers = alignment.hasDates && alignment.calendarDays !== budget.durationDays;

  return (
    <section className="travel-leave-card" aria-labelledby="travel-leave-title">
      <div className="card-header">
        <div>
          <p className="eyebrow">Work leave alignment</p>
          <h2 id="travel-leave-title">Trip dates and annual leave</h2>
        </div>
        <span className="travel-leave-balance-pill">
          <CalendarDays size={14} aria-hidden="true" />
          <span>{alignment.remainingAlBeforeTrip} AL days left</span>
        </span>
      </div>

      <div className="travel-leave-date-grid">
        <label className="travel-leave-field" htmlFor="travel-start-date">
          <span>Departure date</span>
          <input
            id="travel-start-date"
            type="date"
            value={budget.startDate ?? ''}
            onChange={e => handleStartChange(e.currentTarget.value)}
          />
        </label>
        <label className="travel-leave-field" htmlFor="travel-end-date">
          <span>Return date</span>
          <input
            id="travel-end-date"
            type="date"
            min={budget.startDate || undefined}
            value={budget.endDate ?? ''}
            onChange={e => handleEndChange(e.currentTarget.value)}
          />
        </label>
      </div>

      {alignment.hasDates ? (
        <>
          <dl className="travel-leave-metrics">
            <div>
              <dt>AL required</dt>
              <dd>{alignment.alDaysRequired} {alignment.alDaysRequired === 1 ? 'day' : 'days'}</dd>
            </div>
            <div>
              <dt>Weekends + holidays</dt>
              <dd>{alignment.weekendDays + alignment.publicHolidayDays} days</dd>
            </div>
            <div>
              <dt>Remaining AL after</dt>
              <dd className={alignment.remainingAlAfterTrip < 0 ? 'travel-over-budget' : undefined}>
                {alignment.remainingAlAfterTrip} days
              </dd>
            </div>
          </dl>

          <div className="travel-leave-actions">
            {durationDiffers && (
              <button type="button" className="ui-button ui-secondary" onClick={handleSyncDuration}>
                Sync budget to {alignment.calendarDays} days
              </button>
            )}
            {alignment.alreadyBookedInWork ? (
              <span className="travel-leave-booked-badge">
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>Booked in Work AL Calendar</span>
              </span>
            ) : (
              <button type="button" className="ui-button ui-secondary" onClick={() => void handleAddToWorkAl()}>
                Add to Work AL Calendar
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="ui-description">
          Set departure and return dates to see exact AL days required after weekends and Malaysian public holidays from your Work workspace.
        </p>
      )}

      {alignment.suggestions.length > 0 && (
        <details className="travel-leave-suggestions">
          <summary>
            <Sparkles size={14} aria-hidden="true" />
            <span>Best upcoming Malaysian holiday bridge windows</span>
          </summary>
          <ul className="travel-leave-suggestion-list">
            {alignment.suggestions.map(s => (
              <li key={s.id}>
                <div>
                  <strong>{formatLeaveRange(s.breakStartDate, s.breakEndDate)}</strong>
                  <small>
                    {s.alDays} AL {s.alDays === 1 ? 'day' : 'days'} for {s.consecutiveDaysOff} days off ({s.holidayNames.join(', ')})
                  </small>
                </div>
                <button
                  type="button"
                  className="ui-button ui-secondary"
                  onClick={() => applySuggestion(s.breakStartDate, s.breakEndDate)}
                >
                  Use dates
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {statusMessage && (
        <p className="travel-leave-status" role="status" aria-live="polite">
          {statusMessage}
        </p>
      )}
    </section>
  );
}
