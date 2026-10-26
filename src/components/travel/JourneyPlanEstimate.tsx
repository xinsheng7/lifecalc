import type { JourneyEstimate } from '@/src/types/travel';
import { formatCurrency } from '@/src/utils/formatters';

export function JourneyPlanEstimate({ id, estimate = {}, onChange }: { id: string; estimate?: JourneyEstimate; onChange: (estimate: JourneyEstimate) => void }) {
  const fields = [['durationMinutes', 'Travel time estimate', 'min'], ['fareMyr', 'Fare estimate per person', 'RM'], ['transfers', 'Transfer count estimate', 'changes']] as const;
  const hasEstimate = fields.some(([field]) => estimate[field] !== undefined);
  return <div className="japan-journey-estimate">
    {hasEstimate ? <dl className={`japan-journey-comparison${(estimate.fareMyr !== undefined && formatCurrency(estimate.fareMyr).length > 12) || String(estimate.durationMinutes ?? '').length > 9 || String(estimate.transfers ?? '').length > 9 ? ' has-long-value' : ''}`}><div><dt>Duration</dt><dd>{estimate.durationMinutes === undefined ? 'Not set' : `${estimate.durationMinutes} min`}</dd></div><div><dt>Fare / person</dt><dd style={estimate.fareMyr === undefined ? undefined : { whiteSpace: 'nowrap', fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(8, formatCurrency(estimate.fareMyr).length)} * 1.7), 22px)` }}>{estimate.fareMyr === undefined ? 'Not set' : formatCurrency(estimate.fareMyr)}</dd></div><div><dt>Transfers</dt><dd>{estimate.transfers === undefined ? 'Unverified' : estimate.transfers === 0 ? 'Direct' : String(estimate.transfers)}</dd></div></dl> : <div className="japan-journey-empty"><strong>Journey estimates not added</strong><p>Add duration, fare and transfer details to complete this route.</p></div>}
    {hasEstimate ? <span className="japan-estimate-source">Your planning estimates</span> : null}
    <details><summary>{hasEstimate ? 'Edit journey estimates' : '+ Add estimates'}</summary><div className="japan-journey-estimate-inputs">{fields.map(([field, label, unit]) => <div className="input-group" key={field}>
      <label className="input-label" htmlFor={`journey-${id}-${field}`}>{label}</label><span className="input-control">{field === 'fareMyr' ? <span className="input-affix input-prefix">MYR</span> : null}<input id={`journey-${id}-${field}`} type="number" inputMode={field === 'fareMyr' ? 'decimal' : 'numeric'} min="0" step={field === 'fareMyr' ? '.01' : '1'} value={estimate[field] ?? ''} placeholder="Not added" onChange={event => {
        const next = { ...estimate };
        if (event.currentTarget.value === '') delete next[field];
        else { const value = event.currentTarget.valueAsNumber; if (!Number.isFinite(value) || value < 0 || (field !== 'fareMyr' && !Number.isInteger(value))) return; next[field] = value; }
        onChange(next);
      }} />{field !== 'fareMyr' ? <span className="input-affix input-suffix">{unit}</span> : null}</span>
    </div>)}</div><p className="travel-itinerary-note">Your planning estimates, not verified timetables or fares. Fare is per person. Include airport access and waiting where needed. These values never change the budget.</p></details>
  </div>;
}
