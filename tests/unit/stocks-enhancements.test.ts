import { describe, expect, it } from 'vitest';
import {
  calculateDcaAllocation,
  calculatePortfolioFxBreakdown,
  normalizeStockPortfolio,
  type PositionQuote,
  type StockPosition,
} from '@/src/state/stockPortfolio';
import { evaluateWatchlistAlert, isNumericBursaSymbol, normalizeStocks } from '@/src/state/stocks';

const quote = (symbol: string, price: number, currency: 'USD' | 'MYR' = 'USD'): PositionQuote => ({
  symbol,
  price,
  asOf: '2026-12-10T21:00:00Z',
  currency,
  source: 'test',
  priceType: 'previous-close',
  lastSuccessAt: '2026-12-11T02:00:00Z',
});

describe('Stock return vs USD/MYR FX impact breakdown', () => {
  it('reconciles stock gain (MYR) + FX impact (MYR) to exact net MYR P/L', () => {
    const positions: StockPosition[] = [
      // Bought 10 shares at $100 ($1,000 cost) when USD/MYR = 4.50 (RM4,500 cost)
      // Now trading at $120 ($1,200 value) when USD/MYR = 4.20 (RM5,040 value)
      // Stock gain at purchase FX = +$200 * 4.50 = +RM900
      // FX impact on $1,200 = $1,200 * (4.20 - 4.50) = -RM360
      // Net MYR P/L = 5040 - 4500 = +RM540 === 900 - 360
      { symbol: 'NASDAQ:AAPL', quantity: 10, averageCost: 100, totalCost: 1000, costFxRate: 4.5 },
    ];
    const quotes = { 'NASDAQ:AAPL': quote('NASDAQ:AAPL', 120) };

    const breakdown = calculatePortfolioFxBreakdown(positions, quotes, 4.2)!;
    expect(breakdown).not.toBeNull();
    expect(breakdown.costMyrAtPurchase).toBeCloseTo(4500, 6);
    expect(breakdown.marketValueMyrNow).toBeCloseTo(5040, 6);
    expect(breakdown.stockGainMyr).toBeCloseTo(900, 6);
    expect(breakdown.fxImpactMyr).toBeCloseTo(-360, 6);
    expect(breakdown.totalPlMyr).toBeCloseTo(540, 6);
    expect(breakdown.stockGainMyr + breakdown.fxImpactMyr).toBeCloseTo(breakdown.totalPlMyr, 8);
  });

  it('uses fallback portfolio costUsdMyr when individual positions omit costFxRate', () => {
    const positions: StockPosition[] = [
      { symbol: 'AMEX:VOO', quantity: 2, averageCost: 500, totalCost: 1000 },
    ];
    const quotes = { 'AMEX:VOO': quote('AMEX:VOO', 500) };
    // Flat stock price, USD strengthened from 4.00 to 4.40 -> +RM400 pure FX gain
    const breakdown = calculatePortfolioFxBreakdown(positions, quotes, 4.4, 4.0)!;
    expect(breakdown.stockGainMyr).toBeCloseTo(0, 6);
    expect(breakdown.fxImpactMyr).toBeCloseTo(400, 6);
    expect(breakdown.totalPlMyr).toBeCloseTo(400, 6);
  });
});

describe('Buy-only DCA & target allocation planner', () => {
  it('directs new budget exclusively to underweighted holdings without recommending sells', () => {
    const positions: StockPosition[] = [
      { symbol: 'NASDAQ:AAPL', quantity: 8, averageCost: 100, totalCost: 800 }, // $800 (80%)
      { symbol: 'AMEX:VOO', quantity: 2, averageCost: 100, totalCost: 200 },    // $200 (20%)
    ];
    const quotes = {
      'NASDAQ:AAPL': quote('NASDAQ:AAPL', 100),
      'AMEX:VOO': quote('AMEX:VOO', 100),
    };
    // Target 50/50 with $500 new cash -> total $1,500 -> ideal $750 each
    // AAPL is already $800 (overweight, deficit 0), VOO deficit is $550 -> 100% of $500 goes to VOO
    const result = calculateDcaAllocation({
      positions,
      quotes,
      targetWeights: { 'NASDAQ:AAPL': 50, 'AMEX:VOO': 50 },
      budget: 500,
    });

    const aapl = result.rows.find(r => r.symbol === 'NASDAQ:AAPL')!;
    const voo = result.rows.find(r => r.symbol === 'AMEX:VOO')!;
    expect(aapl.suggestedBuy).toBeCloseTo(0, 6);
    expect(voo.suggestedBuy).toBeCloseTo(500, 6);
    expect(voo.estimatedShares).toBeCloseTo(5, 6);
    expect(voo.postBuyWeightPct).toBeCloseTo((700 / 1500) * 100, 4);
  });
});

describe('Watchlist alerts and MYX numeric helpers', () => {
  it('detects buy-hit and sell-hit alerts and preserves targets in normalization', () => {
    const normalized = normalizeStocks([
      { symbol: 'NASDAQ:NVDA', name: 'NVIDIA', market: 'US', targetBuy: 110, targetSell: 160, notes: 'Core AI' },
      { symbol: 'MYX:1155', name: 'Maybank', market: 'MY', targetBuy: 9.8 },
    ]);
    expect(normalized).toHaveLength(2);
    expect(evaluateWatchlistAlert(normalized[0], 108)).toBe('buy-hit');
    expect(evaluateWatchlistAlert(normalized[0], 135)).toBeNull();
    expect(evaluateWatchlistAlert(normalized[0], 165)).toBe('sell-hit');

    expect(isNumericBursaSymbol('MYX:1155')).toBe(true);
    expect(isNumericBursaSymbol('MYX:MAYBANK')).toBe(false);
    expect(isNumericBursaSymbol('NASDAQ:AAPL')).toBe(false);
  });

  it('preserves costFxRate, costUsdMyr, targetWeights, and dcaBudget through normalizeStockPortfolio', () => {
    const normalized = normalizeStockPortfolio({
      positions: [{ symbol: 'NASDAQ:AAPL', quantity: 1, averageCost: 100, totalCost: 100, costFxRate: 4.42 }],
      referenceUsdMyr: 4.35,
      costUsdMyr: 4.4,
      targetWeights: { 'NASDAQ:AAPL': 60 },
      dcaBudget: 300,
    });
    expect(normalized.positions[0].costFxRate).toBe(4.42);
    expect(normalized.costUsdMyr).toBe(4.4);
    expect(normalized.targetWeights).toEqual({ 'NASDAQ:AAPL': 60 });
    expect(normalized.dcaBudget).toBe(300);
  });
});
