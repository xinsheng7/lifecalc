export type EarningsTiming = 'before-open' | 'after-close' | 'during-market' | 'tba';

export interface StockEarningsEvent {
  symbol: string;
  ticker: string;
  name: string;
  releaseAt: string;
  tradingDate: string;
  timing: EarningsTiming;
  hasExactTime: boolean;
  epsForecast: number | null;
  revenueForecast: number | null;
  marketCap: number | null;
}

export interface StockEarningsResponse {
  upcoming: StockEarningsEvent[];
  tracked: StockEarningsEvent[];
  fetchedAt: string;
  source: string;
  windowDays: number;
  stale?: boolean;
  warning?: string;
}
