export type TravelTab = 'budget' | 'transport' | 'itinerary' | 'tracker';

export type TravelChecklistCategory = 'documents' | 'bookings' | 'money' | 'packing' | 'other';

export interface TravelChecklistItem {
  id: string;
  label: string;
  category: TravelChecklistCategory;
  done: boolean;
}

export type TravelExpenseCategory = 'transport' | 'stay' | 'food' | 'activities' | 'shopping';

export interface TravelActualExpense {
  id: string;
  date: string;
  category: TravelExpenseCategory;
  title: string;
  amount: number;
  currency: CurrencyCode;
  amountMyr: number;
  note?: string;
}

export interface GeneralItineraryStop {
  id: string;
  placeName: string;
  nights: number;
  activities: string;
  notes: string;
  estimatedCostMyr?: number;
}

/** Only the place identifier and the user's own planning fields (plus optional OSM coordinates) are persisted. */
export interface SavedTravelPlace {
  id: string;
  placeId: string;
  label: string;
  dayOffset?: number; // Relative to this destination's first day; omitted = unscheduled.
  lat?: number;
  lon?: number;
  query?: string;
}

export interface ItineraryStop {
  id: string;
  cityId: string;
  nights: number; // 0 means a day visit
  notes: string;
  highlights?: string;
  arrivalMode?: string;
  estimatedNightlyStayMyr?: number;
  places?: SavedTravelPlace[];
}

export interface JourneyEstimate {
  durationMinutes?: number;
  fareMyr?: number;
  transfers?: number;
}

export interface JapanItinerary {
  departureAirport: string;
  arrivalAirport: string;
  exitAirport: string;
  returnAirport: string;
  stops: ItineraryStop[];
  journeyEstimates?: Record<string, JourneyEstimate>;
}

export type CurrencyCode =
  | 'MYR'
  | 'JPY'
  | 'THB'
  | 'SGD'
  | 'KRW'
  | 'TWD'
  | 'EUR'
  | 'GBP'
  | 'USD'
  | 'CNY'
  | 'AUD'
  | 'IDR'
  | 'VND';

export interface CurrencyPreset {
  code: CurrencyCode;
  name: string;
  symbol: string;
  flag: string;
  defaultExchangeRateToMyr: number; // 1 Foreign Unit = X MYR
  rateUnitLabel: string; // e.g. "100 JPY" or "1 SGD"
  rateUnitMultiplier: number; // e.g. 100 for JPY/KRW, 1 for SGD/USD
}

export interface TripExpenses {
  flightsAndTransport: number; // in MYR
  hotelPerNight: number;
  foodDailyPerPax: number;
  activities: number;
  shoppingMisc: number;
  contingencyPercent: number; // e.g., 0, 5, 10, 15
}

export interface TravelBudgetState {
  destinationName: string;
  currencyCode: CurrencyCode;
  /** Optional display-only currency; MYR means no secondary equivalent. */
  displayCurrencyCode?: CurrencyCode;
  targetBudgetMyr?: number;
  exchangeRateToMyr: number;
  exchangeRateMode?: 'preset' | 'live' | 'manual';
  exchangeRateUpdatedAt?: string;
  exchangeRateSource?: string;
  durationDays: number;
  durationNights: number;
  paxCount: number;
  inputMode: 'FOREIGN' | 'MYR'; // whether daily/hotel expenses are typed in foreign currency or directly in MYR
  expenses: TripExpenses;
  monthsUntilTrip: number;
  startDate?: string;
  endDate?: string;
}

export interface DriveRouteOption {
  distanceKm: number;
  travelTimeMinutes: number;
  fuelConsumptionLPer100Km: number;
  tollCost: number;
  parkingCost: number;
  wearTearPerKm: number;
}

export interface FlyRouteOption {
  flightTicketPerPax: number;
  baggagePerPax: number;
  airportTransferCost: number;
  parkingAtAirport: number;
  flightMinutes: number;
  airportWaitMinutes: number;
}

export interface TrainRouteOption {
  ticketPerPax: number;
  localTransferCost: number;
  trainMinutes: number;
  stationWaitMinutes: number;
}

export interface RegionalTransportState {
  routeName: string;
  paxCount: number;
  drive: DriveRouteOption;
  fly: FlyRouteOption;
  train: TrainRouteOption;
}

export interface TravelState {
  activeTab: TravelTab;
  budget: TravelBudgetState;
  transport: RegionalTransportState;
  itinerary?: JapanItinerary; // Optional for pre-itinerary saved trips and backups.
  checklist?: TravelChecklistItem[];
  actualExpenses?: TravelActualExpense[];
  customStops?: GeneralItineraryStop[];
}

export interface CategoryBreakdown {
  transport: number;
  stay: number;
  food: number;
  activities: number;
  shopping: number;
  contingency: number;
}

export interface CategoryPercentages {
  transport: number;
  stay: number;
  food: number;
  activities: number;
  shopping: number;
  contingency: number;
}

export interface TripBudgetCalculation {
  transportCostMyr: number;
  accommodationCostMyr: number;
  foodCostMyr: number;
  activitiesCostMyr: number;
  shoppingMiscCostMyr: number;
  contingencyCostMyr: number;
  subtotalCostMyr: number;
  totalTripCostMyr: number;
  totalTripCostForeign: number;
  costPerPersonMyr: number;
  costPerDayMyr: number;
  costPerDayPerPersonMyr: number;
  breakdownMyr: CategoryBreakdown;
  percentages: CategoryPercentages;
}

export interface TransportModeSummary {
  totalCost: number;
  costPerPax: number;
  totalMinutes: number;
  breakdown: string;
}

export interface RegionalTransportComparison {
  drive: TransportModeSummary;
  fly: TransportModeSummary;
  train: TransportModeSummary;
  cheapestMode: 'drive' | 'fly' | 'train';
  fastestMode: 'drive' | 'fly' | 'train';
  verdictSummary: string;
}

export interface TravelTradeOffCalculation {
  yieldDaysNeeded: number;
  workHoursNeeded: number;
  workDaysNeeded: number;
  monthlySinkingFund: number;
  installmentBonusYield: number; // Bonus yield earned if 6-month 0% card installment
}

export interface TripPreset {
  id: string;
  label: string;
  description: string;
  state: TravelBudgetState;
}

export interface RoutePreset {
  id: string;
  label: string;
  description: string;
  state: RegionalTransportState;
}
