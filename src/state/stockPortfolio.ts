export type StockCurrency = 'USD' | 'MYR';
export type StockFxMode = 'live' | 'manual';
export type StockEventKind = 'dividend' | 'sell' | 'buy';
export type QuoteType = 'live' | 'delayed' | 'previous-close';
export type QuoteStatus = QuoteType | 'stale';
export type StockSession = 'pre-market' | 'regular' | 'after-hours';
export interface StockSessionWindow { session: StockSession; start: number; end: number }
export interface StockPosition { symbol: string; quantity: number; averageCost: number; totalCost: number; costFxRate?: number }
export interface StockEventFinanceRef {
  kind: 'ledger' | 'workflow';
  id: string;
  accountId: string;
  stockAccountId?: string;
  myrAmount: number;
}
export interface StockActivityEvent {
  id: string;
  kind: StockEventKind;
  symbol: string;
  date: string;
  currency: StockCurrency;
  quantity?: number;
  pricePerShare?: number;
  amount: number;
  fees?: number;
  costBasis?: number;
  realizedProfit?: number;
  fxRate?: number;
  financeRef?: StockEventFinanceRef;
  note?: string;
  createdAt: string;
}
export interface StockPortfolio {
  positions: StockPosition[];
  referenceUsdMyr: number;
  costUsdMyr?: number;
  fxMode?: StockFxMode;
  fxRateDate?: string;
  fxSource?: string;
  fxUpdatedAt?: string;
  events?: StockActivityEvent[];
  targetWeights?: Record<string, number>;
  dcaBudget?: number;
}
export interface StockIntradayPoint { t: number; p: number; s: StockSession }
export interface PositionQuote {
  symbol: string; price: number; asOf: string; currency: StockCurrency; source: string;
  priceDate?: string; priceType?: QuoteType; status?: QuoteStatus; lastSuccessAt?: string; lastAttemptAt?: string; staleReason?: string;
  session?: StockSession; marketState?: StockSession | 'closed'; extendedHours?: boolean; tradingSessions?: StockSessionWindow[];
  asOfKind?: 'provider-update'; delaySeconds?: number;
  previousClose?: number; regularPrice?: number; dayHigh?: number; dayLow?: number;
  extendedQuote?: {price:number;session:'pre-market'|'after-hours';sessionStart:string;asOf?:string};
  intraday?: StockIntradayPoint[];
}
export const EMPTY_PORTFOLIO: StockPortfolio = { positions: [], referenceUsdMyr: 4 };
export function isPositionSymbol(symbol: unknown): symbol is string {
  return typeof symbol === 'string' && /^(NASDAQ|NYSE|AMEX|MYX):[A-Z0-9][A-Z0-9.-]{0,24}$/.test(symbol);
}
export function positionCurrency(symbol: string): StockCurrency { return symbol.startsWith('MYX:') ? 'MYR' : 'USD'; }
const isIsoDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v + 'T00:00:00Z'));
const isNonNeg = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
function normalizeStockEvents(raw: unknown): StockActivityEvent[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const events: StockActivityEvent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<StockActivityEvent>;
    if (typeof e.id !== 'string' || !e.id || seen.has(e.id)) continue;
    if (e.kind !== 'dividend' && e.kind !== 'sell' && e.kind !== 'buy') continue;
    if (!isPositionSymbol(e.symbol) || !isIsoDay(e.date) || !isNonNeg(e.amount)) continue;
    const currency = positionCurrency(e.symbol);
    if (e.currency && e.currency !== currency) continue;
    if (e.quantity !== undefined && (!isNonNeg(e.quantity) || e.quantity <= 0)) continue;
    if (e.pricePerShare !== undefined && !isNonNeg(e.pricePerShare)) continue;
    if (e.fees !== undefined && !isNonNeg(e.fees)) continue;
    if (e.costBasis !== undefined && !isNonNeg(e.costBasis)) continue;
    if (e.realizedProfit !== undefined && (typeof e.realizedProfit !== 'number' || !Number.isFinite(e.realizedProfit))) continue;
    if (e.fxRate !== undefined && (!isNonNeg(e.fxRate) || e.fxRate <= 0)) continue;
    const ref = e.financeRef && typeof e.financeRef === 'object'
      && (e.financeRef.kind === 'ledger' || e.financeRef.kind === 'workflow')
      && typeof e.financeRef.id === 'string' && e.financeRef.id
      && typeof e.financeRef.accountId === 'string' && e.financeRef.accountId
      && isNonNeg(e.financeRef.myrAmount)
      ? {
          kind: e.financeRef.kind,
          id: e.financeRef.id,
          accountId: e.financeRef.accountId,
          ...(typeof e.financeRef.stockAccountId === 'string' && e.financeRef.stockAccountId ? { stockAccountId: e.financeRef.stockAccountId } : {}),
          myrAmount: e.financeRef.myrAmount,
        }
      : undefined;
    seen.add(e.id);
    events.push({
      id: e.id,
      kind: e.kind,
      symbol: e.symbol,
      date: e.date,
      currency,
      ...(e.quantity !== undefined ? { quantity: e.quantity } : {}),
      ...(e.pricePerShare !== undefined ? { pricePerShare: e.pricePerShare } : {}),
      amount: e.amount,
      ...(e.fees !== undefined ? { fees: e.fees } : {}),
      ...(e.costBasis !== undefined ? { costBasis: e.costBasis } : {}),
      ...(e.realizedProfit !== undefined ? { realizedProfit: e.realizedProfit } : {}),
      ...(e.fxRate !== undefined ? { fxRate: e.fxRate } : {}),
      ...(ref ? { financeRef: ref } : {}),
      ...(typeof e.note === 'string' && e.note.trim() ? { note: e.note.trim().slice(0, 200) } : {}),
      createdAt: typeof e.createdAt === 'string' && Number.isFinite(Date.parse(e.createdAt)) ? e.createdAt : `${e.date}T00:00:00.000Z`,
    });
  }
  return events.length ? events : undefined;
}
export function normalizeStockPortfolio(raw: unknown): StockPortfolio {
  if (!raw || typeof raw !== 'object') return EMPTY_PORTFOLIO;
  const input = raw as Partial<StockPortfolio>;
  const seen = new Set<string>();
  const positions = Array.isArray(input.positions) ? input.positions.filter(p => {
    if (!p || !isPositionSymbol(p.symbol) || seen.has(p.symbol) || ![p.quantity,p.averageCost,p.totalCost].every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0) || p.quantity <= 0) return false;
    seen.add(p.symbol); return true;
  }).map(p => ({
    symbol: p.symbol,
    quantity: p.quantity,
    averageCost: p.averageCost,
    totalCost: p.totalCost,
    ...(typeof p.costFxRate === 'number' && Number.isFinite(p.costFxRate) && p.costFxRate > 0 ? { costFxRate: p.costFxRate } : {}),
  })) : [];
  const events = normalizeStockEvents(input.events);
  const rawWeights = input.targetWeights && typeof input.targetWeights === 'object' && !Array.isArray(input.targetWeights)
    ? Object.fromEntries(
        Object.entries(input.targetWeights).filter(
          ([sym, w]) => isPositionSymbol(sym) && typeof w === 'number' && Number.isFinite(w) && w >= 0 && w <= 100,
        ),
      )
    : undefined;
  const targetWeights = rawWeights && Object.keys(rawWeights).length > 0 ? rawWeights : undefined;
  return {
    positions,
    referenceUsdMyr: typeof input.referenceUsdMyr === 'number' && Number.isFinite(input.referenceUsdMyr) && input.referenceUsdMyr > 0 ? input.referenceUsdMyr : 4,
    ...(typeof input.costUsdMyr === 'number' && Number.isFinite(input.costUsdMyr) && input.costUsdMyr > 0 ? { costUsdMyr: input.costUsdMyr } : {}),
    ...(input.fxMode === 'live' || input.fxMode === 'manual' ? { fxMode: input.fxMode } : {}),
    ...(isIsoDay(input.fxRateDate) ? { fxRateDate: input.fxRateDate } : {}),
    ...(typeof input.fxSource === 'string' && input.fxSource.trim() ? { fxSource: input.fxSource.trim().slice(0, 120) } : {}),
    ...(typeof input.fxUpdatedAt === 'string' && Number.isFinite(Date.parse(input.fxUpdatedAt)) ? { fxUpdatedAt: input.fxUpdatedAt } : {}),
    ...(events ? { events } : {}),
    ...(targetWeights ? { targetWeights } : {}),
    ...(typeof input.dcaBudget === 'number' && Number.isFinite(input.dcaBudget) && input.dcaBudget >= 0 ? { dcaBudget: input.dcaBudget } : {}),
  };
}
export function validPositionQuote(quote: unknown, symbol: string): quote is PositionQuote {
  if (!quote || typeof quote !== 'object') return false;
  const q = quote as PositionQuote;
  return q.symbol === symbol && q.currency === positionCurrency(symbol) && typeof q.price === 'number' && Number.isFinite(q.price) && q.price > 0 && typeof q.asOf === 'string' && Number.isFinite(Date.parse(q.asOf)) && Date.parse(q.asOf) <= Date.now()+300000 && typeof q.source === 'string';
}
/** Multiply recorded decimal inputs before converting once to a JS number. No fixed-place rounding. */
export function multiplyShareCost(quantity: number, price: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(price)) return NaN;
  const parts = (value: number) => {
    const [mantissa, exponent = '0'] = value.toString().split('e');
    const fraction = mantissa.split('.')[1]?.length ?? 0;
    return { digits: BigInt(mantissa.replace('.', '')), scale: fraction - Number(exponent) };
  };
  const a = parts(quantity), b = parts(price);
  return Number(`${a.digits * b.digits}e${-(a.scale + b.scale)}`);
}
export function positionValue(position: StockPosition, quote?: PositionQuote) {
  if (!validPositionQuote(quote,position.symbol)) return null;
  const value = multiplyShareCost(position.quantity, quote.price);
  const profit = value - position.totalCost;
  if (!Number.isFinite(value) || !Number.isFinite(profit)) return null;
  return { value, profit, percent: position.totalCost > 0 ? profit / position.totalCost * 100 : null };
}
/** Mixed currencies have no meaningful combined total. Call once per currency. */
export function portfolioValue(positions: StockPosition[], quotes: Record<string,PositionQuote>) {
  const currencies = new Set(positions.map(p=>positionCurrency(p.symbol)));
  const cost = currencies.size > 1 ? null : positions.reduce((sum,p) => sum+p.totalCost,0);
  const valued = positions.map(p => positionValue(p,quotes[p.symbol]));
  const missing = valued.filter(v=>v===null).length;
  const stale = positions.filter(p=>quotes[p.symbol]?.status==='stale').length;
  if (currencies.size > 1 || missing || !positions.length) return {cost,value:null,profit:null,percent:null,missing,stale};
  const value = valued.reduce((sum,v) => sum+v!.value,0), profit = value-cost!;
  return { cost,value,profit,percent:cost! > 0 ? profit/cost!*100 : null,missing,stale };
}
/** Aggregate intraday unrealized P/L points across valued single-currency holdings. */
export function portfolioIntradayTrend(positions: StockPosition[], quotes: Record<string,PositionQuote>, maxPoints = 48): number[] {
  const summary = portfolioValue(positions, quotes);
  if (summary.profit === null || !positions.length) return [];
  const seriesList = positions.map(position => {
    const quote = quotes[position.symbol];
    const points = (quote?.intraday ?? []).filter(pt => Number.isFinite(pt.t) && Number.isFinite(pt.p) && pt.p > 0);
    return { position, quote, points };
  });
  if (!seriesList.some(entry => entry.points.length >= 2)) return [];
  const times = [...new Set(seriesList.flatMap(entry => entry.points.map(pt => pt.t)))].sort((a, b) => a - b);
  if (times.length < 2) return [];
  const sampled: number[] = [];
  if (times.length <= maxPoints) {
    sampled.push(...times);
  } else {
    for (let i = 0; i < maxPoints; i++) {
      const idx = Math.round((i / (maxPoints - 1)) * (times.length - 1));
      if (sampled[sampled.length - 1] !== times[idx]) sampled.push(times[idx]);
    }
  }
  const cursors = seriesList.map(() => 0);
  const trend = sampled.map(time => {
    let totalProfit = 0;
    for (let i = 0; i < seriesList.length; i++) {
      const { position, quote, points } = seriesList[i];
      while (cursors[i] + 1 < points.length && points[cursors[i] + 1].t <= time) cursors[i]++;
      const price = points.length
        ? (points[cursors[i]].t <= time ? points[cursors[i]].p : (quote.previousClose ?? points[0].p))
        : (quote.previousClose ?? quote.price);
      totalProfit += multiplyShareCost(position.quantity, price) - position.totalCost;
    }
    return totalProfit;
  });
  if (Number.isFinite(summary.profit)) trend[trend.length - 1] = summary.profit;
  return trend.every(Number.isFinite) ? trend : [];
}

