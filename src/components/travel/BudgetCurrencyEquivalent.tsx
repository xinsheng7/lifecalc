import type { TravelDisplayRate } from '@/src/utils/travelDisplayCurrency';
import { formatTravelEquivalent, formatTravelRateDate, isTravelRateOutdated } from '@/src/utils/travelDisplayCurrency';
import { CURRENCY_PRESETS } from '@/src/utils/travelCalculator';

export function BudgetCurrencyEquivalent({ amount, rate }: { amount: number; rate: TravelDisplayRate | null }) {
  return rate ? <small className="budget-currency-equivalent" title={rate.source}>{formatTravelEquivalent(amount, rate)}</small> : null;
}

export function BudgetRateProvenance({ rate }: { rate: TravelDisplayRate | null }) {
  return rate ? <div className="budget-rate-provenance"><small title={rate.source}>Rate as of {formatTravelRateDate(rate.date)} · {CURRENCY_PRESETS[rate.code].symbol}{(1 / rate.rateToMyr).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} per RM1</small>{isTravelRateOutdated(rate.date) ? <small className="budget-rate-warning">Rate may be outdated</small> : null}<small className="budget-rate-rounding">Shown rate is rounded to 2 decimals; conversions use the full stored rate (1 {rate.code} = RM{rate.rateToMyr}).</small></div> : null;
}
