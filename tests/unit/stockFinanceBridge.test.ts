import { describe, expect, it } from 'vitest';
import { DEFAULT_FINANCE_STATE } from '../../src/state/defaults';
import { applyStockEvent, normalizeStockPortfolio, removeStockEvent, summarizeStockEvents } from '../../src/state/stockPortfolio';
import { applyStockEventWithFinance, buildSyncedFinanceState } from '../../src/state/stockFinanceBridge';
import { activateLedger, assertReconciled } from '../../src/utils/transactionLedger';

const basePortfolio = {
  positions: [
    { symbol: 'NASDAQ:MU', quantity: 2, averageCost: 100, totalCost: 200 },
    { symbol: 'MYX:1155', quantity: 100, averageCost: 10, totalCost: 1000 },
  ],
  referenceUsdMyr: 4.45,
};

describe('stock events & realized P/L', () => {
  it('logs dividends, updates buy average cost, and computes proportional realized P/L on partial and full sales', () => {
    const afterDiv = applyStockEvent(basePortfolio, {
      id: 'div-1',
      kind: 'dividend',
      symbol: 'NASDAQ:MU',
      date: '2026-11-20',
      amount: 12.5,
      note: 'Q4 net',
    });
    expect(afterDiv.event.realizedProfit).toBeUndefined();
    expect(afterDiv.nextPortfolio.positions).toEqual(basePortfolio.positions);

    const afterBuy = applyStockEvent(afterDiv.nextPortfolio, {
      id: 'buy-1',
      kind: 'buy',
      symbol: 'NASDAQ:MU',
      date: '2026-11-21',
      quantity: 2,
      pricePerShare: 120,
      amount: 240,
    });
    const muAfterBuy = afterBuy.nextPortfolio.positions.find(p => p.symbol === 'NASDAQ:MU')!;
    expect(muAfterBuy).toEqual({ symbol: 'NASDAQ:MU', quantity: 4, averageCost: 110, totalCost: 440 });

    const afterPartialSell = applyStockEvent(afterBuy.nextPortfolio, {
      id: 'sell-1',
      kind: 'sell',
      symbol: 'NASDAQ:MU',
      date: '2026-11-22',
      quantity: 1,
      pricePerShare: 150,
      amount: 150,
    });
    expect(afterPartialSell.event.costBasis).toBeCloseTo(110, 8);
    expect(afterPartialSell.event.realizedProfit).toBeCloseTo(40, 8);
    expect(afterPartialSell.nextPortfolio.positions.find(p => p.symbol === 'NASDAQ:MU')).toEqual({
      symbol: 'NASDAQ:MU',
      quantity: 3,
      averageCost: 110,
      totalCost: 330,
    });

    const afterFullSell = applyStockEvent(afterPartialSell.nextPortfolio, {
      id: 'sell-2',
      kind: 'sell',
      symbol: 'NASDAQ:MU',
      date: '2026-11-23',
      quantity: 3,
      amount: 300,
    });
    expect(afterFullSell.event.realizedProfit).toBeCloseTo(-30, 8);
    expect(afterFullSell.nextPortfolio.positions.some(p => p.symbol === 'NASDAQ:MU')).toBe(false);

    const summary = summarizeStockEvents(afterFullSell.nextPortfolio.events, 'USD');
    expect(summary.totalDividends).toBeCloseTo(12.5, 8);
    expect(summary.totalRealizedPl).toBeCloseTo(10, 8);
    expect(summary.sellCount).toBe(2);

    const normalized = normalizeStockPortfolio(afterFullSell.nextPortfolio);
    expect(normalized.events).toHaveLength(4);
    const cleaned = removeStockEvent(normalized, 'div-1');
    expect(cleaned.events).toHaveLength(3);
  });
});