export interface NewStockEventInput {
  id?: string;
  kind: StockEventKind;
  symbol: string;
  date: string;
  quantity?: number;
  pricePerShare?: number;
  amount: number;
  fees?: number;
  fxRate?: number;
  note?: string;
}

export function applyStockEvent(
  portfolio: StockPortfolio,
  input: NewStockEventInput,
  options: { updatePosition?: boolean; now?: Date } = {},
): { nextPortfolio: StockPortfolio; event: StockActivityEvent } {
  const symbol = input.symbol.trim().toUpperCase();
  if (!isPositionSymbol(symbol)) throw new Error('Enter a valid stock symbol (e.g. NASDAQ:MU or MYX:1155).');
  if (!isIsoDay(input.date)) throw new Error('Choose a valid event date.');
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error('Enter a positive amount.');
  if (input.fees !== undefined && (!Number.isFinite(input.fees) || input.fees < 0)) throw new Error('Fees cannot be negative.');

  const currency = positionCurrency(symbol);
  const now = options.now ?? new Date();
  const updatePosition = options.updatePosition ?? (input.kind !== 'dividend');
  const existing = portfolio.positions.find(p => p.symbol === symbol);
  const id = input.id?.trim() || crypto.randomUUID();
  const fxRate = currency === 'USD' ? (input.fxRate && input.fxRate > 0 ? input.fxRate : portfolio.referenceUsdMyr) : undefined;
  let nextPositions = [...portfolio.positions];
  let costBasis: number | undefined;
  let realizedProfit: number | undefined;

  if (input.kind === 'sell') {
    const qty = input.quantity;
    if (!qty || !Number.isFinite(qty) || qty <= 0) throw new Error('Enter a positive share quantity sold.');
    if (existing) {
      if (qty > existing.quantity + 1e-9) throw new Error(`Cannot sell ${qty} shares when only ${existing.quantity} are held.`);
      const fullExit = qty >= existing.quantity - 1e-9;
      costBasis = fullExit ? existing.totalCost : multiplyShareCost(existing.totalCost, qty / existing.quantity);
      realizedProfit = input.amount - costBasis;
      if (updatePosition) {
        if (fullExit) {
          nextPositions = nextPositions.filter(p => p.symbol !== symbol);
        } else {
          const remainingQty = existing.quantity - qty;
          const remainingCost = Math.max(0, existing.totalCost - costBasis);
          nextPositions = nextPositions.map(p => p.symbol === symbol ? {
            ...p,
            quantity: remainingQty,
            totalCost: remainingCost,
            averageCost: remainingQty > 0 ? remainingCost / remainingQty : 0,
          } : p);
        }
      }
    } else if (updatePosition) {
      throw new Error(`No ${symbol} holding found to reduce.`);
    }
  } else if (input.kind === 'buy') {
    const qty = input.quantity;
    if (!qty || !Number.isFinite(qty) || qty <= 0) throw new Error('Enter a positive share quantity bought.');
    if (updatePosition) {
      if (existing) {
        const nextQty = existing.quantity + qty;
        const nextTotalCost = existing.totalCost + input.amount;
        nextPositions = nextPositions.map(p => p.symbol === symbol ? {
          ...p,
          quantity: nextQty,
          totalCost: nextTotalCost,
          averageCost: nextTotalCost / nextQty,
        } : p);
      } else {
        nextPositions = [...nextPositions, {
          symbol,
          quantity: qty,
          totalCost: input.amount,
          averageCost: input.amount / qty,
        }];
      }
    }
  }

  const event: StockActivityEvent = {
    id,
    kind: input.kind,
    symbol,
    date: input.date,
    currency,
    ...(input.quantity !== undefined && input.quantity > 0 ? { quantity: input.quantity } : {}),
    ...(input.pricePerShare !== undefined && input.pricePerShare >= 0 ? { pricePerShare: input.pricePerShare } : {}),
    amount: input.amount,
    ...(input.fees !== undefined && input.fees > 0 ? { fees: input.fees } : {}),
    ...(costBasis !== undefined ? { costBasis } : {}),
    ...(realizedProfit !== undefined ? { realizedProfit } : {}),
    ...(fxRate !== undefined ? { fxRate } : {}),
    ...(input.note?.trim() ? { note: input.note.trim().slice(0, 200) } : {}),
    createdAt: now.toISOString(),
  };

  return {
    nextPortfolio: {
      ...portfolio,
      positions: nextPositions,
      events: [event, ...(portfolio.events ?? [])],
    },
    event,
  };
}

