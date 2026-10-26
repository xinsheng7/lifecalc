import type { Route, RouteCalculation } from '@/src/types/commute';
import { formatCurrency, formatNumber } from '@/src/utils/formatters';
import { ScrollRegion } from '@/src/components/common/ScrollRegion';

interface ComparisonTableProps {
  routeA: Route;
  routeB: Route;
  routeACalculation: RouteCalculation;
  routeBCalculation: RouteCalculation;
}

export function ComparisonTable({ routeA, routeB, routeACalculation, routeBCalculation }: ComparisonTableProps) {
  const routeAName = routeA.name.trim() || 'Route A';
  const routeBName = routeB.name.trim() || 'Route B';
  const rows = [
    ['Distance', `${formatNumber(routeA.distanceKm)} km`, `${formatNumber(routeB.distanceKm)} km`],
    ['Fuel used', `${formatNumber(routeACalculation.fuelUsedLiters)} L`, `${formatNumber(routeBCalculation.fuelUsedLiters)} L`],
    ['Fuel cost', formatCurrency(routeACalculation.fuelCost), formatCurrency(routeBCalculation.fuelCost)],
    ['Toll', formatCurrency(routeA.tollCost), formatCurrency(routeB.tollCost)],
    ['Parking', formatCurrency(routeA.parkingCost), formatCurrency(routeB.parkingCost)],
    ['Total cash cost', formatCurrency(routeACalculation.totalCashCost), formatCurrency(routeBCalculation.totalCashCost)],
    ['Travel time', `${formatNumber(routeA.travelTimeMinutes, 0)} min`, `${formatNumber(routeB.travelTimeMinutes, 0)} min`],
  ];

  return (
    <section className="comparison-card" aria-labelledby="comparison-title">
      <div className="card-heading-row">
        <div><p className="eyebrow">Side by side</p><h2 id="comparison-title">Trip comparison</h2></div>
        <p>One-way figures</p>
      </div>
      <ScrollRegion className="table-scroll" label="Route comparison table">
        <table className="comparison-table">
          <thead><tr><th scope="col">Metric</th><th scope="col">{routeAName}</th><th scope="col">{routeBName}</th></tr></thead>
          <tbody>
            {rows.map(([label, valueA, valueB], index) => (
              <tr key={label} className={index === 5 ? 'total-row' : ''}>
                <th scope="row">{label}</th><td>{valueA}</td><td>{valueB}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </section>
  );
}