describe('Stocks <-> Finance bridge', () => {
  it('syncs stock market value into an existing or new Finance stock account with ledger reconciliation', () => {
    const withStock = {
      ...DEFAULT_FINANCE_STATE,
      holdings: [
        { id: 'cash-1', name: 'Bank', balance: 5000, annualRatePercent: 3, isEpf: false, fixedDepositTenureMonths: null },
        { id: 'stk-1', name: 'Moomoo US', balance: 1000, annualRatePercent: 0, isEpf: false, isStock: true, fixedDepositTenureMonths: null, goalTag: 'investment' as const },
      ],
    };

    // Without active ledger
    const direct = buildSyncedFinanceState(withStock, {
      targetHoldingId: 'stk-1',
      marketValueMyr: 1522.39,
      syncInvestedCapital: true,
      investedCapitalMyr: 1200,
    }, '2026-11-27');
    expect(direct.beforeBalance).toBe(1000);
    expect(direct.afterBalance).toBe(1522.39);
    expect(direct.nextFinance.holdings.find(h => h.id === 'stk-1')).toMatchObject({ balance: 1522.39, investedCapital: 1200 });

    // With active ledger: records an auditable adjustment entry and stays reconciled
    const active = activateLedger(withStock, '2026-11-01');
    const ledgerSync = buildSyncedFinanceState(active, {
      targetHoldingId: 'stk-1',
      marketValueMyr: 1522.39,
    }, '2026-11-27');
    assertReconciled(ledgerSync.nextFinance);
    expect(ledgerSync.nextFinance.ledger!.entries.at(-1)).toMatchObject({
      kind: 'adjustment',
      description: 'Balance updated: Moomoo US',
    });

    // Creating a new Finance stock account with active ledger
    const newAccountSync = buildSyncedFinanceState(active, {
      targetHoldingId: 'new',
      newHoldingName: 'Bursa Malaysia',
      marketValueMyr: 1100,
    }, '2026-11-27');
    assertReconciled(newAccountSync.nextFinance);
    expect(newAccountSync.isNew).toBe(true);
    expect(newAccountSync.nextFinance.holdings.some(h => h.name === 'Bursa Malaysia' && h.isStock && h.balance === 1100)).toBe(true);
  });

  it('posts linked dividend income and stock_sell workflow atomically with portfolio updates', () => {
    const baseFinance = activateLedger({
      ...DEFAULT_FINANCE_STATE,
      holdings: [
        { id: 'cash-1', name: 'Bank', balance: 5000, annualRatePercent: 3, isEpf: false, fixedDepositTenureMonths: null },
        { id: 'stk-1', name: 'Moomoo US', balance: 2000, annualRatePercent: 0, isEpf: false, isStock: true, fixedDepositTenureMonths: null, goalTag: 'investment' as const },
      ],
    }, '2026-11-01');

    const divResult = applyStockEventWithFinance({
      portfolio: basePortfolio,
      finance: baseFinance,
      lists: [],
      input: { id: 'e-div', kind: 'dividend', symbol: 'NASDAQ:MU', date: '2026-11-27', amount: 10 },
      updatePosition: false,
      financeLink: { cashAccountId: 'cash-1', myrAmount: 44.5 },
      today: '2026-11-27',
    });
    assertReconciled(divResult.nextFinance);
    expect(divResult.nextFinance.holdings.find(h => h.id === 'cash-1')!.balance).toBe(5044.5);
    expect(divResult.event.financeRef).toMatchObject({ kind: 'ledger', accountId: 'cash-1', myrAmount: 44.5 });

    const sellResult = applyStockEventWithFinance({
      portfolio: divResult.nextPortfolio,
      finance: divResult.nextFinance,
      lists: divResult.nextLists,
      input: { id: 'e-sell', kind: 'sell', symbol: 'NASDAQ:MU', date: '2026-11-27', quantity: 1, amount: 130 },
      updatePosition: true,
      financeLink: { cashAccountId: 'cash-1', stockAccountId: 'stk-1', myrAmount: 578.5, stockValueMyr: 445 },
      today: '2026-11-27',
    });
    assertReconciled(sellResult.nextFinance);
    expect(sellResult.nextFinance.holdings.find(h => h.id === 'cash-1')!.balance).toBe(5623);
    expect(sellResult.nextFinance.holdings.find(h => h.id === 'stk-1')!.balance).toBe(1555);
    expect(sellResult.event.realizedProfit).toBeCloseTo(30, 8);
    expect(sellResult.event.financeRef).toMatchObject({ kind: 'workflow', accountId: 'cash-1', stockAccountId: 'stk-1' });
  });
});