export function removeStockEvent(portfolio: StockPortfolio, eventId: string): StockPortfolio {
  const remaining = (portfolio.events ?? []).filter(e => e.id !== eventId);
  if (remaining.length) return { ...portfolio, events: remaining };
  const next = { ...portfolio };
  delete next.events;
  return next;
}

export function summarizeStockEvents(events: StockActivityEvent[] | undefined, currency: StockCurrency) {
  const scoped = (events ?? []).filter(e => e.currency === currency);
  let totalDividends = 0;
  let totalRealizedPl = 0;
  let dividendCount = 0;
  let sellCount = 0;
  let buyCount = 0;
  for (const event of scoped) {
    if (event.kind === 'dividend') {
      totalDividends += event.amount;
      dividendCount++;
    } else if (event.kind === 'sell') {
      totalRealizedPl += event.realizedProfit ?? 0;
      sellCount++;
    } else if (event.kind === 'buy') {
      buyCount++;
    }
  }
  return { events: scoped, totalDividends, totalRealizedPl, dividendCount, sellCount, buyCount };
}

export interface PortfolioFxBreakdown {
  costMyrAtPurchase: number;
  marketValueMyrNow: number;
  totalPlMyr: number;
  stockGainMyr: number;
  fxImpactMyr: number;
  weightedPurchaseFx: number;
  currentUsdMyr: number;
  coveredPositions: number;
  totalPositions: number;
}

