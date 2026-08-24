export interface Route {
  name: string;
  distanceKm: number;
  travelTimeMinutes: number;
  fuelConsumptionLPer100Km: number;
  tollCost: number;
  parkingCost: number;
}

export interface CommuteSettings {
  fuelPricePerLiter: number;
  officeDaysPerMonth: number;
  tripsPerDay: number;
}

export interface CommuteState {
  routeA: Route;
  routeB: Route;
  settings: CommuteSettings;
}

export interface RouteCalculation {
  fuelUsedLiters: number;
  fuelCost: number;
  totalCashCost: number;
}

export interface CommuteComparison {
  fasterRoute: Route | null;
  slowerRoute: Route | null;
  fasterCalculation: RouteCalculation | null;
  slowerCalculation: RouteCalculation | null;
  timeSavedMinutes: number;
  extraCost: number;
  costPerHourSaved: number | null;
  outcome: 'same-time' | 'faster-cheaper' | 'faster-same-cost' | 'trade-off';
}
