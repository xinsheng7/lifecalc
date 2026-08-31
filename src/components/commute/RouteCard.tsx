import { NumberInput } from '@/src/components/common/NumberInput';
import { TextInput } from '@/src/components/common/TextInput';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { Route, RouteCalculation } from '@/src/types/commute';
import { formatCurrency, formatNumber } from '@/src/utils/formatters';

interface RouteCardProps {
  route: Route;
  routeKey: string;
  calculation: RouteCalculation;
  onChange: (update: LocalStorageUpdate<Route>) => void;
}

export function RouteCard({ route, routeKey, calculation, onChange }: RouteCardProps) {
  return (
    <article className="route-card">
      <div className="route-card-heading">
        <div>
          <p className="route-kicker">Route</p>
          <h2>{route.name.trim() || 'Unnamed route'}</h2>
        </div>
        <span className="route-total">
          <small>Per trip</small>
          <strong>{formatCurrency(calculation.totalCashCost)}</strong>
        </span>
      </div>

      <div className="route-fields">
        <div className="input-span-2">
          <TextInput id={`${routeKey}-name`} label="Route name" value={route.name} onChange={(name) => onChange((current) => ({ ...current, name }))} />
        </div>
        <NumberInput id={`${routeKey}-distance`} label="Distance" value={route.distanceKm} onChange={(distanceKm) => onChange((current) => ({ ...current, distanceKm }))} suffix="km" />
        <NumberInput id={`${routeKey}-time`} label="Travel time" value={route.travelTimeMinutes} onChange={(travelTimeMinutes) => onChange((current) => ({ ...current, travelTimeMinutes }))} suffix="min" step={1} integer />
        <div className="input-span-2">
          <NumberInput id={`${routeKey}-consumption`} label="Fuel consumption" value={route.fuelConsumptionLPer100Km} onChange={(fuelConsumptionLPer100Km) => onChange((current) => ({ ...current, fuelConsumptionLPer100Km }))} suffix="L / 100km" />
        </div>
        <NumberInput id={`${routeKey}-toll`} label="Toll" value={route.tollCost} onChange={(tollCost) => onChange((current) => ({ ...current, tollCost }))} prefix="RM" step={0.01} />
        <NumberInput id={`${routeKey}-parking`} label="Parking" value={route.parkingCost} onChange={(parkingCost) => onChange((current) => ({ ...current, parkingCost }))} prefix="RM" step={0.01} />
      </div>

      <dl className="route-calc-strip">
        <div><dt>Fuel used</dt><dd>{formatNumber(calculation.fuelUsedLiters)} L</dd></div>
        <div><dt>Fuel cost</dt><dd>{formatCurrency(calculation.fuelCost)}</dd></div>
        <div><dt>Total</dt><dd>{formatCurrency(calculation.totalCashCost)}</dd></div>
      </dl>
    </article>
  );
}
