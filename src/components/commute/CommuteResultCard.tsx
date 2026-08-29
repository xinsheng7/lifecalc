import type { CommuteComparison } from '@/src/types/commute';
import { evaluateCommuteVerdict } from '@/src/utils/commuteCalculator';
import { formatCurrency, formatNumber } from '@/src/utils/formatters';

function routeName(comparison: CommuteComparison) {
  return comparison.fasterRoute?.name.trim() || 'The faster route';
}

export function CommuteResultCard({
  comparison,
  hourlyTimeValue,
}: {
  comparison: CommuteComparison;
  hourlyTimeValue?: number;
}) {
  const verdict = evaluateCommuteVerdict(comparison, hourlyTimeValue);

  if (comparison.outcome === 'same-time') {
    return (
      <section className="commute-hero commute-hero-neutral" aria-live="polite">
        <div className="hero-message-wide">
          <p className="hero-label">No time difference</p>
          <strong className="hero-statement">Both routes take the same amount of time.</strong>
          <p>Use the trip comparison below to choose the lower-cost option.</p>
        </div>
      </section>
    );
  }

  if (comparison.outcome === 'faster-cheaper') {
    return (
      <section className="commute-hero commute-hero-win" aria-live="polite">
        <div>
          <p className="hero-label">Clear winner</p>
          <strong className="hero-statement">{routeName(comparison)} is both cheaper and faster.</strong>
        </div>
        <div className="hero-divider" aria-hidden="true" />
        <div className="hero-highlight">
          <p>Every trip saves</p>
          <strong>{formatNumber(comparison.timeSavedMinutes, 0)} min</strong>
          <small>and {formatCurrency(Math.abs(comparison.extraCost))} in cash cost</small>
        </div>
      </section>
    );
  }

  if (comparison.outcome === 'faster-same-cost') {
    return (
      <section className="commute-hero commute-hero-win" aria-live="polite">
        <div>
          <p className="hero-label">Same cash cost</p>
          <strong className="hero-statement">{routeName(comparison)} gets you there sooner.</strong>
        </div>
        <div className="hero-divider" aria-hidden="true" />
        <div className="hero-highlight">
          <p>You save</p>
          <strong>{formatNumber(comparison.timeSavedMinutes, 0)}<span>minutes</span></strong>
          <small>at no extra cash cost</small>
        </div>
      </section>
    );
  }

  const isWorthIt = verdict.status === 'worth-it';
  const isNotWorthIt = verdict.status === 'not-worth-it';

  return (
    <section className={`commute-hero ${isWorthIt ? 'commute-hero-worth-it' : isNotWorthIt ? 'commute-hero-not-worth-it' : ''}`.trim()} aria-live="polite">
      <div>
        <p className="hero-label">{routeName(comparison)} saves</p>
        <strong className="hero-time">{formatNumber(comparison.timeSavedMinutes, 0)}<span>minutes</span></strong>
        <p className="hero-cost">but costs <b>+ {formatCurrency(comparison.extraCost)}</b> per trip</p>
      </div>
      <div className="hero-divider" aria-hidden="true" />
      <div className="hero-highlight">
        <p>You are paying</p>
        <strong>{formatCurrency(comparison.costPerHourSaved ?? 0)}<span>/ hour</span></strong>
        <small>for the time you save</small>
        {verdict.status !== 'no-benchmark' ? (
          <div className={`hero-verdict-tag hero-verdict-${verdict.status}`}>
            <strong>{verdict.label}</strong>
            <span>{verdict.summary}</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}
