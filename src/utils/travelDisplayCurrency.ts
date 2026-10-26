import type { CurrencyCode, TravelBudgetState } from '@/src/types/travel';
import { getCachedExchangeRate } from '@/src/utils/exchangeRates';
import { CURRENCY_PRESETS } from '@/src/utils/travelCalculator';

export interface TravelDisplayRate { code: CurrencyCode; rateToMyr: number; date: string; source: string }

/** Display-only equivalents never change expense values or calculator inputs. */
export function getTravelDisplayRate(budget: TravelBudgetState): TravelDisplayRate | null {
  const code = getTravelDisplayCurrency(budget);
  if (code === 'MYR') return null;
  const cached = getCachedExchangeRate(code);
  if (budget.displayCurrencyCode && cached && Number.isFinite(Date.parse(cached.rateDate)) && cached.source) {
    return { code, rateToMyr: cached.rateToMyr, date: cached.rateDate, source: cached.source };
  }
  if (budget.currencyCode === code && budget.exchangeRateSource && budget.exchangeRateUpdatedAt
    && Number.isFinite(Date.parse(budget.exchangeRateUpdatedAt)) && Number.isFinite(budget.exchangeRateToMyr) && budget.exchangeRateToMyr > 0) {
    return { code, rateToMyr: budget.exchangeRateToMyr, date: budget.exchangeRateUpdatedAt, source: budget.exchangeRateSource };
  }
  return cached && Number.isFinite(Date.parse(cached.rateDate)) && cached.source
    ? { code, rateToMyr: cached.rateToMyr, date: cached.rateDate, source: `${cached.stale ? 'Cached · ' : ''}${cached.source}` } : null;
}

export function getTravelDisplayCurrency(budget: TravelBudgetState): CurrencyCode {
  return budget.displayCurrencyCode ?? (budget.currencyCode !== 'MYR' ? budget.currencyCode : /japan|日本/i.test(budget.destinationName) ? 'JPY' : 'MYR');
}

export function isTravelRateOutdated(date: string, now = Date.now()) {
  return now - Date.parse(date.slice(0, 10) + 'T00:00:00Z') > 7 * 24 * 60 * 60 * 1000;
}

export function formatTravelEquivalent(amountMyr: number, rate: TravelDisplayRate) {
  return `≈ ${CURRENCY_PRESETS[rate.code].symbol}${(amountMyr / rate.rateToMyr).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatTravelRateDate(date: string) {
  return new Date(date).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
