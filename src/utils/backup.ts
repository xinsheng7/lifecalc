import {
  DEFAULT_TRAVEL_STATE,
  DEFAULT_GOALS_STATE,
  DEFAULT_WORK_LOG_STATE,
  normalizeCommuteState,
  normalizeFinanceState,
  normalizeTravelState,
  normalizeWorkLogState,
  normalizeGoalsState,
  isValidWorkLogDate,
} from '@/src/state/defaults';
import {
  createCommuteScenarioCollection,
  createTravelScenarioCollection,
  normalizeCommuteScenarioCollection,
  normalizeTravelScenarioCollection,
} from '@/src/state/scenarios';
import type { CommuteState, Route } from '@/src/types/commute';
import type {
  CashHolding,
  FinanceState,
  GoalTag,
  ProjectionPeriod,
  Purchase,
  RunwaySettings,
  SubscriptionCategory,
  SubscriptionItem,
} from '@/src/types/finance';
import type { ScenarioCollection } from '@/src/types/scenarios';
import type { CurrencyCode, TravelState } from '@/src/types/travel';
import type { WorkLogState, WorkVersion } from '@/src/types/work';
import type { GoalsState, GoalType, GoalCommuteChoice } from '@/src/types/goals';

export const LIFECALC_BACKUP_FORMAT = 'lifecalc-backup';
export const LIFECALC_BACKUP_VERSION = 7;

export interface LifeCalcBackup {
  format: typeof LIFECALC_BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  'lifecalc.commute': CommuteState;
  'lifecalc.finance': FinanceState;
  'lifecalc.workLog': WorkLogState;
  'lifecalc.travel'?: TravelState;
  'lifecalc.commuteScenarios': ScenarioCollection<CommuteState>;
  'lifecalc.travelScenarios': ScenarioCollection<TravelState>;
  'lifecalc.goals': GoalsState;
}

