import type { CommuteState, Route } from '@/src/types/commute';
import type {
  CashHolding,
  CommitmentPlanType,
  FinanceState,
  FinanceTab,
  GoalTag,
  ProjectionPeriod,
  RunwaySettings,
  SpendingCategory,
  SubscriptionBillingCycle,
  SubscriptionCategory,
  SubscriptionItem,
} from '@/src/types/finance';
import { isSpendingCategory } from '@/src/utils/transactionLedger';
import type {
  CurrencyCode,
  GeneralItineraryStop,
  TravelActualExpense,
  TravelBudgetState,
  TravelChecklistCategory,
  TravelChecklistItem,
  TravelExpenseCategory,
  TravelState,
  TravelTab,
} from '@/src/types/travel';
import type { WorkHoliday, WorkLeaveBalance, WorkLeaveEntry, WorkLogState, WorkProject, WorkProjectStatus, WorkVersion } from '@/src/types/work';
import { DEFAULT_WORK_HOLIDAYS_2027 } from '@/src/data/workHolidays';
import type { GoalCommuteChoice, GoalsState, GoalType } from '@/src/types/goals';
import { normalizeFinancialSnapshots } from '@/src/utils/snapshotCalculator';
import { isGoalInstallmentItems } from '@/src/utils/goalInstallments';
import { isTimelinePurchases } from '@/src/utils/financeTimeline';
import { isTimelineRules } from '@/src/utils/timelineRules';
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
  monthlyHouseholdContribution: 0,
  monthlyInvestment: 0,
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
  includeStock: false,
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

export const DEFAULT_WORK_LEAVE_BALANCE: WorkLeaveBalance = {
  current: 11,
  nextYear: 12,
};

export const DEFAULT_WORK_LOG_STATE: WorkLogState = {
  entries: [],
  projects: [],
  holidays: DEFAULT_WORK_HOLIDAYS_2027.map((item) => ({ ...item })),
  leaveBalance: { ...DEFAULT_WORK_LEAVE_BALANCE },
  leaveEntries: [],
};

export const DEFAULT_GOALS_STATE: GoalsState = {
  goalType: 'travel',
  customName: 'My next goal',
  targetAmount: 15000,
  targetDate: defaultGoalDate(),
  startingAmount: 2000,
  syncFinanceSavings: true,
  monthlyIncome: 8000,
  essentialExpenses: 3500,
  syncFinanceExpenses: true,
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

  const projectId = stringValue(value.projectId, '').trim();
  const entry: WorkVersion = {
    id,
    version,
    releaseDate,
    notes: stringValue(value.notes, ''),
  };
  if (projectId) entry.projectId = projectId;
  return entry;
}

const VALID_WORK_PROJECT_STATUSES = new Set<WorkProjectStatus>(['active', 'on-hold', 'done']);

function normalizeWorkProject(value: unknown, index: number, seenIds: Set<string>): WorkProject | null {
  if (!isRecord(value)) return null;

  const name = stringValue(value.name, '').trim();
  if (!name) return null;

  const fallbackId = `work-project-${index + 1}`;
  const suppliedId = stringValue(value.id, '').trim();
  let id = suppliedId || fallbackId;
  if (seenIds.has(id)) {
    let suffix = index + 1;
    while (seenIds.has(`${id}-${suffix}`)) suffix += 1;
    id = `${id}-${suffix}`;
  }
  seenIds.add(id);

  const project: WorkProject = {
    id,
    name,
    description: stringValue(value.description, ''),
    updatedAt: stringValue(value.updatedAt, ''),
  };
  if (typeof value.status === 'string' && VALID_WORK_PROJECT_STATUSES.has(value.status as WorkProjectStatus)) {
    project.status = value.status as WorkProjectStatus;
  }
  return project;
}

function normalizeWorkHoliday(value: unknown, index: number, seenIds: Set<string>): WorkHoliday | null {
  if (!isRecord(value)) return null;

  const date = stringValue(value.date, '').trim();
  const name = stringValue(value.name, '').trim();
  if (!isValidWorkLogDate(date) || !name) return null;

  const fallbackId = `work-holiday-${index + 1}`;
  const suppliedId = stringValue(value.id, '').trim();
  let id = suppliedId || fallbackId;
  if (seenIds.has(id)) {
    let suffix = index + 1;
    while (seenIds.has(`${id}-${suffix}`)) suffix += 1;
    id = `${id}-${suffix}`;
  }
  seenIds.add(id);

  const holiday: WorkHoliday = {
    id,
    date,
    name,
    usEasternDates: stringValue(value.usEasternDates, '').trim(),
    remarks: stringValue(value.remarks, '').trim(),
  };
  if (typeof value.highlight === 'boolean') {
    holiday.highlight = value.highlight;
  }
  return holiday;
}

