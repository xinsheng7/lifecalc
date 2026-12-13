import type { JourneyEstimate } from '@/src/types/travel';

export function JourneyPlanEstimate({ id, estimate = {}, onChange }: { id: string; estimate?: JourneyEstimate; onChange: (estimate: JourneyEstimate) => void }) {
  const fields = [['durationMinutes', 'Duration', 'min'], ['fareMyr', 'Fare / person', 'RM'], ['transfers', 'Transfers', 'chg']] as const;
  return <div className="japan-journey-estimate">
    <div className="japan-journey-estimate-inputs">{fields.map(([field, label, unit]) => <div className="input-group" key={field}>
      <label className="input-label" htmlFor={`journey-${id}-${field}`}>{label}</label><span className="input-control">{field === 'fareMyr' ? <span className="input-affix input-prefix">MYR</span> : null}<input id={`journey-${id}-${field}`} type="number" inputMode={field === 'fareMyr' ? 'decimal' : 'numeric'} min="0" step={field === 'fareMyr' ? '.01' : '1'} value={estimate[field] ?? ''} placeholder="—" onChange={event => {
        const next = { ...estimate };
        if (event.currentTarget.value === '') delete next[field];
        else { const value = event.currentTarget.valueAsNumber; if (!Number.isFinite(value) || value < 0 || (field !== 'fareMyr' && !Number.isInteger(value))) return; next[field] = value; }
        onChange(next);
      }} />{field !== 'fareMyr' ? <span className="input-affix input-suffix">{unit}</span> : null}</span>
    </div>)}</div>
  </div>;
}
