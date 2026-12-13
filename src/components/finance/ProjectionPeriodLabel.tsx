// Approximate ages: the user supplied their current age, not a birth date.
const CURRENT_AGE = 23;

export function projectionAgeLabel(months: number) {
  return `Age ${CURRENT_AGE + Math.floor(months / 12)}`;
}

export function ProjectionPeriodLabel({ shortLabel, months }: { shortLabel: string; months: number }) {
  return <span className="projection-period-label"><span>{shortLabel}</span><small title={`Approximate age, starting from age ${CURRENT_AGE}`}>{projectionAgeLabel(months)}</small></span>;
}
