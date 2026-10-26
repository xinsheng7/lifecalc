import type { TravelBudgetState } from '@/src/types/travel';
import { TRIP_PRESETS } from '@/src/utils/travelCalculator';

interface TripPresetsBarProps {
  onSelectPreset: (preset: TravelBudgetState) => void;
  activeDestination?: string;
}

export function TripPresetsBar({ onSelectPreset, activeDestination }: TripPresetsBarProps) {
  return (
    <details className="trip-presets-container" aria-label="Trip presets">
      <summary className="trip-presets-label">Start from a preset <span>5 trip ideas</span></summary>
      <div className="trip-presets-row" role="group">
        {TRIP_PRESETS.map((preset) => {
          const isActive = activeDestination === preset.state.destinationName;
          return (
            <button
              key={preset.id}
              type="button"
              className={isActive ? 'preset-chip preset-chip-active' : 'preset-chip'}
              onClick={() => onSelectPreset(preset.state)}
              title={preset.description}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </details>
  );
}