function normalizeWorkLeaveBalance(value: unknown): WorkLeaveBalance {
  if (!isRecord(value)) return { ...DEFAULT_WORK_LEAVE_BALANCE };
  return {
    current: nonNegativeNumber(value.current, DEFAULT_WORK_LEAVE_BALANCE.current),
    nextYear: nonNegativeNumber(value.nextYear, DEFAULT_WORK_LEAVE_BALANCE.nextYear),
  };
}

function normalizeWorkLeaveEntry(value: unknown, index: number, seenIds: Set<string>): WorkLeaveEntry | null {
  if (!isRecord(value)) return null;

  const rawStart = stringValue(value.startDate, '').trim();
  const rawEnd = stringValue(value.endDate, '').trim();
  if (!isValidWorkLogDate(rawStart) || !isValidWorkLogDate(rawEnd)) return null;

  const [startDate, endDate] = rawStart <= rawEnd ? [rawStart, rawEnd] : [rawEnd, rawStart];
  const fallbackId = `work-leave-${index + 1}`;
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
    startDate,
    endDate,
    note: stringValue(value.note, '').trim(),
  };
}

export function normalizeWorkLogState(value: unknown): WorkLogState {
  if (!isRecord(value) || !Array.isArray(value.entries)) return DEFAULT_WORK_LOG_STATE;

  const seenIds = new Set<string>();
  const entries = value.entries
    .map((entry, index) => normalizeWorkVersion(entry, index, seenIds))
    .filter((entry): entry is WorkVersion => entry !== null);

  const seenProjectIds = new Set<string>();
  const projects = Array.isArray(value.projects)
    ? value.projects
        .map((project, index) => normalizeWorkProject(project, index, seenProjectIds))
        .filter((project): project is WorkProject => project !== null)
    : [];

  const seenHolidayIds = new Set<string>();
  const holidays = Array.isArray(value.holidays)
    ? value.holidays
        .map((holiday, index) => normalizeWorkHoliday(holiday, index, seenHolidayIds))
        .filter((holiday): holiday is WorkHoliday => holiday !== null)
    : DEFAULT_WORK_HOLIDAYS_2027.map((item) => ({ ...item }));

  const leaveBalance = normalizeWorkLeaveBalance(value.leaveBalance);

  const seenLeaveIds = new Set<string>();
  const leaveEntries = Array.isArray(value.leaveEntries)
    ? value.leaveEntries
        .map((entry, index) => normalizeWorkLeaveEntry(entry, index, seenLeaveIds))
        .filter((entry): entry is WorkLeaveEntry => entry !== null)
    : [];

  return { entries, projects, holidays, leaveBalance, leaveEntries };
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
  '10years',
  '20years',
  '30years',
  '40years',
  '50years',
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
    ...(holding.recurringInvestment!==undefined?{recurringInvestment:holding.recurringInvestment===true}:{}),
    ...(holding.investedCapital!==undefined?{investedCapital:nonNegativeNumber(holding.investedCapital,0)}:{}),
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
  const startDate = typeof value.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.startDate)
    ? value.startDate
    : null;

  const sub: SubscriptionItem = {
    id,
    name,
    amount: nonNegativeNumber(value.amount, 0),
    billingCycle,
    category,
    renewalDate,
    ...(startDate ? { startDate } : {}),
    isActive: value.isActive !== false,
    ...(Number.isInteger(value.billingAnchorDay)&&Number(value.billingAnchorDay)>=1&&Number(value.billingAnchorDay)<=31?{billingAnchorDay:Number(value.billingAnchorDay)}:{}),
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
    monthlyHouseholdContribution: nonNegativeNumber(value.monthlyHouseholdContribution, 0),
    monthlyInvestment: nonNegativeNumber(value.monthlyInvestment, 0),
    ...(typeof value.investmentCapitalAsOfMonth==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value.investmentCapitalAsOfMonth)?{investmentCapitalAsOfMonth:value.investmentCapitalAsOfMonth}:{}),
    includeSubscriptions: value.includeSubscriptions !== false,
    targetRunwayMonths: Math.max(1, Math.min(120, nonNegativeNumber(value.targetRunwayMonths, DEFAULT_RUNWAY_SETTINGS.targetRunwayMonths, true))),
    ...(typeof value.useSurvivalMode === 'boolean' ? { useSurvivalMode: value.useSurvivalMode } : {}),
    ...(typeof value.survivalDailyExpense === 'number' && Number.isFinite(value.survivalDailyExpense) && value.survivalDailyExpense >= 0
      ? { survivalDailyExpense: value.survivalDailyExpense }
      : {}),
    ...(typeof value.survivalIncludeHousehold === 'boolean' ? { survivalIncludeHousehold: value.survivalIncludeHousehold } : {}),
    ...(typeof value.survivalIncludeSubscriptions === 'boolean' ? { survivalIncludeSubscriptions: value.survivalIncludeSubscriptions } : {}),
    ...(typeof value.survivalIncludeFd === 'boolean' ? { survivalIncludeFd: value.survivalIncludeFd } : {}),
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

  const activeTab: FinanceTab = value.activeTab === 'overview' || value.activeTab === 'accounts' || value.activeTab === 'activity' || value.activeTab === 'planning' || value.activeTab === 'salary' || value.activeTab === 'tax' ? value.activeTab : value.activeTab === 'runway'
    ? 'runway'
    : value.activeTab === 'timeline' ? 'timeline'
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
  const categoryBudgets = isRecord(value.categoryBudgets)
    ? Object.fromEntries(
        Object.entries(value.categoryBudgets)
          .filter(([k, v]) => isSpendingCategory(k) && typeof v === 'number' && Number.isFinite(v) && v > 0)
          .map(([k, v]) => [k, Math.round((v as number) * 100) / 100]),
      ) as Partial<Record<SpendingCategory, number>>
    : undefined;

  return {
    activeTab,
    holdings,
    ...(value.ledger !== undefined ? { ledger: value.ledger as FinanceState['ledger'] } : {}),
    ...(value.workflows !== undefined ? { workflows: value.workflows as FinanceState['workflows'] } : {}),
    snapshots: normalizeFinancialSnapshots(value.snapshots),
    includeEpf: value.includeEpf === true,
    includeStock: value.includeEpf === true || value.includeStock === true,
    ...(categoryBudgets && Object.keys(categoryBudgets).length ? { categoryBudgets } : {}),
    ...(isTimelinePurchases(value.timelinePurchases) ? { timelinePurchases: value.timelinePurchases } : {}),
    ...(isTimelineRules(value.timelineRules) ? { timelineRules: value.timelineRules } : {}),
    purchase: {
      ...(typeof purchase.ledgerPlanId==='string'&&purchase.ledgerPlanId.length>0&&purchase.ledgerPlanId.length<=100?{ledgerPlanId:purchase.ledgerPlanId}:{}),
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

const VALID_CHECKLIST_CATEGORIES = new Set<TravelChecklistCategory>(['documents', 'bookings', 'money', 'packing', 'other']);
const VALID_EXPENSE_CATEGORIES = new Set<TravelExpenseCategory>(['transport', 'stay', 'food', 'activities', 'shopping']);

function normalizeChecklist(value: unknown): TravelChecklistItem[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const items: TravelChecklistItem[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
    if (typeof item.label !== 'string' || !item.label.trim()) continue;
    const category: TravelChecklistCategory = typeof item.category === 'string' && VALID_CHECKLIST_CATEGORIES.has(item.category as TravelChecklistCategory)
      ? item.category as TravelChecklistCategory
      : 'other';
    seen.add(item.id);
    items.push({
      id: item.id,
      label: item.label.trim().slice(0, 140),
      category,
      done: item.done === true,
    });
  }
  return items.length ? items : undefined;
}

function normalizeActualExpenses(value: unknown): TravelActualExpense[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const items: TravelActualExpense[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
    if (typeof item.date !== 'string' || !isValidWorkLogDate(item.date)) continue;
    if (typeof item.category !== 'string' || !VALID_EXPENSE_CATEGORIES.has(item.category as TravelExpenseCategory)) continue;
    if (typeof item.title !== 'string' || !item.title.trim()) continue;
    if (typeof item.amount !== 'number' || !Number.isFinite(item.amount) || item.amount < 0) continue;
    if (typeof item.amountMyr !== 'number' || !Number.isFinite(item.amountMyr) || item.amountMyr < 0) continue;
    const currency: CurrencyCode = typeof item.currency === 'string' && VALID_CURRENCIES.has(item.currency as CurrencyCode)
      ? item.currency as CurrencyCode
      : 'MYR';
    seen.add(item.id);
    const note = typeof item.note === 'string' && item.note.trim() ? item.note.trim().slice(0, 200) : undefined;
    items.push({
      id: item.id,
      date: item.date,
      category: item.category as TravelExpenseCategory,
      title: item.title.trim().slice(0, 140),
      amount: Math.round(item.amount * 100) / 100,
      currency,
      amountMyr: Math.round(item.amountMyr * 100) / 100,
      ...(note ? { note } : {}),
    });
  }
  return items.length ? items : undefined;
}

function normalizeCustomStops(value: unknown): GeneralItineraryStop[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const items: GeneralItineraryStop[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
    if (typeof item.placeName !== 'string' || !item.placeName.trim()) continue;
    const nights = nonNegativeNumber(item.nights, 0, true);
    seen.add(item.id);
    const est = typeof item.estimatedCostMyr === 'number' && Number.isFinite(item.estimatedCostMyr) && item.estimatedCostMyr >= 0
      ? Math.round(item.estimatedCostMyr * 100) / 100
      : undefined;
    items.push({
      id: item.id,
      placeName: item.placeName.trim().slice(0, 120),
      nights,
      activities: typeof item.activities === 'string' ? item.activities.trim().slice(0, 400) : '',
      notes: typeof item.notes === 'string' ? item.notes.trim().slice(0, 500) : '',
      ...(est !== undefined ? { estimatedCostMyr: est } : {}),
    });
  }
  return items.length ? items : undefined;
}

export function normalizeTravelState(value: unknown): TravelState {
  if (!isRecord(value)) return DEFAULT_TRAVEL_STATE;

  const activeTab: TravelTab = value.activeTab === 'transport' || value.activeTab === 'itinerary' || value.activeTab === 'tracker' ? value.activeTab : 'budget';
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
    ...(typeof rawBudget.startDate === 'string' && isValidWorkLogDate(rawBudget.startDate) ? { startDate: rawBudget.startDate } : {}),
    ...(typeof rawBudget.endDate === 'string' && isValidWorkLogDate(rawBudget.endDate) ? { endDate: rawBudget.endDate } : {}),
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

  const checklist = normalizeChecklist(value.checklist);
  const actualExpenses = normalizeActualExpenses(value.actualExpenses);
  const customStops = normalizeCustomStops(value.customStops);

  return {
    activeTab,
    budget,
    transport,
    itinerary: normalizeJapanItinerary(value.itinerary),
    ...(checklist ? { checklist } : {}),
    ...(actualExpenses ? { actualExpenses } : {}),
    ...(customStops ? { customStops } : {}),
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
    targetDate: typeof value.targetDate === 'string' && (value.targetDate === '' || isValidWorkLogDate(value.targetDate))
      ? value.targetDate
      : DEFAULT_GOALS_STATE.targetDate,
    startingAmount: nonNegativeNumber(value.startingAmount, DEFAULT_GOALS_STATE.startingAmount),
    syncFinanceSavings: value.syncFinanceSavings !== false,
    monthlyIncome: nonNegativeNumber(value.monthlyIncome, DEFAULT_GOALS_STATE.monthlyIncome),
    essentialExpenses: nonNegativeNumber(value.essentialExpenses, DEFAULT_GOALS_STATE.essentialExpenses),
    syncFinanceExpenses: value.syncFinanceExpenses === true,
    plannedMonthlyContribution: nonNegativeNumber(
      value.plannedMonthlyContribution,
      DEFAULT_GOALS_STATE.plannedMonthlyContribution,
    ),
    commuteChoice,
    includeSubscriptions: value.includeSubscriptions !== false,
    includeInstallments: value.includeInstallments !== false,
    ...(isGoalInstallmentItems(value.installmentItems) ? { installmentItems: value.installmentItems } : {}),
    ...(Array.isArray(value.excludedSubscriptionIds) && value.excludedSubscriptionIds.every(id => typeof id === 'string') ? { excludedSubscriptionIds: value.excludedSubscriptionIds } : {}),
    ...(Array.isArray(value.excludedCommitmentIds) && value.excludedCommitmentIds.every(id => typeof id === 'string') ? { excludedCommitmentIds: value.excludedCommitmentIds } : {}),
    ...(isRecord(value.cashflowOverrides) ? { cashflowOverrides: Object.fromEntries(
      ['subscriptions', 'routeA', 'routeB', 'installment', 'installmentMonths'].filter(key => typeof value.cashflowOverrides === 'object' && value.cashflowOverrides !== null && typeof (value.cashflowOverrides as Record<string, unknown>)[key] === 'number' && Number.isFinite((value.cashflowOverrides as Record<string, number>)[key]) && (value.cashflowOverrides as Record<string, number>)[key] >= 0 && (key !== 'installmentMonths' || (Number.isInteger((value.cashflowOverrides as Record<string, number>)[key]) && (value.cashflowOverrides as Record<string, number>)[key] <= 600))).map(key => [key, (value.cashflowOverrides as Record<string, number>)[key]]),
    ) } : {}),
  };
}