/**
 * Splits MYR unrealized P/L for USD holdings into stock price movement (at purchase FX)
 * and USD/MYR exchange rate movement. `stockGainMyr + fxImpactMyr === totalPlMyr`.
 */
export function calculatePortfolioFxBreakdown(
  positions: StockPosition[],
  quotes: Record<string, PositionQuote>,
  currentUsdMyr: number,
  fallbackCostUsdMyr?: number,
): PortfolioFxBreakdown | null {
  const usdPositions = positions.filter(p => positionCurrency(p.symbol) === 'USD');
  if (!usdPositions.length || !Number.isFinite(currentUsdMyr) || currentUsdMyr <= 0) return null;

  let costMyrAtPurchase = 0;
  let marketValueMyrNow = 0;
  let stockGainMyr = 0;
  let fxImpactMyr = 0;
  let totalCostUsdCovered = 0;
  let coveredPositions = 0;

  for (const pos of usdPositions) {
    const val = positionValue(pos, quotes[pos.symbol]);
    if (!val) return null;
    const purchaseFx = pos.costFxRate && pos.costFxRate > 0
      ? pos.costFxRate
      : (fallbackCostUsdMyr && fallbackCostUsdMyr > 0 ? fallbackCostUsdMyr : null);
    if (!purchaseFx) continue;
    coveredPositions += 1;
    totalCostUsdCovered += pos.totalCost;
    const costMyr = multiplyShareCost(pos.totalCost, purchaseFx);
    const valMyrNow = multiplyShareCost(val.value, currentUsdMyr);
    const stockPlAtPurchaseFx = (val.value - pos.totalCost) * purchaseFx;
    const fxDelta = val.value * (currentUsdMyr - purchaseFx);
    costMyrAtPurchase += costMyr;
    marketValueMyrNow += valMyrNow;
    stockGainMyr += stockPlAtPurchaseFx;
    fxImpactMyr += fxDelta;
  }

  if (coveredPositions === 0) return null;
  const totalPlMyr = marketValueMyrNow - costMyrAtPurchase;
  const weightedPurchaseFx = totalCostUsdCovered > 0
    ? costMyrAtPurchase / totalCostUsdCovered
    : (fallbackCostUsdMyr ?? currentUsdMyr);

  return {
    costMyrAtPurchase,
    marketValueMyrNow,
    totalPlMyr,
    stockGainMyr,
    fxImpactMyr,
    weightedPurchaseFx,
    currentUsdMyr,
    coveredPositions,
    totalPositions: usdPositions.length,
  };
}

