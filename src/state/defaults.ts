import type { CommuteState, Route } from '@/src/types/commute';
import type {
  CashHolding,
  CommitmentPlanType,
  FinanceState,
  FinanceTab,
  GoalTag,
  ProjectionPeriod,
  RunwaySettings,
  SubscriptionBillingCycle,
  SubscriptionCategory,
  SubscriptionItem,
} from '@/src/types/finance';
import type { CurrencyCode, TravelBudgetState, TravelState, TravelTab } from '@/src/types/travel';
import type { WorkLogState, WorkVersion } from '@/src/types/work';
import type { GoalCommuteChoice, GoalsState, GoalType } from '@/src/types/goals';
import { normalizeFinancialSnapshots } from '@/src/utils/snapshotCalculator';
import { normalizeJapanItinerary } from '@/src/utils/japanItinerary';
import { EMPTY_JAPAN_ITINERARY } from '@/src/data/japanTravel';

function defaultGoalDate() {
  const today = new Date();
  const target = new Date(today.getFullYear(), today.getMonth() + 6, today.getDate());
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
}

export const DEFAULT_COMMUTE_STATE: CommuteState = {
  routeA: { name: 'Highway', distanceKm: 28, travelTimeMinutes: 32, fuelConsumptionLPer100Km: 7.2, tollCost: 4.8, parkingCost: 0 },
  routeB: { name: 'Normal Road', distanceKm: 23, travelTimeMinutes: 51, fuelConsumptionLPer100Km: 8.5, tollCost: 0, parkingCost: 0 },
  settings: { fuelPricePerLiter: 1.99, officeDaysPerMonth: 22, tripsPerDay: 2, hourlyTimeValue: 30 },
};

export const DEFAULT_SUBSCRIPTIONS: SubscriptionItem[] = [
  { id: 'sub-1', name: 'Home Fiber Broadband', amount: 139, billingCycle: 'monthly', category: 'utilities', renewalDate: null, isActive: true, notes: '500Mbps' },
  { id: 'sub-2', name: 'Mobile 5G Postpaid', amount: 70, billingCycle: 'monthly', category: 'utilities', renewalDate: null, isActive: true, notes: 'Unlimited data' },
  { id: 'sub-3', name: 'Netflix 4K Premium', amount: 55, billingCycle: 'monthly', category: 'entertainment', renewalDate: null, isActive: true },
  { id: 'sub-4', name: 'Car Takaful & Insurance', amount: 1400, billingCycle: 'annual', category: 'insurance', renewalDate: '2026-11-15', isActive: true },
];

export const DEFAULT_RUNWAY_SETTINGS: RunwaySettings = {
  monthlyBaseExpenses: 3500,
  includeSubscriptions: true,
  targetRunwayMonths: 6,
};

export const DEFAULT_FINANCE_STATE: FinanceState = {
  snapshots: [],
  activeTab: 'cash',
  holdings: [
    { id: 'high-yield-savings', name: 'High-yield savings', balance: 30000, annualRatePercent: 4, isEpf: false, fixedDepositTenureMonths: null, goalTag: 'emergency' },
    { id: 'flexible-cash', name: 'Flexible cash', balance: 15000, annualRatePercent: 3, isEpf: false, fixedDepositTenureMonths: null, goalTag: 'general' },
    { id: 'fixed-deposit-1', name: 'Maybank 6-Month FD', balance: 20000, annualRatePercent: 3.6, isEpf: false, fixedDepositTenureMonths: 6, goalTag: 'sinking_fund', placementDate: '2026-06-01' },
    { id: 'epf-retirement', name: 'EPF', balance: 0, annualRatePercent: 0, isEpf: true, fixedDepositTenureMonths: null },
  ],
  includeEpf: false,
  projectionPeriod: '1year',
  purchase: {
    name: 'Phone',
    price: 4699,
    paymentMode: 'cash',
    downPayment: 0,
    monthlyPayment: 400,
    installmentMonths: 12,
    cashDiscountPercent: 0,
    planType: 'zero_interest',
    annualInterestRatePercent: 0,
    startDate: null,
    notes: '',
    isActiveCommitment: false,
  },
  subscriptions: DEFAULT_SUBSCRIPTIONS,
  runway: DEFAULT_RUNWAY_SETTINGS,
};