export interface ParsedLifeCalcBackup {
  commute: CommuteState;
  finance: FinanceState;
  workLog: WorkLogState | null;
  travel: TravelState | null;
  commuteScenarios: ScenarioCollection<CommuteState>;
  travelScenarios: ScenarioCollection<TravelState> | null;
  goals: GoalsState | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNonNegativeNumber(value: unknown, integer = false): value is number {
  return typeof value === 'number'
    && Number.isFinite(value)
    && value >= 0
    && (!integer || Number.isInteger(value));
}

function isRoute(value: unknown): value is Route {
  if (!isRecord(value)) return false;
  return isString(value.name)
    && isNonNegativeNumber(value.distanceKm)
    && isNonNegativeNumber(value.travelTimeMinutes, true)
    && isNonNegativeNumber(value.fuelConsumptionLPer100Km)
    && isNonNegativeNumber(value.tollCost)
    && isNonNegativeNumber(value.parkingCost);
}

function isCommuteState(value: unknown): value is CommuteState {
  if (!isRecord(value) || !isRecord(value.settings)) return false;
  return isRoute(value.routeA)
    && isRoute(value.routeB)
    && isNonNegativeNumber(value.settings.fuelPricePerLiter)
    && isNonNegativeNumber(value.settings.officeDaysPerMonth, true)
    && isNonNegativeNumber(value.settings.tripsPerDay, true)
    && (value.settings.hourlyTimeValue === undefined || isNonNegativeNumber(value.settings.hourlyTimeValue));
}

function isFixedDepositTenure(value: unknown): value is number | null {
  return value === null
    || (typeof value === 'number' && Number.isInteger(value) && value > 0);
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && isValidWorkLogDate(value);
}

const VALID_GOAL_TAGS = new Set<GoalTag>(['emergency', 'sinking_fund', 'general', 'investment']);

function isCashHolding(value: unknown, requireFixedDepositTenure: boolean, requireCurrentFields: boolean): value is CashHolding {
  if (!isRecord(value)) return false;
  const hasBaseFields = isString(value.id)
    && value.id.trim().length > 0
    && isString(value.name)
    && isNonNegativeNumber(value.balance)
    && isNonNegativeNumber(value.annualRatePercent)
    && typeof value.isEpf === 'boolean';
  if (!hasBaseFields) return false;

  const hasTenure = Object.prototype.hasOwnProperty.call(value, 'fixedDepositTenureMonths');
  if (!hasTenure) return !requireFixedDepositTenure;
  if (!isFixedDepositTenure(value.fixedDepositTenureMonths)) return false;
  if (value.isEpf === true && value.fixedDepositTenureMonths !== null) return false;
  if (!requireCurrentFields) return true;
  if (value.goalTag !== undefined && (typeof value.goalTag !== 'string' || !VALID_GOAL_TAGS.has(value.goalTag as GoalTag))) {
    return false;
  }
  return value.placementDate === undefined
    || value.placementDate === null
    || isIsoDate(value.placementDate);
}

function isPurchase(value: unknown): value is Purchase {
  if (!isRecord(value)) return false;
  return isString(value.name)
    && (value.paymentMode === 'cash' || value.paymentMode === 'installment')
    && isNonNegativeNumber(value.price)
    && isNonNegativeNumber(value.downPayment)
    && isNonNegativeNumber(value.monthlyPayment)
    && isNonNegativeNumber(value.installmentMonths, true)
    && value.installmentMonths >= 1
    && (value.cashDiscountPercent === undefined || isNonNegativeNumber(value.cashDiscountPercent));
}

const VALID_PROJECTION_PERIODS = new Set<ProjectionPeriod>([
  '1month',
  '3months',
  '6months',
  '9months',
  '10months',
  '1year',
  '3years',
  '5years',
]);

const VALID_SUBSCRIPTION_CATEGORIES = new Set<SubscriptionCategory>([
  'utilities', 'entertainment', 'fitness', 'insurance', 'software', 'lifestyle', 'other',
]);

function isSubscription(value: unknown): value is SubscriptionItem {
  if (!isRecord(value)) return false;
  return isString(value.id)
    && value.id.trim().length > 0
    && isString(value.name)
    && value.name.trim().length > 0
    && isNonNegativeNumber(value.amount)
    && (value.billingCycle === 'monthly' || value.billingCycle === 'annual')
    && typeof value.category === 'string'
    && VALID_SUBSCRIPTION_CATEGORIES.has(value.category as SubscriptionCategory)
    && (value.renewalDate === undefined || value.renewalDate === null || isIsoDate(value.renewalDate))
    && typeof value.isActive === 'boolean'
    && (value.notes === undefined || isString(value.notes));
}

function isRunwaySettings(value: unknown): value is RunwaySettings {
  return isRecord(value)
    && isNonNegativeNumber(value.monthlyBaseExpenses)
    && typeof value.includeSubscriptions === 'boolean'
    && isNonNegativeNumber(value.targetRunwayMonths, true)
    && value.targetRunwayMonths >= 1;
}

function isFinanceState(
  value: unknown,
  requireFixedDepositTenure: boolean,
  requireCurrentFields: boolean,
): value is FinanceState {
  if (!isRecord(value) || !Array.isArray(value.holdings) || value.holdings.length === 0) return false;
  if (!value.holdings.every((holding) => isCashHolding(holding, requireFixedDepositTenure, requireCurrentFields))) return false;

  const holdingIds = (value.holdings as CashHolding[]).map((holding) => holding.id);
  const hasValidBaseState = new Set(holdingIds).size === holdingIds.length
    && typeof value.includeEpf === 'boolean'
    && isPurchase(value.purchase)
    && typeof value.projectionPeriod === 'string'
    && VALID_PROJECTION_PERIODS.has(value.projectionPeriod as ProjectionPeriod);
  if (!hasValidBaseState || !requireCurrentFields) return hasValidBaseState;
  if (value.activeTab !== undefined
    && value.activeTab !== 'cash'
    && value.activeTab !== 'runway'
    && value.activeTab !== 'subscriptions') return false;
  if (!Array.isArray(value.subscriptions) || !value.subscriptions.every(isSubscription)) return false;
  const subscriptionIds = (value.subscriptions as SubscriptionItem[]).map((subscription) => subscription.id);
  return new Set(subscriptionIds).size === subscriptionIds.length && isRunwaySettings(value.runway);
}

function isWorkVersion(value: unknown): value is WorkVersion {
  if (!isRecord(value)) return false;
  return isString(value.id)
    && value.id.trim().length > 0
    && isString(value.version)
    && value.version.trim().length > 0
    && isString(value.releaseDate)
    && isValidWorkLogDate(value.releaseDate)
    && isString(value.notes);
}

function isWorkLogState(value: unknown): value is WorkLogState {
  if (!isRecord(value) || !Array.isArray(value.entries)) return false;
  if (!value.entries.every(isWorkVersion)) return false;

  const entryIds = value.entries.map((entry) => entry.id);
  return new Set(entryIds).size === entryIds.length;
}

const VALID_GOAL_TYPES = new Set<GoalType>(['travel', 'purchase', 'emergency', 'custom']);
const VALID_GOAL_COMMUTE_CHOICES = new Set<GoalCommuteChoice>(['routeA', 'routeB']);

function isGoalsState(value: unknown): value is GoalsState {
  return isRecord(value)
    && typeof value.goalType === 'string'
    && VALID_GOAL_TYPES.has(value.goalType as GoalType)
    && isString(value.customName)
    && isNonNegativeNumber(value.targetAmount)
    && isIsoDate(value.targetDate)
    && isNonNegativeNumber(value.startingAmount)
    && isNonNegativeNumber(value.monthlyIncome)
    && isNonNegativeNumber(value.essentialExpenses)
    && isNonNegativeNumber(value.plannedMonthlyContribution)
    && typeof value.commuteChoice === 'string'
    && VALID_GOAL_COMMUTE_CHOICES.has(value.commuteChoice as GoalCommuteChoice)
    && typeof value.includeSubscriptions === 'boolean'
    && typeof value.includeInstallments === 'boolean';
}

const VALID_CURRENCIES = new Set<CurrencyCode>([
  'MYR', 'JPY', 'THB', 'SGD', 'KRW', 'TWD', 'EUR', 'GBP', 'USD', 'CNY', 'AUD', 'IDR', 'VND',
]);

function isTravelState(value: unknown): value is TravelState {
  if (!isRecord(value)) return false;
  if (value.activeTab !== 'budget' && value.activeTab !== 'transport') return false;
  if (!isRecord(value.budget)) return false;

  const budget = value.budget;
  if (!isRecord(budget.expenses)) return false;
  const expenses = budget.expenses;

  const hasValidBudget = isString(budget.destinationName)
    && typeof budget.currencyCode === 'string'
    && VALID_CURRENCIES.has(budget.currencyCode as CurrencyCode)
    && isNonNegativeNumber(budget.exchangeRateToMyr)
    && isNonNegativeNumber(budget.durationDays, true)
    && isNonNegativeNumber(budget.durationNights, true)
    && isNonNegativeNumber(budget.paxCount, true)
    && (budget.inputMode === 'FOREIGN' || budget.inputMode === 'MYR')
    && isNonNegativeNumber(expenses.flightsAndTransport)
    && isNonNegativeNumber(expenses.hotelPerNight)
    && isNonNegativeNumber(expenses.foodDailyPerPax)
    && isNonNegativeNumber(expenses.activities)
    && isNonNegativeNumber(expenses.shoppingMisc)
    && isNonNegativeNumber(expenses.contingencyPercent)
    && isNonNegativeNumber(budget.monthsUntilTrip, true);

  if (!hasValidBudget) return false;
  if (budget.exchangeRateMode !== undefined
    && budget.exchangeRateMode !== 'preset'
    && budget.exchangeRateMode !== 'live'
    && budget.exchangeRateMode !== 'manual') return false;
  if (budget.exchangeRateUpdatedAt !== undefined
    && (typeof budget.exchangeRateUpdatedAt !== 'string' || !Number.isFinite(Date.parse(budget.exchangeRateUpdatedAt)))) return false;
  if (budget.exchangeRateSource !== undefined && !isString(budget.exchangeRateSource)) return false;

  if (!isRecord(value.transport)) return false;
  const transport = value.transport;
  if (!isRecord(transport.drive) || !isRecord(transport.fly) || !isRecord(transport.train)) {
    return false;
  }

  const drive = transport.drive;
  const fly = transport.fly;
  const train = transport.train;

  return isString(transport.routeName)
    && isNonNegativeNumber(transport.paxCount, true)
    && isNonNegativeNumber(drive.distanceKm)
    && isNonNegativeNumber(drive.travelTimeMinutes, true)
    && isNonNegativeNumber(drive.fuelConsumptionLPer100Km)
    && isNonNegativeNumber(drive.tollCost)
    && isNonNegativeNumber(drive.parkingCost)
    && isNonNegativeNumber(drive.wearTearPerKm)
    && isNonNegativeNumber(fly.flightTicketPerPax)
    && isNonNegativeNumber(fly.baggagePerPax)
    && isNonNegativeNumber(fly.airportTransferCost)
    && isNonNegativeNumber(fly.parkingAtAirport)
    && isNonNegativeNumber(fly.flightMinutes, true)
    && isNonNegativeNumber(fly.airportWaitMinutes, true)
    && isNonNegativeNumber(train.ticketPerPax)
    && isNonNegativeNumber(train.localTransferCost)
    && isNonNegativeNumber(train.trainMinutes, true)
    && isNonNegativeNumber(train.stationWaitMinutes, true);
}

function isScenarioCollection<T>(value: unknown, isState: (state: unknown) => state is T): value is ScenarioCollection<T> {
  if (!isRecord(value) || typeof value.activeId !== 'string' || !Array.isArray(value.items) || value.items.length === 0) return false;
  const ids = new Set<string>();
  for (const item of value.items) {
    if (!isRecord(item)
      || typeof item.id !== 'string'
      || !item.id
      || typeof item.name !== 'string'
      || typeof item.updatedAt !== 'string'
      || !Number.isFinite(Date.parse(item.updatedAt))
      || !isState(item.state)
      || ids.has(item.id)) return false;
    ids.add(item.id);
  }
  return ids.has(value.activeId);
}

export function createLifeCalcBackup(
  commute: CommuteState,
  finance: FinanceState,
  workLogOrExportedAt?: WorkLogState | Date,
  travelOrExportedAt?: TravelState | Date,
  requestedExportedAt?: Date,
  requestedCommuteScenarios?: ScenarioCollection<CommuteState>,
  requestedTravelScenarios?: ScenarioCollection<TravelState>,
  requestedGoals?: GoalsState,
): LifeCalcBackup {
  let workLog = DEFAULT_WORK_LOG_STATE;
  let travel = DEFAULT_TRAVEL_STATE;
  let exportedAt = new Date();

  if (workLogOrExportedAt instanceof Date) {
    exportedAt = workLogOrExportedAt;
  } else if (workLogOrExportedAt) {
    workLog = workLogOrExportedAt;
    if (travelOrExportedAt instanceof Date) {
      exportedAt = travelOrExportedAt;
    } else if (travelOrExportedAt) {
      travel = travelOrExportedAt;
      if (requestedExportedAt instanceof Date) {
        exportedAt = requestedExportedAt;
      }
    }
  }

  return {
    format: LIFECALC_BACKUP_FORMAT,
    schemaVersion: LIFECALC_BACKUP_VERSION,
    exportedAt: exportedAt.toISOString(),
    'lifecalc.commute': commute,
    'lifecalc.finance': finance,
    'lifecalc.workLog': workLog,
    'lifecalc.travel': travel,
    'lifecalc.commuteScenarios': requestedCommuteScenarios ?? createCommuteScenarioCollection(commute),
    'lifecalc.travelScenarios': requestedTravelScenarios ?? createTravelScenarioCollection(travel),
    'lifecalc.goals': requestedGoals ?? DEFAULT_GOALS_STATE,
  };
}

export function parseLifeCalcBackup(value: unknown): ParsedLifeCalcBackup {
  if (!isRecord(value) || value.format !== LIFECALC_BACKUP_FORMAT) {
    throw new Error('This file is not a LifeCalc backup.');
  }
  if (
    value.schemaVersion !== 1
    && value.schemaVersion !== 2
    && value.schemaVersion !== 3
    && value.schemaVersion !== 4
    && value.schemaVersion !== 5
    && value.schemaVersion !== 6
    && value.schemaVersion !== LIFECALC_BACKUP_VERSION
  ) {
    if (typeof value.schemaVersion === 'number' && value.schemaVersion > LIFECALC_BACKUP_VERSION) {
      throw new Error('This backup was created by a newer version of LifeCalc.');
    }
    throw new Error('This LifeCalc backup version is not supported.');
  }
  if (typeof value.exportedAt !== 'string' || !Number.isFinite(Date.parse(value.exportedAt))) {
    throw new Error('This backup has invalid export information.');
  }

  const commute = value['lifecalc.commute'];
  const finance = value['lifecalc.finance'];
  if (commute === undefined || finance === undefined) {
    throw new Error('The backup must contain both commute and finance data.');
  }
  if (!isCommuteState(commute)) {
    throw new Error('The commute data in this backup is invalid.');
  }
  if (!isFinanceState(finance, value.schemaVersion >= 3, value.schemaVersion >= 6)) {
    throw new Error('The finance data in this backup is invalid.');
  }

  let workLog: WorkLogState | null = null;
  if (value.schemaVersion >= 2) {
    const storedWorkLog = value['lifecalc.workLog'];
    if (storedWorkLog === undefined) {
      throw new Error('The backup must contain work log data.');
    }
    if (!isWorkLogState(storedWorkLog)) {
      throw new Error('The work log data in this backup is invalid.');
    }
    workLog = normalizeWorkLogState(storedWorkLog);
  }

  let travel: TravelState | null = null;
  if (value.schemaVersion >= 4 || value['lifecalc.travel'] !== undefined) {
    const storedTravel = value['lifecalc.travel'];
    if (value.schemaVersion >= 4 && storedTravel === undefined) {
      throw new Error('The backup must contain travel data.');
    }
    if (storedTravel !== undefined) {
      if (!isTravelState(storedTravel)) {
        throw new Error('The travel data in this backup is invalid.');
      }
      travel = normalizeTravelState(storedTravel);
    }
  }

  let commuteScenarios = createCommuteScenarioCollection(normalizeCommuteState(commute));
  let travelScenarios = travel ? createTravelScenarioCollection(travel) : null;
  if (value.schemaVersion >= 6) {
    const storedCommuteScenarios = value['lifecalc.commuteScenarios'];
    const storedTravelScenarios = value['lifecalc.travelScenarios'];
    if (!isScenarioCollection(storedCommuteScenarios, isCommuteState)) {
      throw new Error('The commute scenarios in this backup are invalid.');
    }
    if (!isScenarioCollection(storedTravelScenarios, isTravelState)) {
      throw new Error('The travel scenarios in this backup are invalid.');
    }
    commuteScenarios = normalizeCommuteScenarioCollection(storedCommuteScenarios);
    travelScenarios = normalizeTravelScenarioCollection(storedTravelScenarios);
  }

  let goals: GoalsState | null = null;
  if (value.schemaVersion >= 7) {
    const storedGoals = value['lifecalc.goals'];
    if (!isGoalsState(storedGoals)) {
      throw new Error('The goals data in this backup is invalid.');
    }
    goals = normalizeGoalsState(storedGoals);
  }

  const normalizedCommute = normalizeCommuteState(commute);
  const normalizedTravel = travel ? normalizeTravelState(travel) : null;
  commuteScenarios = {
    ...commuteScenarios,
    items: commuteScenarios.items.map((item) => item.id === commuteScenarios.activeId
      ? { ...item, state: normalizedCommute }
      : item),
  };
  if (travelScenarios && normalizedTravel) {
    const currentTravelScenarios = travelScenarios;
    travelScenarios = {
      ...currentTravelScenarios,
      items: currentTravelScenarios.items.map((item) => item.id === currentTravelScenarios.activeId
        ? { ...item, state: normalizedTravel }
        : item),
    };
  }

  return {
    commute: normalizedCommute,
    finance: normalizeFinanceState(finance),
    workLog,
    travel: normalizedTravel,
    commuteScenarios,
    travelScenarios,
    goals,
  };
}

export function parseLifeCalcBackupText(text: string): ParsedLifeCalcBackup {
  try {
    return parseLifeCalcBackup(JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('This file does not contain valid JSON.');
    }
    throw error;
  }
}

export function createBackupFilename(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `lifecalc-backup-${year}-${month}-${day}.json`;
}