export interface DcaAllocationRow {
  symbol: string;
  currentValue: number;
  currentWeightPct: number;
  targetWeightPct: number;
  suggestedBuy: number;
  estimatedShares: number | null;
  postBuyWeightPct: number;
}

export interface DcaAllocationResult {
  totalCurrentValue: number;
  totalTargetWeight: number;
  budget: number;
  rows: DcaAllocationRow[];
}

/**
 * Buy-only DCA rebalance planner: directs new cash strictly into underweighted holdings
 * so the portfolio moves toward target weights without triggering sells.
 */
export function calculateDcaAllocation(params: {
  positions: StockPosition[];
  quotes: Record<string, PositionQuote>;
  targetWeights: Record<string, number>;
  budget: number;
}): DcaAllocationResult {
  const { positions, quotes, targetWeights, budget } = params;
  const safeBudget = Number.isFinite(budget) && budget > 0 ? budget : 0;

  const valued = positions.map(pos => {
    const q = quotes[pos.symbol];
    const v = positionValue(pos, q);
    const currentValue = v ? v.value : pos.totalCost;
    const price = v && q ? q.price : (pos.averageCost > 0 ? pos.averageCost : null);
    const rawWeight = targetWeights[pos.symbol];
    const targetWeight = typeof rawWeight === 'number' && Number.isFinite(rawWeight) && rawWeight >= 0 ? rawWeight : 0;
    return { symbol: pos.symbol, currentValue, price, targetWeight };
  });

  const totalCurrentValue = valued.reduce((sum, item) => sum + item.currentValue, 0);
  const totalTargetWeight = valued.reduce((sum, item) => sum + item.targetWeight, 0);
  const projectedTotal = totalCurrentValue + safeBudget;

  if (valued.length === 0) {
    return { totalCurrentValue: 0, totalTargetWeight: 0, budget: safeBudget, rows: [] };
  }

  // If no target weights entered yet, default to equal weights for calculation preview
  const normalizedWeights = valued.map(item =>
    totalTargetWeight > 0 ? item.targetWeight / totalTargetWeight : 1 / valued.length,
  );

  const deficits = valued.map((item, idx) => {
    const ideal = projectedTotal * normalizedWeights[idx];
    return Math.max(0, ideal - item.currentValue);
  });
  const totalDeficit = deficits.reduce((sum, d) => sum + d, 0);

  const rows: DcaAllocationRow[] = valued.map((item, idx) => {
    const suggestedBuy = safeBudget <= 0
      ? 0
      : totalDeficit > 0
        ? (deficits[idx] / totalDeficit) * safeBudget
        : normalizedWeights[idx] * safeBudget;
    const postValue = item.currentValue + suggestedBuy;
    return {
      symbol: item.symbol,
      currentValue: item.currentValue,
      currentWeightPct: totalCurrentValue > 0 ? (item.currentValue / totalCurrentValue) * 100 : 0,
      targetWeightPct: normalizedWeights[idx] * 100,
      suggestedBuy,
      estimatedShares: item.price && item.price > 0 ? suggestedBuy / item.price : null,
      postBuyWeightPct: projectedTotal > 0 ? (postValue / projectedTotal) * 100 : 0,
    };
  });

  return { totalCurrentValue, totalTargetWeight, budget: safeBudget, rows };
}
