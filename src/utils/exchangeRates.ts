import type { CurrencyCode } from '@/src/types/travel';
import { getLocalDateIso } from '@/src/utils/formatters';

const LEGACY_CACHE_KEY = 'lifecalc.exchangeRates';
const CACHE_KEY_PREFIX = 'lifecalc.exchangeRate.';
const API_ROOT = 'https://api.frankfurter.dev/v2';
const dailyAttemptedDate = new Map<CurrencyCode, string>();

export interface ExchangeRateSnapshot {
  currencyCode: CurrencyCode;
  rateToMyr: number;
  rateDate: string;
  fetchedAt: string;
  source: string;
  stale: boolean;
}

type LegacyExchangeRateCache = Partial<Record<CurrencyCode, ExchangeRateSnapshot>>;

function readCachedSnapshot(currencyCode: CurrencyCode): ExchangeRateSnapshot | null {
  try {
    const currentValue = window.localStorage.getItem(`${CACHE_KEY_PREFIX}${currencyCode}`);
    if (currentValue) return JSON.parse(currentValue) as ExchangeRateSnapshot;
    const legacyValue = JSON.parse(window.localStorage.getItem(LEGACY_CACHE_KEY) ?? '{}');
    return legacyValue && typeof legacyValue === 'object'
      ? (legacyValue as LegacyExchangeRateCache)[currencyCode] ?? null
      : null;
  } catch {
    return null;
  }
}

function writeCachedSnapshot(snapshot: ExchangeRateSnapshot) {
  try {
    window.localStorage.setItem(`${CACHE_KEY_PREFIX}${snapshot.currencyCode}`, JSON.stringify(snapshot));
  } catch {
    // Live rates still work for this session when storage is unavailable.
  }
}

export function getCachedExchangeRate(currencyCode: CurrencyCode): ExchangeRateSnapshot | null {
  const cached = readCachedSnapshot(currencyCode);
  if (!cached
    || cached.currencyCode !== currencyCode
    || !Number.isFinite(cached.rateToMyr)
    || cached.rateToMyr <= 0
    || typeof cached.fetchedAt !== 'string') return null;
  const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
  return { ...cached, stale: !Number.isFinite(ageMs) || ageMs > 36 * 60 * 60 * 1000 };
}

async function requestRate(currencyCode: CurrencyCode, signal: AbortSignal, provider?: 'BNM') {
  const providerQuery = provider ? '?providers=BNM' : '';
  const response = await fetch(`${API_ROOT}/rate/${currencyCode}/MYR${providerQuery}`, { signal });
  if (!response.ok) throw new Error(`Rate service returned ${response.status}.`);
  const payload = await response.json() as Record<string, unknown>;
  if (typeof payload.rate !== 'number' || !Number.isFinite(payload.rate) || payload.rate <= 0) {
    throw new Error('Rate service returned an invalid rate.');
  }
  return {
    rateToMyr: payload.rate,
    rateDate: typeof payload.date === 'string' ? payload.date : new Date().toISOString().slice(0, 10),
    source: provider ? 'Bank Negara Malaysia via Frankfurter' : 'Frankfurter reference rates',
  };
}

export async function fetchLatestRateToMyr(
  currencyCode: CurrencyCode,
  externalSignal?: AbortSignal,
): Promise<ExchangeRateSnapshot> {
  if (currencyCode === 'MYR') {
    return {
      currencyCode,
      rateToMyr: 1,
      rateDate: new Date().toISOString().slice(0, 10),
      fetchedAt: new Date().toISOString(),
      source: 'Malaysian Ringgit',
      stale: false,
    };
  }

  const controller = new AbortController();
  const handleExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) handleExternalAbort();
  else externalSignal?.addEventListener('abort', handleExternalAbort, { once: true });
  const timeout = window.setTimeout(() => controller.abort(new DOMException('Rate request timed out.', 'TimeoutError')), 8_000);

  try {
    let result;
    try {
      result = await requestRate(currencyCode, controller.signal, 'BNM');
    } catch (error) {
      if (controller.signal.aborted) throw error;
      result = await requestRate(currencyCode, controller.signal);
    }
    const snapshot: ExchangeRateSnapshot = {
      currencyCode,
      ...result,
      fetchedAt: new Date().toISOString(),
      stale: false,
    };
    writeCachedSnapshot(snapshot);
    return snapshot;
  } catch (error) {
    if (externalSignal?.aborted) throw error;
    const cached = getCachedExchangeRate(currencyCode);
    if (cached) return { ...cached, stale: true };
    throw error;
  } finally {
    window.clearTimeout(timeout);
    externalSignal?.removeEventListener('abort', handleExternalAbort);
  }
}

export function isExchangeRateDueForDailyUpdate(currencyCode: CurrencyCode, now = new Date()): boolean {
  if (currencyCode === 'MYR') return false;
  const cached = getCachedExchangeRate(currencyCode);
  if (!cached) return true;
  const fetched = new Date(cached.fetchedAt);
  if (Number.isNaN(fetched.getTime())) return true;
  return getLocalDateIso(fetched) !== getLocalDateIso(now);
}

/** Auto-fetches at most once per local calendar day for each foreign currency. */
export async function ensureDailyExchangeRate(
  currencyCode: CurrencyCode,
  externalSignal?: AbortSignal,
  now = new Date(),
): Promise<ExchangeRateSnapshot | null> {
  if (!isExchangeRateDueForDailyUpdate(currencyCode, now)) return null;
  const today = getLocalDateIso(now);
  if (dailyAttemptedDate.get(currencyCode) === today) return null;
  try {
    const snapshot = await fetchLatestRateToMyr(currencyCode, externalSignal);
    if (!externalSignal?.aborted) dailyAttemptedDate.set(currencyCode, today);
    return snapshot;
  } catch (error) {
    if (!externalSignal?.aborted) dailyAttemptedDate.set(currencyCode, today);
    throw error;
  }
}

export function clearDailyExchangeRateAttempts() {
  dailyAttemptedDate.clear();
}
