import type { CommuteComparison, CommuteSettings, Route, RouteCalculation } from '@/src/types/commute';

function safeNumber(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function calculateFuelUsed(route: Route): number {
  return (safeNumber(route.distanceKm) * safeNumber(route.fuelConsumptionLPer100Km)) / 100;
}

export function calculateFuelCost(route: Route, fuelPricePerLiter: number): number {
  return calculateFuelUsed(route) * safeNumber(fuelPricePerLiter);
}

export function calculateRouteCashCost(route: Route, fuelPricePerLiter: number): RouteCalculation {
  const fuelUsedLiters = calculateFuelUsed(route);
  const fuelCost = calculateFuelCost(route, fuelPricePerLiter);
  return { fuelUsedLiters, fuelCost, totalCashCost: fuelCost + safeNumber(route.tollCost) + safeNumber(route.parkingCost) };
}

export function calculateCommuteComparison(routeA: Route, routeB: Route, settings: CommuteSettings): CommuteComparison {
  const routeATime = safeNumber(routeA.travelTimeMinutes);
  const routeBTime = safeNumber(routeB.travelTimeMinutes);

  if (Math.abs(routeATime - routeBTime) < 1e-9) {
    return { fasterRoute: null, slowerRoute: null, fasterCalculation: null, slowerCalculation: null, timeSavedMinutes: 0, extraCost: 0, costPerHourSaved: null, outcome: 'same-time' };
  }

  const [fasterRoute, slowerRoute] = routeATime < routeBTime ? [routeA, routeB] : [routeB, routeA];
  const fasterCalculation = calculateRouteCashCost(fasterRoute, settings.fuelPricePerLiter);
  const slowerCalculation = calculateRouteCashCost(slowerRoute, settings.fuelPricePerLiter);
  const timeSavedMinutes = Math.abs(routeATime - routeBTime);
  const extraCost = fasterCalculation.totalCashCost - slowerCalculation.totalCashCost;
  const shared = { fasterRoute, slowerRoute, fasterCalculation, slowerCalculation, timeSavedMinutes, extraCost };

  if (extraCost < -1e-9) return { ...shared, costPerHourSaved: null, outcome: 'faster-cheaper' };
  if (Math.abs(extraCost) < 1e-9) return { ...shared, extraCost: 0, costPerHourSaved: null, outcome: 'faster-same-cost' };
  return { ...shared, costPerHourSaved: (extraCost / timeSavedMinutes) * 60, outcome: 'trade-off' };
}

export function calculateMonthlyImpact(comparison: CommuteComparison, settings: CommuteSettings) {
  const tripsPerMonth = safeNumber(settings.officeDaysPerMonth) * safeNumber(settings.tripsPerDay);
  return { tripsPerMonth, costDifference: comparison.extraCost * tripsPerMonth, timeSavedMinutes: comparison.timeSavedMinutes * tripsPerMonth };
}
