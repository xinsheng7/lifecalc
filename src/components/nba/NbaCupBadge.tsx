import { Trophy } from 'lucide-react';

export function NbaCupBadge({ label, showLabel = false }: { label: string; showLabel?: boolean }) {
  if (showLabel) {
    return (
      <span className="nba-cup-chip">
        <Trophy className="nba-cup-icon" size={14} strokeWidth={2.1} aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="nba-cup-badge" role="img" aria-label={label} title={label}>
      <Trophy className="nba-cup-icon" size={14} strokeWidth={2.1} aria-hidden="true" />
    </span>
  );
}
