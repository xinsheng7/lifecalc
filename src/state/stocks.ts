export type StockMarket = 'US' | 'MY';

export interface WatchedStock {
  symbol: string;
  name: string;
  market: StockMarket;
  targetBuy?: number;
  targetSell?: number;
  notes?: string;
}

export const EMPTY_STOCKS: WatchedStock[] = [];

export function validStockSymbol(symbol: string, market: StockMarket) {
  return market === 'MY'
    ? /^MYX:[A-Z0-9][A-Z0-9._-]{0,24}$/.test(symbol)
    : /^(NASDAQ|NYSE|AMEX|SP):[A-Z0-9][A-Z0-9.-]{0,19}$/.test(symbol);
}

export function isNumericBursaSymbol(symbol: string): boolean {
  return /^MYX:\d{4,5}$/.test(symbol);
}

export function evaluateWatchlistAlert(stock: WatchedStock, price?: number): 'buy-hit' | 'sell-hit' | null {
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null;
  if (typeof stock.targetBuy === 'number' && Number.isFinite(stock.targetBuy) && stock.targetBuy > 0 && price <= stock.targetBuy) {
    return 'buy-hit';
  }
  if (typeof stock.targetSell === 'number' && Number.isFinite(stock.targetSell) && stock.targetSell > 0 && price >= stock.targetSell) {
    return 'sell-hit';
  }
  return null;
}

export function normalizeStocks(value: unknown): WatchedStock[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: WatchedStock[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const stock = raw as Partial<WatchedStock>;
    if (
      (stock.market !== 'US' && stock.market !== 'MY')
      || typeof stock.symbol !== 'string'
      || typeof stock.name !== 'string'
      || !validStockSymbol(stock.symbol, stock.market)
      || seen.has(stock.symbol)
    ) {
      continue;
    }
    seen.add(stock.symbol);
    const targetBuy = typeof stock.targetBuy === 'number' && Number.isFinite(stock.targetBuy) && stock.targetBuy > 0
      ? stock.targetBuy
      : undefined;
    const targetSell = typeof stock.targetSell === 'number' && Number.isFinite(stock.targetSell) && stock.targetSell > 0
      ? stock.targetSell
      : undefined;
    const notes = typeof stock.notes === 'string' && stock.notes.trim()
      ? stock.notes.trim().slice(0, 200)
      : undefined;
    result.push({
      symbol: stock.symbol,
      market: stock.market,
      name: stock.name.slice(0, 100),
      ...(targetBuy !== undefined ? { targetBuy } : {}),
      ...(targetSell !== undefined ? { targetSell } : {}),
      ...(notes !== undefined ? { notes } : {}),
    });
  }
  return result;
}

export function stockUrl(symbol: string) {
  return `https://www.tradingview.com/symbols/${encodeURIComponent(symbol.replace(':', '-'))}/`;
}