export const DEFAULT_WORK_LOG_STATE: WorkLogState = {
  entries: [],
};

export const DEFAULT_GOALS_STATE: GoalsState = {
  goalType: 'travel',
  customName: 'My next goal',
  targetAmount: 15000,
  targetDate: defaultGoalDate(),
  startingAmount: 2000,
  monthlyIncome: 8000,
  essentialExpenses: 3500,
  plannedMonthlyContribution: 1500,
  commuteChoice: 'routeA',
  includeSubscriptions: true,
  includeInstallments: true,
};

export const DEFAULT_TRAVEL_STATE: TravelState = {
  activeTab: 'budget',
  itinerary: { ...EMPTY_JAPAN_ITINERARY, stops: [] },
  budget: {
    destinationName: 'Tokyo, Japan',
    currencyCode: 'JPY',
    exchangeRateToMyr: 0.031,
    exchangeRateMode: 'preset',
    durationDays: 7,
    durationNights: 6,
    paxCount: 2,
    inputMode: 'FOREIGN',
    expenses: {
      flightsAndTransport: 3200,
      hotelPerNight: 16000,
      foodDailyPerPax: 5000,
      activities: 30000,
      shoppingMisc: 40000,
      contingencyPercent: 10,
    },
    monthsUntilTrip: 4,
  },
  transport: {
    routeName: 'KL ↔ Penang (Return)',
    paxCount: 2,
    drive: {
      distanceKm: 720,
      travelTimeMinutes: 480,
      fuelConsumptionLPer100Km: 7.5,
      tollCost: 95.0,
      parkingCost: 30.0,
      wearTearPerKm: 0.1,
    },
    fly: {
      flightTicketPerPax: 190,
      baggagePerPax: 60,
      airportTransferCost: 110,
      parkingAtAirport: 0,
      flightMinutes: 120,
      airportWaitMinutes: 240,
    },
    train: {
      ticketPerPax: 160,
      localTransferCost: 60,
      trainMinutes: 500,
      stationWaitMinutes: 60,
    },
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonNegativeNumber(value: unknown, fallback: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const safeValue = Math.max(0, value);
  return integer ? Math.round(safeValue) : safeValue;
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidWorkLogDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function normalizeWorkVersion(value: unknown, index: number, seenIds: Set<string>): WorkVersion | null {
  if (!isRecord(value)) return null;

  const version = stringValue(value.version, '');
  const releaseDate = stringValue(value.releaseDate, '');
  if (!version.trim() || !isValidWorkLogDate(releaseDate)) return null;

  const fallbackId = `work-version-${index + 1}`;
  const suppliedId = stringValue(value.id, '').trim();
  let id = suppliedId || fallbackId;
  if (seenIds.has(id)) {
    let suffix = index + 1;
    while (seenIds.has(`${id}-${suffix}`)) suffix += 1;
    id = `${id}-${suffix}`;
  }
  seenIds.add(id);

  return {
    id,
    version,
    releaseDate,
    notes: stringValue(value.notes, ''),
  };
}

export function normalizeWorkLogState(value: unknown): WorkLogState {
  if (!isRecord(value) || !Array.isArray(value.entries)) return DEFAULT_WORK_LOG_STATE;

  const seenIds = new Set<string>();
  const entries = value.entries
    .map((entry, index) => normalizeWorkVersion(entry, index, seenIds))
    .filter((entry): entry is WorkVersion => entry !== null);

  return { entries };
}

function normalizeRoute(value: unknown, fallback: Route): Route {
  if (!isRecord(value)) return fallback;
  return {
    name: stringValue(value.name, fallback.name),
    distanceKm: nonNegativeNumber(value.distanceKm, fallback.distanceKm),
    travelTimeMinutes: nonNegativeNumber(value.travelTimeMinutes, fallback.travelTimeMinutes, true),
    fuelConsumptionLPer100Km: nonNegativeNumber(value.fuelConsumptionLPer100Km, fallback.fuelConsumptionLPer100Km),
    tollCost: nonNegativeNumber(value.tollCost, fallback.tollCost),
    parkingCost: nonNegativeNumber(value.parkingCost, fallback.parkingCost),
  };
}

export function normalizeCommuteState(value: unknown): CommuteState {
  if (!isRecord(value)) return DEFAULT_COMMUTE_STATE;
  const settings = isRecord(value.settings) ? value.settings : {};
  return {
    routeA: normalizeRoute(value.routeA, DEFAULT_COMMUTE_STATE.routeA),
    routeB: normalizeRoute(value.routeB, DEFAULT_COMMUTE_STATE.routeB),
    settings: {
      fuelPricePerLiter: nonNegativeNumber(settings.fuelPricePerLiter, DEFAULT_COMMUTE_STATE.settings.fuelPricePerLiter),
      officeDaysPerMonth: nonNegativeNumber(settings.officeDaysPerMonth, DEFAULT_COMMUTE_STATE.settings.officeDaysPerMonth, true),
      tripsPerDay: nonNegativeNumber(settings.tripsPerDay, DEFAULT_COMMUTE_STATE.settings.tripsPerDay, true),
      hourlyTimeValue: nonNegativeNumber(settings.hourlyTimeValue, DEFAULT_COMMUTE_STATE.settings.hourlyTimeValue ?? 30),
    },
  };
}

const validProjectionPeriods = new Set<ProjectionPeriod>([
  '1month',
  '3months',
  '6months',
  '9months',
  '10months',
  '1year',
  '3years',
  '5years',
]);

function fixedDepositTenure(value: unknown): number | null {
  return typeof value === 'number'
    && Number.isFinite(value)
    && Number.isInteger(value)
    && value > 0
    ? value
    : null;
}

function normalizeHolding(value: unknown, index: number, seenIds: Set<string>): CashHolding {
  const holding = isRecord(value) ? value : {};
  const fallbackId = `cash-place-${index + 1}`;
  let id = stringValue(holding.id, fallbackId).trim() || fallbackId;
  if (seenIds.has(id)) id = `${id}-${index + 1}`;
  seenIds.add(id);
  const name = stringValue(holding.name, `Cash place ${index + 1}`);
  const inferredEpf = holding.isEpf === true
    || (typeof holding.isEpf !== 'boolean' && /^epf\b/i.test(name.trim()));
  const isStock = !inferredEpf && holding.isStock === true;

  const validGoalTags = new Set<GoalTag>(['emergency', 'sinking_fund', 'general', 'investment']);
  const goalTag: GoalTag | undefined = typeof holding.goalTag === 'string' && validGoalTags.has(holding.goalTag as GoalTag)
    ? holding.goalTag as GoalTag
    : undefined;
  const placementDate = typeof holding.placementDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(holding.placementDate)
    ? holding.placementDate
    : null;

  return {
    id,
    name,
    balance: nonNegativeNumber(holding.balance, 0),
    annualRatePercent: isStock ? 0 : nonNegativeNumber(holding.annualRatePercent, 0),
    isEpf: inferredEpf,
    isStock,
    fixedDepositTenureMonths: inferredEpf || isStock ? null : fixedDepositTenure(holding.fixedDepositTenureMonths),
    goalTag,
    placementDate,
  };
}

const VALID_SUBSCRIPTION_CATEGORIES = new Set<SubscriptionCategory>([
  'utilities', 'entertainment', 'fitness', 'insurance', 'software', 'lifestyle', 'other',
]);

function normalizeSubscription(value: unknown, index: number, seenIds: Set<string>): SubscriptionItem | null {
  if (!isRecord(value)) return null;
  const name = stringValue(value.name, '').trim();
  if (!name) return null;

  const fallbackId = `sub-${index + 1}`;
  let id = stringValue(value.id, fallbackId).trim() || fallbackId;
  if (seenIds.has(id)) id = `${id}-${index + 1}`;
  seenIds.add(id);

  const billingCycle: SubscriptionBillingCycle = value.billingCycle === 'annual' ? 'annual' : 'monthly';
  const category: SubscriptionCategory = typeof value.category === 'string' && VALID_SUBSCRIPTION_CATEGORIES.has(value.category as SubscriptionCategory)
    ? value.category as SubscriptionCategory
    : 'other';

  const renewalDate = typeof value.renewalDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.renewalDate)
    ? value.renewalDate
    : null;

  const sub: SubscriptionItem = {
    id,
    name,
    amount: nonNegativeNumber(value.amount, 0),
    billingCycle,
    category,
    renewalDate,
    isActive: value.isActive !== false,
  };

  if (typeof value.notes === 'string' && value.notes.trim()) {
    sub.notes = value.notes.trim();
  }

  return sub;
}

function normalizeRunwaySettings(value: unknown): RunwaySettings {
  if (!isRecord(value)) return DEFAULT_RUNWAY_SETTINGS;
  return {
    monthlyBaseExpenses: nonNegativeNumber(value.monthlyBaseExpenses, DEFAULT_RUNWAY_SETTINGS.monthlyBaseExpenses),
    includeSubscriptions: value.includeSubscriptions !== false,
    targetRunwayMonths: Math.max(1, nonNegativeNumber(value.targetRunwayMonths, DEFAULT_RUNWAY_SETTINGS.targetRunwayMonths, true)),
  };
}

export function normalizeFinanceState(value: unknown): FinanceState {
  if (!isRecord(value)) return DEFAULT_FINANCE_STATE;
  const purchase = isRecord(value.purchase) ? value.purchase : {};
  const projectionPeriod = typeof value.projectionPeriod === 'string' && validProjectionPeriods.has(value.projectionPeriod as ProjectionPeriod)
    ? value.projectionPeriod as ProjectionPeriod
    : DEFAULT_FINANCE_STATE.projectionPeriod;
  const isLegacyFinanceState = typeof value.includeEpf !== 'boolean';
  const seenIds = new Set<string>();

  let holdings: CashHolding[];
  if (Array.isArray(value.holdings) && value.holdings.length > 0) {
    holdings = value.holdings.map((holding, index) => normalizeHolding(holding, index, seenIds));
  } else if (isRecord(value.settings)) {
    // Migrate the original single-balance format without losing saved values.
    holdings = [{
      id: 'main-savings',
      name: 'Main savings',
      balance: nonNegativeNumber(value.settings.balance, 45000),
      annualRatePercent: nonNegativeNumber(value.settings.annualRatePercent, 4),
      isEpf: false,
      fixedDepositTenureMonths: null,
      goalTag: 'general',
    }];
  } else {
    holdings = DEFAULT_FINANCE_STATE.holdings;
  }

  if (isLegacyFinanceState && !holdings.some((holding) => holding.isEpf)) {
    holdings = [
      ...holdings,
      {
        id: seenIds.has('epf-retirement') ? `epf-retirement-${holdings.length + 1}` : 'epf-retirement',
        name: 'EPF',
        balance: 0,
        annualRatePercent: 0,
        isEpf: true,
        fixedDepositTenureMonths: null,
      },
    ];
  }

  const activeTab: FinanceTab = value.activeTab === 'runway'
    ? 'runway'
    : value.activeTab === 'subscriptions'
      ? 'subscriptions'
      : value.activeTab === 'lists' || value.activeTab === 'snapshots' ? 'lists' : 'cash';

  const seenSubIds = new Set<string>();
  const subscriptions: SubscriptionItem[] = Array.isArray(value.subscriptions)
    ? value.subscriptions
        .map((sub, index) => normalizeSubscription(sub, index, seenSubIds))
        .filter((sub): sub is SubscriptionItem => sub !== null)
    : DEFAULT_SUBSCRIPTIONS;

  const runway = normalizeRunwaySettings(value.runway);

  return {
    activeTab,
    holdings,
    snapshots: normalizeFinancialSnapshots(value.snapshots),
    includeEpf: value.includeEpf === true,
    purchase: {
      name: stringValue(purchase.name, DEFAULT_FINANCE_STATE.purchase.name),
      price: nonNegativeNumber(purchase.price, DEFAULT_FINANCE_STATE.purchase.price),
      paymentMode: purchase.paymentMode === 'installment' ? 'installment' : 'cash',
      downPayment: nonNegativeNumber(purchase.downPayment, DEFAULT_FINANCE_STATE.purchase.downPayment),
      monthlyPayment: nonNegativeNumber(purchase.monthlyPayment, DEFAULT_FINANCE_STATE.purchase.monthlyPayment),
      installmentMonths: Math.max(1, nonNegativeNumber(purchase.installmentMonths, DEFAULT_FINANCE_STATE.purchase.installmentMonths, true)),
      cashDiscountPercent: nonNegativeNumber(purchase.cashDiscountPercent, DEFAULT_FINANCE_STATE.purchase.cashDiscountPercent ?? 0),
      planType: (purchase.planType === 'zero_interest' || purchase.planType === 'bnpl' || purchase.planType === 'loan' || purchase.planType === 'custom')
        ? (purchase.planType as CommitmentPlanType)
        : DEFAULT_FINANCE_STATE.purchase.planType,
      annualInterestRatePercent: nonNegativeNumber(purchase.annualInterestRatePercent, DEFAULT_FINANCE_STATE.purchase.annualInterestRatePercent ?? 0),
      startDate: typeof purchase.startDate === 'string' && isValidWorkLogDate(purchase.startDate) ? purchase.startDate : null,
      notes: typeof purchase.notes === 'string' ? purchase.notes : '',
      isActiveCommitment: purchase.isActiveCommitment !== false,
    },
    projectionPeriod,
    subscriptions,
    runway,
  };
}

const VALID_CURRENCIES = new Set<CurrencyCode>([
  'MYR', 'JPY', 'THB', 'SGD', 'KRW', 'TWD', 'EUR', 'GBP', 'USD', 'CNY', 'AUD', 'IDR', 'VND',
]);

export function normalizeTravelState(value: unknown): TravelState {
  if (!isRecord(value)) return DEFAULT_TRAVEL_STATE;

  const activeTab: TravelTab = value.activeTab === 'transport' || value.activeTab === 'itinerary' ? value.activeTab : 'budget';
  const rawBudget = isRecord(value.budget) ? value.budget : {};
  const rawExpenses = isRecord(rawBudget.expenses) ? rawBudget.expenses : {};

  const currencyCode: CurrencyCode = typeof rawBudget.currencyCode === 'string' && VALID_CURRENCIES.has(rawBudget.currencyCode as CurrencyCode)
    ? rawBudget.currencyCode as CurrencyCode
    : DEFAULT_TRAVEL_STATE.budget.currencyCode;

  const budget: TravelBudgetState = {
    destinationName: stringValue(rawBudget.destinationName, DEFAULT_TRAVEL_STATE.budget.destinationName),
    currencyCode,
    ...(typeof rawBudget.targetBudgetMyr === 'number' && Number.isFinite(rawBudget.targetBudgetMyr) && rawBudget.targetBudgetMyr >= 0 ? { targetBudgetMyr: rawBudget.targetBudgetMyr } : {}),
    ...(typeof rawBudget.displayCurrencyCode === 'string' && VALID_CURRENCIES.has(rawBudget.displayCurrencyCode as CurrencyCode) ? { displayCurrencyCode: rawBudget.displayCurrencyCode as CurrencyCode } : {}),
    exchangeRateToMyr: nonNegativeNumber(rawBudget.exchangeRateToMyr, DEFAULT_TRAVEL_STATE.budget.exchangeRateToMyr),
    exchangeRateMode: rawBudget.exchangeRateMode === 'live' || rawBudget.exchangeRateMode === 'manual'
      ? rawBudget.exchangeRateMode
      : 'preset',
    ...(typeof rawBudget.exchangeRateUpdatedAt === 'string' ? { exchangeRateUpdatedAt: rawBudget.exchangeRateUpdatedAt } : {}),
    ...(typeof rawBudget.exchangeRateSource === 'string' ? { exchangeRateSource: rawBudget.exchangeRateSource } : {}),
    durationDays: Math.max(1, nonNegativeNumber(rawBudget.durationDays, DEFAULT_TRAVEL_STATE.budget.durationDays, true)),
    durationNights: nonNegativeNumber(rawBudget.durationNights, DEFAULT_TRAVEL_STATE.budget.durationNights, true),
    paxCount: Math.max(1, nonNegativeNumber(rawBudget.paxCount, DEFAULT_TRAVEL_STATE.budget.paxCount, true)),
    inputMode: rawBudget.inputMode === 'MYR' ? 'MYR' : 'FOREIGN',
    expenses: {
      flightsAndTransport: nonNegativeNumber(rawExpenses.flightsAndTransport, DEFAULT_TRAVEL_STATE.budget.expenses.flightsAndTransport),
      hotelPerNight: nonNegativeNumber(rawExpenses.hotelPerNight, DEFAULT_TRAVEL_STATE.budget.expenses.hotelPerNight),
      foodDailyPerPax: nonNegativeNumber(rawExpenses.foodDailyPerPax, DEFAULT_TRAVEL_STATE.budget.expenses.foodDailyPerPax),
      activities: nonNegativeNumber(rawExpenses.activities, DEFAULT_TRAVEL_STATE.budget.expenses.activities),
      shoppingMisc: nonNegativeNumber(rawExpenses.shoppingMisc, DEFAULT_TRAVEL_STATE.budget.expenses.shoppingMisc),
      contingencyPercent: nonNegativeNumber(rawExpenses.contingencyPercent, DEFAULT_TRAVEL_STATE.budget.expenses.contingencyPercent),
    },
    monthsUntilTrip: Math.max(1, nonNegativeNumber(rawBudget.monthsUntilTrip, DEFAULT_TRAVEL_STATE.budget.monthsUntilTrip, true)),
  };

  const rawTransport = isRecord(value.transport) ? value.transport : {};
  const rawDrive = isRecord(rawTransport.drive) ? rawTransport.drive : {};
  const rawFly = isRecord(rawTransport.fly) ? rawTransport.fly : {};
  const rawTrain = isRecord(rawTransport.train) ? rawTransport.train : {};

  const transport = {
    routeName: stringValue(rawTransport.routeName, DEFAULT_TRAVEL_STATE.transport.routeName),
    paxCount: Math.max(1, nonNegativeNumber(rawTransport.paxCount, DEFAULT_TRAVEL_STATE.transport.paxCount, true)),
    drive: {
      distanceKm: nonNegativeNumber(rawDrive.distanceKm, DEFAULT_TRAVEL_STATE.transport.drive.distanceKm),
      travelTimeMinutes: nonNegativeNumber(rawDrive.travelTimeMinutes, DEFAULT_TRAVEL_STATE.transport.drive.travelTimeMinutes, true),
      fuelConsumptionLPer100Km: nonNegativeNumber(rawDrive.fuelConsumptionLPer100Km, DEFAULT_TRAVEL_STATE.transport.drive.fuelConsumptionLPer100Km),
      tollCost: nonNegativeNumber(rawDrive.tollCost, DEFAULT_TRAVEL_STATE.transport.drive.tollCost),
      parkingCost: nonNegativeNumber(rawDrive.parkingCost, DEFAULT_TRAVEL_STATE.transport.drive.parkingCost),
      wearTearPerKm: nonNegativeNumber(rawDrive.wearTearPerKm, DEFAULT_TRAVEL_STATE.transport.drive.wearTearPerKm),
    },
    fly: {
      flightTicketPerPax: nonNegativeNumber(rawFly.flightTicketPerPax, DEFAULT_TRAVEL_STATE.transport.fly.flightTicketPerPax),
      baggagePerPax: nonNegativeNumber(rawFly.baggagePerPax, DEFAULT_TRAVEL_STATE.transport.fly.baggagePerPax),
      airportTransferCost: nonNegativeNumber(rawFly.airportTransferCost, DEFAULT_TRAVEL_STATE.transport.fly.airportTransferCost),
      parkingAtAirport: nonNegativeNumber(rawFly.parkingAtAirport, DEFAULT_TRAVEL_STATE.transport.fly.parkingAtAirport),
      flightMinutes: nonNegativeNumber(rawFly.flightMinutes, DEFAULT_TRAVEL_STATE.transport.fly.flightMinutes, true),
      airportWaitMinutes: nonNegativeNumber(rawFly.airportWaitMinutes, DEFAULT_TRAVEL_STATE.transport.fly.airportWaitMinutes, true),
    },
    train: {
      ticketPerPax: nonNegativeNumber(rawTrain.ticketPerPax, DEFAULT_TRAVEL_STATE.transport.train.ticketPerPax),
      localTransferCost: nonNegativeNumber(rawTrain.localTransferCost, DEFAULT_TRAVEL_STATE.transport.train.localTransferCost),
      trainMinutes: nonNegativeNumber(rawTrain.trainMinutes, DEFAULT_TRAVEL_STATE.transport.train.trainMinutes, true),
      stationWaitMinutes: nonNegativeNumber(rawTrain.stationWaitMinutes, DEFAULT_TRAVEL_STATE.transport.train.stationWaitMinutes, true),
    },
  };

  return {
    activeTab,
    budget,
    transport,
    itinerary: normalizeJapanItinerary(value.itinerary),
  };
}

const VALID_GOAL_TYPES = new Set<GoalType>(['travel', 'purchase', 'emergency', 'custom']);
const VALID_GOAL_COMMUTE_CHOICES = new Set<GoalCommuteChoice>(['routeA', 'routeB']);

export function normalizeGoalsState(value: unknown): GoalsState {
  if (!isRecord(value)) return DEFAULT_GOALS_STATE;
  const goalType = typeof value.goalType === 'string' && VALID_GOAL_TYPES.has(value.goalType as GoalType)
    ? value.goalType as GoalType
    : DEFAULT_GOALS_STATE.goalType;
  const commuteChoice = typeof value.commuteChoice === 'string'
    && VALID_GOAL_COMMUTE_CHOICES.has(value.commuteChoice as GoalCommuteChoice)
    ? value.commuteChoice as GoalCommuteChoice
    : DEFAULT_GOALS_STATE.commuteChoice;

  return {
    goalType,
    customName: stringValue(value.customName, DEFAULT_GOALS_STATE.customName),
    targetAmount: nonNegativeNumber(value.targetAmount, DEFAULT_GOALS_STATE.targetAmount),
    targetDate: typeof value.targetDate === 'string' && isValidWorkLogDate(value.targetDate)
      ? value.targetDate
      : DEFAULT_GOALS_STATE.targetDate,
    startingAmount: nonNegativeNumber(value.startingAmount, DEFAULT_GOALS_STATE.startingAmount),
    monthlyIncome: nonNegativeNumber(value.monthlyIncome, DEFAULT_GOALS_STATE.monthlyIncome),
    essentialExpenses: nonNegativeNumber(value.essentialExpenses, DEFAULT_GOALS_STATE.essentialExpenses),
    plannedMonthlyContribution: nonNegativeNumber(
      value.plannedMonthlyContribution,
      DEFAULT_GOALS_STATE.plannedMonthlyContribution,
    ),
    commuteChoice,
    includeSubscriptions: value.includeSubscriptions !== false,
    includeInstallments: value.includeInstallments !== false,
  };
}
