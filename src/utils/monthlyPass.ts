import { formatCompactCountdown } from '@/src/utils/countdown';

export const MONTHLY_PASS_CARD_DAYS = 30;
export const MONTHLY_PASS_LOCK_THRESHOLD_DAYS = 180;
export const MONTHLY_PASS_THEORETICAL_MAX_DAYS = 209;
export const MONTHLY_PASS_INSTANT_BONUS = 300;
export const MONTHLY_PASS_OVERLIMIT_COMPENSATION = 330;
export const MONTHLY_PASS_DAILY_CURRENCY = 90;
export const MONTHLY_PASS_RESET_HOUR_UTC8 = 4;

export type MonthlyPassResetTiming = 'after-reset' | 'before-reset';

export interface MonthlyPassTrackerInput {
  id: string;
  gameId: string;
  passName: string;
  bonusCurrencyName: string;
  dailyCurrencyName: string;
  benchmarkDate: string;
  benchmarkRemainingDays: number;
  benchmarkNote?: string;
}

export interface Utc8ServerDayInfo {
  calendarDate: string;
  serverDate: string;
  hourUtc8: number;
  minuteUtc8: number;
  beforeDailyReset: boolean;
  nextResetAtMs: number;
  nextResetCountdown: string;
}

export interface MonthlyPassPurchaseSimulation {
  canBuyNow: boolean;
  maxBuyableCards: number;
  afterMaxBuyRemainingDays: number;
  instantBonusCurrency: number;
}

export interface MonthlyPassStatusSummary {
  effectiveServerDate: string;
  queryCalendarDate: string;
  isSimulated: boolean;
  beforeDailyReset: boolean;
  nextResetAtMs: number;
  nextResetCountdown: string;
  rawElapsedDays: number;
  isBeforeBenchmark: boolean;
  elapsedDays: number;
  currentRemainingDays: number;
  isExpired: boolean;
  currentExpiryDate: string;
  canRenewNow: boolean;
  overLimitRisk: boolean;
  daysUntilUnlock: number;
  nextRenewableDate: string;
  maxBuyableCards: number;
  afterMaxBuyRemainingDays: number;
  instantBonusCurrency: number;
  afterMaxBuyExpiryDate: string;
  afterMaxBuyNextRenewableDate: string;
  daysUntilNextRenewalAfterMaxBuy: number;
  remainingDailyCurrencyTotal: number;
  progressToCapPercent: number;
}

const DAY_MS = 86_400_000;
const UTC8_OFFSET_MS = 8 * 3_600_000;
const RESET_SHIFT_MS = (8 - MONTHLY_PASS_RESET_HOUR_UTC8) * 3_600_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDateParts(isoDate: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year
    || utc.getUTCMonth() + 1 !== month
    || utc.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidIsoCalendarDate(isoDate: string): boolean {
  return parseIsoDateParts(isoDate) !== null;
}

export function isoDateToDayNumber(isoDate: string): number {
  const parsed = parseIsoDateParts(isoDate);
  if (!parsed) return 0;
  return Math.floor(Date.UTC(parsed.year, parsed.month - 1, parsed.day) / DAY_MS);
}

export function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const dayNumber = isoDateToDayNumber(isoDate);
  return new Date((dayNumber + deltaDays) * DAY_MS).toISOString().slice(0, 10);
}

export function formatPassIsoDate(isoDate: string): string {
  const parsed = parseIsoDateParts(isoDate);
  if (!parsed) return isoDate;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)));
}

/**
 * Resolve UTC+8 wall-clock date and server day (daily reset at 04:00 UTC+8).
 */
export function getUtc8ServerDayInfo(nowMs = Date.now()): Utc8ServerDayInfo {
  const wallUtc8 = new Date(nowMs + UTC8_OFFSET_MS);
  const calendarDate = wallUtc8.toISOString().slice(0, 10);
  const hourUtc8 = wallUtc8.getUTCHours();
  const minuteUtc8 = wallUtc8.getUTCMinutes();
  const beforeDailyReset = hourUtc8 < MONTHLY_PASS_RESET_HOUR_UTC8;
  const serverDate = new Date(nowMs + RESET_SHIFT_MS).toISOString().slice(0, 10);

  const resetDate = beforeDailyReset ? calendarDate : addDaysToIsoDate(calendarDate, 1);
  const nextResetAtMs = Date.parse(`${resetDate}T04:00:00+08:00`);
  const remainingSec = Math.max(0, Math.ceil((nextResetAtMs - nowMs) / 1000));
  const nextResetCountdown = formatCompactCountdown(remainingSec)
    .map(part => `${part.value}${part.unit}`)
    .join(' ');

  return {
    calendarDate,
    serverDate,
    hourUtc8,
    minuteUtc8,
    beforeDailyReset,
    nextResetAtMs,
    nextResetCountdown,
  };
}

/**
 * Simulate card-by-card +30 day top-ups while pre-purchase remaining days < 180.
 */
