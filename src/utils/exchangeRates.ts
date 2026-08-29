import type { CurrencyCode } from '@/src/types/travel';

const CACHE_KEY = 'lifecalc.exchangeRates';
const API_ROOT = 'https://api.frankfurter.dev/v2';

export interface ExchangeRateSnapshot {
  currencyCode: CurrencyCode;
  rateToMyr: number;
  rateDate: string;
  fetchedAt: string;
  source: string;
  stale: boolean;
}

type ExchangeRateCache = Partial<Record<CurrencyCode, ExchangeRateSnapshot>>;

function readCache(): ExchangeRateCache {
  try {
    const value = JSON.parse(window.localStorage.getItem(CACHE_KEY) ?? '{}');
    return value && typeof value === 'object' ? value as ExchangeRateCache : {};
  } catch {
    return {};
  }
}

function writeCache(cache: ExchangeRateCache) {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Live rates still work for this session when storage is unavailable.
  }
}

export function getCachedExchangeRate(currencyCode: CurrencyCode): ExchangeRateSnapshot | null {
  const cached = readCache()[currencyCode];
  if (!cached || !Number.isFinite(cached.rateToMyr) || cached.rateToMyr <= 0) return null;
  const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
  return { ...cached, stale: !Number.isFinite(ageMs) || ageMs > 36 * 60 * 60 * 1000 };
}

async function requestRate(currencyCode: CurrencyCode, provider?: 'BNM') {
  const providerQuery = provider ? '?providers=BNM' : '';
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8_000);
  let response: Response;
  try {
    response = await fetch(`${API_ROOT}/rate/${currencyCode}/MYR${providerQuery}`, { signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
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

export async function fetchLatestRateToMyr(currencyCode: CurrencyCode): Promise<ExchangeRateSnapshot> {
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

  try {
    let result;
    try {
      result = await requestRate(currencyCode, 'BNM');
    } catch {
      result = await requestRate(currencyCode);
    }
    const snapshot: ExchangeRateSnapshot = {
      currencyCode,
      ...result,
      fetchedAt: new Date().toISOString(),
      stale: false,
    };
    writeCache({ ...readCache(), [currencyCode]: snapshot });
    return snapshot;
  } catch (error) {
    const cached = getCachedExchangeRate(currencyCode);
    if (cached) return { ...cached, stale: true };
    throw error;
  }
}
