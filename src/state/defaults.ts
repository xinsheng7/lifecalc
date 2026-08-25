import type { CommuteState, Route } from '@/src/types/commute';
import type { CashHolding, FinanceState, ProjectionPeriod } from '@/src/types/finance';
import type { WorkLogState, WorkVersion } from '@/src/types/work';

export const DEFAULT_COMMUTE_STATE: CommuteState = {
  routeA: { name: 'Highway', distanceKm: 28, travelTimeMinutes: 32, fuelConsumptionLPer100Km: 7.2, tollCost: 4.8, parkingCost: 0 },
  routeB: { name: 'Normal Road', distanceKm: 23, travelTimeMinutes: 51, fuelConsumptionLPer100Km: 8.5, tollCost: 0, parkingCost: 0 },
  settings: { fuelPricePerLiter: 2.05, officeDaysPerMonth: 22, tripsPerDay: 2 },
};

export const DEFAULT_FINANCE_STATE: FinanceState = {
  holdings: [
    { id: 'high-yield-savings', name: 'High-yield savings', balance: 30000, annualRatePercent: 4, isEpf: false, fixedDepositTenureMonths: null },
    { id: 'flexible-cash', name: 'Flexible cash', balance: 15000, annualRatePercent: 3, isEpf: false, fixedDepositTenureMonths: null },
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
  },
};

export const DEFAULT_WORK_LOG_STATE: WorkLogState = {
  entries: [],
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

  return {
    id,
    name,
    balance: nonNegativeNumber(holding.balance, 0),
    annualRatePercent: nonNegativeNumber(holding.annualRatePercent, 0),
    isEpf: inferredEpf,
    fixedDepositTenureMonths: inferredEpf ? null : fixedDepositTenure(holding.fixedDepositTenureMonths),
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

  return {
    holdings,
    includeEpf: value.includeEpf === true,
    purchase: {
      name: stringValue(purchase.name, DEFAULT_FINANCE_STATE.purchase.name),
      price: nonNegativeNumber(purchase.price, DEFAULT_FINANCE_STATE.purchase.price),
      paymentMode: purchase.paymentMode === 'installment' ? 'installment' : 'cash',
      downPayment: nonNegativeNumber(purchase.downPayment, DEFAULT_FINANCE_STATE.purchase.downPayment),
      monthlyPayment: nonNegativeNumber(purchase.monthlyPayment, DEFAULT_FINANCE_STATE.purchase.monthlyPayment),
      installmentMonths: Math.max(1, nonNegativeNumber(purchase.installmentMonths, DEFAULT_FINANCE_STATE.purchase.installmentMonths, true)),
    },
    projectionPeriod,
  };
}
