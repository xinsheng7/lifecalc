import {
  DEFAULT_WORK_LOG_STATE,
  normalizeCommuteState,
  normalizeFinanceState,
  normalizeWorkLogState,
  isValidWorkLogDate,
} from '@/src/state/defaults';
import type { CommuteState, Route } from '@/src/types/commute';
import type { CashHolding, FinanceState, ProjectionPeriod, Purchase } from '@/src/types/finance';
import type { WorkLogState, WorkVersion } from '@/src/types/work';

export const LIFECALC_BACKUP_FORMAT = 'lifecalc-backup';
export const LIFECALC_BACKUP_VERSION = 3;

export interface LifeCalcBackup {
  format: typeof LIFECALC_BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  'lifecalc.commute': CommuteState;
  'lifecalc.finance': FinanceState;
  'lifecalc.workLog': WorkLogState;
}

export interface ParsedLifeCalcBackup {
  commute: CommuteState;
  finance: FinanceState;
  workLog: WorkLogState | null;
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
    && isNonNegativeNumber(value.settings.tripsPerDay, true);
}

function isFixedDepositTenure(value: unknown): value is number | null {
  return value === null
    || (typeof value === 'number' && Number.isInteger(value) && value > 0);
}

function isCashHolding(value: unknown, requireFixedDepositTenure: boolean): value is CashHolding {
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
  return value.isEpf !== true || value.fixedDepositTenureMonths === null;
}

function isPurchase(value: unknown): value is Purchase {
  if (!isRecord(value)) return false;
  return isString(value.name)
    && (value.paymentMode === 'cash' || value.paymentMode === 'installment')
    && isNonNegativeNumber(value.price)
    && isNonNegativeNumber(value.downPayment)
    && isNonNegativeNumber(value.monthlyPayment)
    && isNonNegativeNumber(value.installmentMonths, true)
    && value.installmentMonths >= 1;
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

function isFinanceState(value: unknown, requireFixedDepositTenure: boolean): value is FinanceState {
  if (!isRecord(value) || !Array.isArray(value.holdings) || value.holdings.length === 0) return false;
  if (!value.holdings.every((holding) => isCashHolding(holding, requireFixedDepositTenure))) return false;

  const holdingIds = (value.holdings as CashHolding[]).map((holding) => holding.id);
  return new Set(holdingIds).size === holdingIds.length
    && typeof value.includeEpf === 'boolean'
    && isPurchase(value.purchase)
    && typeof value.projectionPeriod === 'string'
    && VALID_PROJECTION_PERIODS.has(value.projectionPeriod as ProjectionPeriod);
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

export function createLifeCalcBackup(
  commute: CommuteState,
  finance: FinanceState,
  exportedAt?: Date,
): LifeCalcBackup;
export function createLifeCalcBackup(
  commute: CommuteState,
  finance: FinanceState,
  workLog: WorkLogState,
  exportedAt?: Date,
): LifeCalcBackup;
export function createLifeCalcBackup(
  commute: CommuteState,
  finance: FinanceState,
  workLogOrExportedAt: WorkLogState | Date = DEFAULT_WORK_LOG_STATE,
  requestedExportedAt = new Date(),
): LifeCalcBackup {
  const usesLegacySignature = workLogOrExportedAt instanceof Date;
  const workLog = usesLegacySignature ? DEFAULT_WORK_LOG_STATE : workLogOrExportedAt;
  const exportedAt = usesLegacySignature ? workLogOrExportedAt : requestedExportedAt;

  return {
    format: LIFECALC_BACKUP_FORMAT,
    schemaVersion: LIFECALC_BACKUP_VERSION,
    exportedAt: exportedAt.toISOString(),
    'lifecalc.commute': commute,
    'lifecalc.finance': finance,
    'lifecalc.workLog': workLog,
  };
}

export function parseLifeCalcBackup(value: unknown): ParsedLifeCalcBackup {
  if (!isRecord(value) || value.format !== LIFECALC_BACKUP_FORMAT) {
    throw new Error('This file is not a LifeCalc backup.');
  }
  if (value.schemaVersion !== 1 && value.schemaVersion !== 2 && value.schemaVersion !== LIFECALC_BACKUP_VERSION) {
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
  if (!isFinanceState(finance, value.schemaVersion === LIFECALC_BACKUP_VERSION)) {
    throw new Error('The finance data in this backup is invalid.');
  }

  let workLog: WorkLogState | null = null;
  if (value.schemaVersion === 2 || value.schemaVersion === LIFECALC_BACKUP_VERSION) {
    const storedWorkLog = value['lifecalc.workLog'];
    if (storedWorkLog === undefined) {
      throw new Error('The backup must contain work log data.');
    }
    if (!isWorkLogState(storedWorkLog)) {
      throw new Error('The work log data in this backup is invalid.');
    }
    workLog = normalizeWorkLogState(storedWorkLog);
  }

  return {
    commute: normalizeCommuteState(commute),
    finance: normalizeFinanceState(finance),
    workLog,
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
