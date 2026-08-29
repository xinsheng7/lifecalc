import { NumberInput } from '@/src/components/common/NumberInput';
import { TextInput } from '@/src/components/common/TextInput';
import type { RegionalTransportComparison, RegionalTransportState } from '@/src/types/travel';
import { formatCurrency, formatHoursAndMinutes } from '@/src/utils/formatters';
import { ROUTE_PRESETS } from '@/src/utils/travelCalculator';

interface GettingThereCardProps {
  transport: RegionalTransportState;
  comparison: RegionalTransportComparison;
  fuelPrice: number;
  onChange: (nextTransport: RegionalTransportState) => void;
  onSelectPreset?: (nextTransport: RegionalTransportState) => void;
}

export function GettingThereCard({ transport, comparison, fuelPrice, onChange, onSelectPreset }: GettingThereCardProps) {
  const handleSelectPreset = (presetState: RegionalTransportState) => {
    (onSelectPreset ?? onChange)(presetState);
  };

  return (
    <section className="card getting-there-card" aria-labelledby="getting-there-title">
      <div className="card-header">
        <div>
          <p className="eyebrow">Getting there</p>
          <h2 id="getting-there-title">Drive vs. Fly vs. Train (Door-to-door)</h2>
        </div>
        <div className="route-presets-row">
          <span className="route-presets-label">Presets:</span>
          {ROUTE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={transport.routeName === preset.state.routeName ? 'preset-chip preset-chip-active' : 'preset-chip'}
              onClick={() => handleSelectPreset(preset.state)}
              title={preset.description}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="transport-header-grid">
        <TextInput
          id="transport-route-name"
          label="Route name"
          value={transport.routeName}
          onChange={(routeName) => onChange({ ...transport, routeName })}
        />
        <NumberInput
          id="transport-pax-count"
          label="Number of travelers"
          value={transport.paxCount}
          onChange={(paxCount) => onChange({ ...transport, paxCount })}
          integer
          min={1}
          step={1}
        />
      </div>

      {/* Comparison summary banner */}
      <div className="transit-verdict-banner">
        <div className="verdict-icon" aria-hidden="true">💡</div>
        <div className="verdict-copy">
          <strong>{comparison.verdictSummary}</strong>
          <small>
            Cheapest: <span className="highlight-pill">{comparison.cheapestMode.toUpperCase()} ({formatCurrency(comparison[comparison.cheapestMode].costPerPax)}/pax)</span> ·
            Fastest: <span className="highlight-pill">{comparison.fastestMode.toUpperCase()} ({formatHoursAndMinutes(comparison[comparison.fastestMode].totalMinutes)})</span>
          </small>
        </div>
      </div>

      <div className="transit-options-grid">
        {/* Drive option */}
        <article className={`transit-option-card ${comparison.cheapestMode === 'drive' ? 'is-cheapest' : ''} ${comparison.fastestMode === 'drive' ? 'is-fastest' : ''}`}>
          <div className="transit-option-header">
            <div className="transit-title-group">
              <span className="transit-emoji">🚗</span>
              <div>
                <h3>Drive (Car)</h3>
                <small>Fuel price RM{fuelPrice.toFixed(2)}/L</small>
              </div>
            </div>
            <div className="transit-badges">
              {comparison.cheapestMode === 'drive' ? <span className="badge badge-cheapest">Lowest Cost</span> : null}
              {comparison.fastestMode === 'drive' ? <span className="badge badge-fastest">Fastest</span> : null}
            </div>
          </div>

          <div className="transit-metric-highlight">
            <div className="metric-cell">
              <span>Total cost</span>
              <strong>{formatCurrency(comparison.drive.totalCost)}</strong>
              <small>{formatCurrency(comparison.drive.costPerPax)} / pax</small>
            </div>
            <div className="metric-cell">
              <span>Door-to-door time</span>
              <strong>{formatHoursAndMinutes(comparison.drive.totalMinutes)}</strong>
              <small>Direct driving</small>
            </div>
          </div>

          <div className="transit-inputs-grid">
            <NumberInput
              id="drive-distance"
              label="Total distance (Return)"
              value={transport.drive.distanceKm}
              onChange={(distanceKm) => onChange({ ...transport, drive: { ...transport.drive, distanceKm } })}
              suffix="km"
              step={10}
            />
            <NumberInput
              id="drive-time"
              label="Driving time (Return)"
              value={transport.drive.travelTimeMinutes}
              onChange={(travelTimeMinutes) => onChange({ ...transport, drive: { ...transport.drive, travelTimeMinutes } })}
              suffix="mins"
              integer
              step={15}
              hint={formatHoursAndMinutes(transport.drive.travelTimeMinutes)}
            />
            <NumberInput
              id="drive-fuel-cons"
              label="Fuel consumption"
              value={transport.drive.fuelConsumptionLPer100Km}
              onChange={(fuelConsumptionLPer100Km) => onChange({ ...transport, drive: { ...transport.drive, fuelConsumptionLPer100Km } })}
              suffix="L/100km"
              step={0.1}
            />
            <NumberInput
              id="drive-toll"
              label="Highway tolls (Return)"
              value={transport.drive.tollCost}
              onChange={(tollCost) => onChange({ ...transport, drive: { ...transport.drive, tollCost } })}
              prefix="RM"
              step={5}
            />
            <NumberInput
              id="drive-parking"
              label="Parking & destination fees"
              value={transport.drive.parkingCost}
              onChange={(parkingCost) => onChange({ ...transport, drive: { ...transport.drive, parkingCost } })}
              prefix="RM"
              step={5}
            />
            <NumberInput
              id="drive-wear-tear"
              label="Wear & tear per km"
              value={transport.drive.wearTearPerKm}
              onChange={(wearTearPerKm) => onChange({ ...transport, drive: { ...transport.drive, wearTearPerKm } })}
              prefix="RM"
              step={0.02}
              hint="Maintenance / tyres"
            />
          </div>
        </article>

        {/* Fly option */}
        <article className={`transit-option-card ${comparison.cheapestMode === 'fly' ? 'is-cheapest' : ''} ${comparison.fastestMode === 'fly' ? 'is-fastest' : ''}`}>
          <div className="transit-option-header">
            <div className="transit-title-group">
              <span className="transit-emoji">✈️</span>
              <div>
                <h3>Flight</h3>
                <small>Includes transfers & buffers</small>
              </div>
            </div>
            <div className="transit-badges">
              {comparison.cheapestMode === 'fly' ? <span className="badge badge-cheapest">Lowest Cost</span> : null}
              {comparison.fastestMode === 'fly' ? <span className="badge badge-fastest">Fastest</span> : null}
            </div>
          </div>

          <div className="transit-metric-highlight">
            <div className="metric-cell">
              <span>Total cost</span>
              <strong>{formatCurrency(comparison.fly.totalCost)}</strong>
              <small>{formatCurrency(comparison.fly.costPerPax)} / pax</small>
            </div>
            <div className="metric-cell">
              <span>Door-to-door time</span>
              <strong>{formatHoursAndMinutes(comparison.fly.totalMinutes)}</strong>
              <small>{transport.fly.flightMinutes}m air + {transport.fly.airportWaitMinutes}m buffer</small>
            </div>
          </div>

          <div className="transit-inputs-grid">
            <NumberInput
              id="fly-ticket"
              label="Flight ticket per pax (Return)"
              value={transport.fly.flightTicketPerPax}
              onChange={(flightTicketPerPax) => onChange({ ...transport, fly: { ...transport.fly, flightTicketPerPax } })}
              prefix="RM"
              step={20}
            />
            <NumberInput
              id="fly-baggage"
              label="Baggage add-on per pax"
              value={transport.fly.baggagePerPax}
              onChange={(baggagePerPax) => onChange({ ...transport, fly: { ...transport.fly, baggagePerPax } })}
              prefix="RM"
              step={10}
            />
            <NumberInput
              id="fly-flight-time"
              label="In-air flight time (Return)"
              value={transport.fly.flightMinutes}
              onChange={(flightMinutes) => onChange({ ...transport, fly: { ...transport.fly, flightMinutes } })}
              suffix="mins"
              integer
              step={10}
              hint={formatHoursAndMinutes(transport.fly.flightMinutes)}
            />
            <NumberInput
              id="fly-airport-wait"
              label="Airport check-in & gate buffer"
              value={transport.fly.airportWaitMinutes}
              onChange={(airportWaitMinutes) => onChange({ ...transport, fly: { ...transport.fly, airportWaitMinutes } })}
              suffix="mins"
              integer
              step={15}
              hint="~2h before flight each way"
            />
            <NumberInput
              id="fly-transfer"
              label="Airport Grab / Transit (Total)"
              value={transport.fly.airportTransferCost}
              onChange={(airportTransferCost) => onChange({ ...transport, fly: { ...transport.fly, airportTransferCost } })}
              prefix="RM"
              step={10}
            />
            <NumberInput
              id="fly-parking"
              label="Airport long-term parking"
              value={transport.fly.parkingAtAirport}
              onChange={(parkingAtAirport) => onChange({ ...transport, fly: { ...transport.fly, parkingAtAirport } })}
              prefix="RM"
              step={10}
            />
          </div>
        </article>

        {/* Train option */}
        <article className={`transit-option-card ${comparison.cheapestMode === 'train' ? 'is-cheapest' : ''} ${comparison.fastestMode === 'train' ? 'is-fastest' : ''}`}>
          <div className="transit-option-header">
            <div className="transit-title-group">
              <span className="transit-emoji">🚆</span>
              <div>
                <h3>Train / ETS / Coach</h3>
                <small>Station to station</small>
              </div>
            </div>
            <div className="transit-badges">
              {comparison.cheapestMode === 'train' ? <span className="badge badge-cheapest">Lowest Cost</span> : null}
              {comparison.fastestMode === 'train' ? <span className="badge badge-fastest">Fastest</span> : null}
            </div>
          </div>

          <div className="transit-metric-highlight">
            <div className="metric-cell">
              <span>Total cost</span>
              <strong>{formatCurrency(comparison.train.totalCost)}</strong>
              <small>{formatCurrency(comparison.train.costPerPax)} / pax</small>
            </div>
            <div className="metric-cell">
              <span>Door-to-door time</span>
              <strong>{formatHoursAndMinutes(comparison.train.totalMinutes)}</strong>
              <small>{transport.train.trainMinutes}m ride + {transport.train.stationWaitMinutes}m buffer</small>
            </div>
          </div>

          <div className="transit-inputs-grid">
            <NumberInput
              id="train-ticket"
              label="Train ticket per pax (Return)"
              value={transport.train.ticketPerPax}
              onChange={(ticketPerPax) => onChange({ ...transport, train: { ...transport.train, ticketPerPax } })}
              prefix="RM"
              step={10}
            />
            <NumberInput
              id="train-time"
              label="Train journey time (Return)"
              value={transport.train.trainMinutes}
              onChange={(trainMinutes) => onChange({ ...transport, train: { ...transport.train, trainMinutes } })}
              suffix="mins"
              integer
              step={15}
              hint={formatHoursAndMinutes(transport.train.trainMinutes)}
            />
            <NumberInput
              id="train-station-wait"
              label="Station arrival buffer"
              value={transport.train.stationWaitMinutes}
              onChange={(stationWaitMinutes) => onChange({ ...transport, train: { ...transport.train, stationWaitMinutes } })}
              suffix="mins"
              integer
              step={10}
              hint="~30m buffer each way"
            />
            <NumberInput
              id="train-transfer"
              label="Station Grab / Local transfers"
              value={transport.train.localTransferCost}
              onChange={(localTransferCost) => onChange({ ...transport, train: { ...transport.train, localTransferCost } })}
              prefix="RM"
              step={10}
            />
          </div>
        </article>
      </div>
    </section>
  );
}