export function calculateMaxPurchasablePasses(currentRemainingDays: number): MonthlyPassPurchaseSimulation {
  const safeDays = Math.max(0, Math.floor(currentRemainingDays));
  if (safeDays >= MONTHLY_PASS_LOCK_THRESHOLD_DAYS) {
    return {
      canBuyNow: false,
      maxBuyableCards: 0,
      afterMaxBuyRemainingDays: safeDays,
      instantBonusCurrency: 0,
    };
  }

  let simulatedDays = safeDays;
  let cards = 0;
  while (simulatedDays < MONTHLY_PASS_LOCK_THRESHOLD_DAYS) {
    simulatedDays += MONTHLY_PASS_CARD_DAYS;
    cards += 1;
  }

  return {
    canBuyNow: true,
    maxBuyableCards: cards,
    afterMaxBuyRemainingDays: simulatedDays,
    instantBonusCurrency: cards * MONTHLY_PASS_INSTANT_BONUS,
  };
}

/**
 * Calculate live or simulated HoYoverse Monthly Pass status from a saved benchmark.
 */
export function calculateMonthlyPassStatus(
  tracker: MonthlyPassTrackerInput,
  options?: {
    nowMs?: number;
    queryDate?: string;
    resetTiming?: MonthlyPassResetTiming;
  },
): MonthlyPassStatusSummary {
  const nowMs = options?.nowMs ?? Date.now();
  const serverInfo = getUtc8ServerDayInfo(nowMs);
  const trimmedQueryDate = options?.queryDate?.trim() ?? '';
  const hasValidQueryDate = trimmedQueryDate.length > 0 && isValidIsoCalendarDate(trimmedQueryDate);
  const resetTiming: MonthlyPassResetTiming = options?.resetTiming ?? 'after-reset';

  const isSimulated = hasValidQueryDate;
  const beforeDailyReset = isSimulated ? resetTiming === 'before-reset' : serverInfo.beforeDailyReset;
  const queryCalendarDate = isSimulated ? trimmedQueryDate : serverInfo.calendarDate;
  const effectiveServerDate = isSimulated
    ? (resetTiming === 'before-reset' ? addDaysToIsoDate(trimmedQueryDate, -1) : trimmedQueryDate)
    : serverInfo.serverDate;

  const baseDays = Math.max(0, Math.floor(tracker.benchmarkRemainingDays));
  const validBenchmarkDate = isValidIsoCalendarDate(tracker.benchmarkDate)
    ? tracker.benchmarkDate
    : serverInfo.serverDate;

  const rawElapsedDays = isoDateToDayNumber(effectiveServerDate) - isoDateToDayNumber(validBenchmarkDate);
  const isBeforeBenchmark = rawElapsedDays < 0;
  const elapsedDays = Math.max(0, rawElapsedDays);
  const currentRemainingDays = Math.max(0, baseDays - elapsedDays);
  const isExpired = currentRemainingDays === 0;

  // Clamp backwards date queries to the benchmark day so dates don't drift earlier than the saved snapshot.
  const calculationAnchorDate = isBeforeBenchmark ? validBenchmarkDate : effectiveServerDate;
  const baselineExpiryDate = addDaysToIsoDate(validBenchmarkDate, baseDays);
  const currentExpiryDate = isExpired
    ? baselineExpiryDate
    : addDaysToIsoDate(calculationAnchorDate, currentRemainingDays);

  const unlockThresholdTarget = MONTHLY_PASS_LOCK_THRESHOLD_DAYS - 1; // 179 days
  const daysUntilUnlock = Math.max(0, currentRemainingDays - unlockThresholdTarget);
  const simulation = calculateMaxPurchasablePasses(currentRemainingDays);
  const canRenewNow = simulation.canBuyNow;
  const nextRenewableDate = canRenewNow
    ? calculationAnchorDate
    : addDaysToIsoDate(calculationAnchorDate, daysUntilUnlock);

  const afterMaxBuyExpiryDate = simulation.maxBuyableCards > 0
    ? addDaysToIsoDate(calculationAnchorDate, simulation.afterMaxBuyRemainingDays)
    : currentExpiryDate;
  const daysUntilNextRenewalAfterMaxBuy = Math.max(
    0,
    simulation.afterMaxBuyRemainingDays - unlockThresholdTarget,
  );
  const afterMaxBuyNextRenewableDate = simulation.maxBuyableCards > 0
    ? addDaysToIsoDate(calculationAnchorDate, daysUntilNextRenewalAfterMaxBuy)
    : nextRenewableDate;

  const progressToCapPercent = Math.min(
    100,
    Math.max(0, Math.round((currentRemainingDays / MONTHLY_PASS_THEORETICAL_MAX_DAYS) * 100)),
  );

  return {
    effectiveServerDate,
    queryCalendarDate,
    isSimulated,
    beforeDailyReset,
    nextResetAtMs: serverInfo.nextResetAtMs,
    nextResetCountdown: serverInfo.nextResetCountdown,
    rawElapsedDays,
    isBeforeBenchmark,
    elapsedDays,
    currentRemainingDays,
    isExpired,
    currentExpiryDate,
    canRenewNow,
    overLimitRisk: !canRenewNow,
    daysUntilUnlock,
    nextRenewableDate,
    maxBuyableCards: simulation.maxBuyableCards,
    afterMaxBuyRemainingDays: simulation.afterMaxBuyRemainingDays,
    instantBonusCurrency: simulation.instantBonusCurrency,
    afterMaxBuyExpiryDate,
    afterMaxBuyNextRenewableDate,
    daysUntilNextRenewalAfterMaxBuy,
    remainingDailyCurrencyTotal: currentRemainingDays * MONTHLY_PASS_DAILY_CURRENCY,
    progressToCapPercent,
  };
}
