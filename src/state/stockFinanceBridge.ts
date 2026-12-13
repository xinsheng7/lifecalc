import { EMPTY_LISTS, LISTS_KEY, isLists } from '@/src/state/lists';
import type { ListItem } from '@/src/state/lists';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import { EMPTY_PORTFOLIO, applyStockEvent, normalizeStockPortfolio, positionCurrency } from '@/src/state/stockPortfolio';
import type { NewStockEventInput, StockActivityEvent, StockPortfolio } from '@/src/state/stockPortfolio';
import { getStorageClient, saveStorageBatch } from '@/src/state/storageClient';
import type { CashHolding, FinanceState } from '@/src/types/finance';
import { applyFinanceWorkflow } from '@/src/utils/financeWorkflows';
import { getLocalDateIso } from '@/src/utils/formatters';
import { isFinanceLedger, moneyToCents, postTransaction, prepareFinanceWrite, transactionAccount } from '@/src/utils/transactionLedger';

export interface SyncToFinanceParams {
  targetHoldingId: string; // existing stock holding id or 'new'
  newHoldingName?: string;
  marketValueMyr: number;
  syncInvestedCapital?: boolean;
  investedCapitalMyr?: number;
}

export interface StockEventFinanceLink {
  cashAccountId: string;
  stockAccountId?: string; // required for buy/sell workflow
  myrAmount: number; // cash credited (dividend/sell) or spent (buy)
  stockValueMyr?: number; // tracked Finance stock value delta for buy/sell
}

const roundCents = (value: number) => Math.round(value * 100) / 100;

export function buildSyncedFinanceState(
  finance: FinanceState,
  params: SyncToFinanceParams,
  today = getLocalDateIso(),
): { nextFinance: FinanceState; targetName: string; beforeBalance: number; afterBalance: number; isNew: boolean } {
  if (!Number.isFinite(params.marketValueMyr) || params.marketValueMyr < 0) {
    throw new Error('Market value in MYR must be zero or positive.');
  }
  const afterBalance = roundCents(params.marketValueMyr);
  const capital = params.syncInvestedCapital && params.investedCapitalMyr !== undefined && Number.isFinite(params.investedCapitalMyr) && params.investedCapitalMyr >= 0
    ? roundCents(params.investedCapitalMyr)
    : undefined;

  if (params.targetHoldingId === 'new') {
    const trimmed = params.newHoldingName?.trim() ?? '';
    if (!trimmed || trimmed.length > 100) throw new Error('Enter a name for the new Finance stock account.');
    const created: CashHolding = {
      id: crypto.randomUUID(),
      name: trimmed,
      balance: afterBalance,
      annualRatePercent: 0,
      isEpf: false,
      isStock: true,
      fixedDepositTenureMonths: null,
      goalTag: 'investment',
      ...(capital !== undefined ? { recurringInvestment: true, investedCapital: capital } : {}),
    };
    const nextFinance: FinanceState = { ...finance, holdings: [...finance.holdings, created] };
    return {
      nextFinance: prepareFinanceWrite(finance, nextFinance, today),
      targetName: created.name,
      beforeBalance: 0,
      afterBalance,
      isNew: true,
    };
  }

  const existing = finance.holdings.find(h => h.id === params.targetHoldingId && h.isStock);
  if (!existing) throw new Error('Choose a Finance stock account to update.');
  const updated: CashHolding = {
    ...existing,
    balance: afterBalance,
    ...(capital !== undefined ? { investedCapital: capital } : {}),
  };
  const nextFinance: FinanceState = {
    ...finance,
    holdings: finance.holdings.map(h => h.id === existing.id ? updated : h),
  };
  return {
    nextFinance: prepareFinanceWrite(finance, nextFinance, today),
    targetName: existing.name,
    beforeBalance: existing.balance,
    afterBalance,
    isNew: false,
  };
}

export async function syncStockPortfolioToFinance(params: SyncToFinanceParams): Promise<{
  saved: boolean;
  targetName: string;
  beforeBalance: number;
  afterBalance: number;
}> {
  const commit = async () => {
    const client = getStorageClient();
    const rawFinance = client.read('lifecalc.finance');
    const finance = rawFinance === null ? DEFAULT_FINANCE_STATE : normalizeFinanceState(JSON.parse(rawFinance));
    const today = getLocalDateIso();
    const result = buildSyncedFinanceState(finance, params, today);
    const saved = await saveStorageBatch({ 'lifecalc.finance': result.nextFinance });
    return {
      saved,
      targetName: result.targetName,
      beforeBalance: result.beforeBalance,
      afterBalance: result.afterBalance,
    };
  };
  return navigator.locks ? navigator.locks.request('lifecalc-finance-edits', commit) : commit();
}

export function applyStockEventWithFinance(params: {
  portfolio: StockPortfolio;
  finance: FinanceState;
  lists: ListItem[];
  input: NewStockEventInput;
  updatePosition: boolean;
  financeLink?: StockEventFinanceLink;
  today?: string;
  now?: Date;
}): {
  nextPortfolio: StockPortfolio;
  nextFinance: FinanceState;
  nextLists: ListItem[];
  event: StockActivityEvent;
} {
  const today = params.today ?? getLocalDateIso(params.now);
  const now = params.now ?? new Date();
  const { nextPortfolio: basePortfolio, event: baseEvent } = applyStockEvent(params.portfolio, params.input, {
    updatePosition: params.updatePosition,
    now,
  });

  if (!params.financeLink) {
    return { nextPortfolio: basePortfolio, nextFinance: params.finance, nextLists: params.lists, event: baseEvent };
  }

  if (!isFinanceLedger(params.finance.ledger)) {
    throw new Error('Enable the transaction ledger in Finance → Activity before linking stock cash movements.');
  }
  if (baseEvent.date < params.finance.ledger.cutoverDate || baseEvent.date > today) {
    throw new Error(`Confirmed date must be between ${params.finance.ledger.cutoverDate} and ${today} to post to Finance.`);
  }

  const cashAccount = params.finance.holdings.find(h => h.id === params.financeLink!.cashAccountId && transactionAccount(h));
  if (!cashAccount) throw new Error('Choose a flexible cash account in Finance.');

  const myrCents = moneyToCents(roundCents(params.financeLink.myrAmount));
  if (myrCents <= 0) throw new Error('Finance MYR amount must be greater than RM0.00.');

  let nextFinance = params.finance;
  let nextLists = params.lists;
  let financeRef: StockActivityEvent['financeRef'];

  if (baseEvent.kind === 'dividend') {
    const entryId = `stock-div:${baseEvent.id}`;
    const noteSuffix = baseEvent.note ? ` · ${baseEvent.note}` : '';
    const currencyNote = baseEvent.currency === 'USD' ? ` (${baseEvent.currency} ${baseEvent.amount.toFixed(2)})` : '';
    nextFinance = postTransaction(params.finance, {
      id: entryId,
      kind: 'income',
      accountId: cashAccount.id,
      amountCents: myrCents,
      date: baseEvent.date,
      description: `Dividend: ${baseEvent.symbol}${currencyNote}${noteSuffix}`.slice(0, 300),
    }, today, now);
    financeRef = {
      kind: 'ledger',
      id: entryId,
      accountId: cashAccount.id,
      myrAmount: myrCents / 100,
    };
  } else {
    const stockAccount = params.finance.holdings.find(h => h.id === params.financeLink!.stockAccountId && h.isStock);
    if (!stockAccount) throw new Error('Choose a Finance stock account for linked buy/sell movements.');
    const valueCents = moneyToCents(roundCents(params.financeLink.stockValueMyr ?? params.financeLink.myrAmount));
    if (valueCents <= 0) throw new Error('Tracked Finance stock value must be greater than RM0.00.');
    const workflowId = `stock-wf:${baseEvent.id}`;
    const workflowKind = baseEvent.kind === 'buy' ? 'stock_buy' : 'stock_sell';
    const workflowResult = applyFinanceWorkflow(
      { finance: params.finance, lists: params.lists },
      {
        id: workflowId,
        kind: workflowKind,
        sourceId: stockAccount.id,
        accountId: cashAccount.id,
        date: baseEvent.date,
        amountCents: myrCents,
        assetValueCents: valueCents,
      },
      today,
      now,
    );
    nextFinance = prepareFinanceWrite(params.finance, workflowResult.finance, today, now);
    nextLists = workflowResult.lists;
    financeRef = {
      kind: 'workflow',
      id: workflowId,
      accountId: cashAccount.id,
      stockAccountId: stockAccount.id,
      myrAmount: myrCents / 100,
    };
  }

  const linkedEvent: StockActivityEvent = { ...baseEvent, financeRef };
  const nextPortfolio: StockPortfolio = {
    ...basePortfolio,
    events: (basePortfolio.events ?? []).map(item => item.id === linkedEvent.id ? linkedEvent : item),
  };
  return { nextPortfolio, nextFinance, nextLists, event: linkedEvent };
}

export async function commitStockEventWithFinance(params: {
  input: NewStockEventInput;
  updatePosition: boolean;
  financeLink?: StockEventFinanceLink;
}): Promise<{ saved: boolean; event: StockActivityEvent; portfolio: StockPortfolio }> {
  const commit = async () => {
    const client = getStorageClient();
    const rawPortfolio = client.read('lifecalc.stockPortfolio');
    const rawFinance = client.read('lifecalc.finance');
    const rawLists = client.read(LISTS_KEY);

    const portfolio = rawPortfolio === null ? EMPTY_PORTFOLIO : normalizeStockPortfolio(JSON.parse(rawPortfolio));
    const finance = rawFinance === null ? DEFAULT_FINANCE_STATE : normalizeFinanceState(JSON.parse(rawFinance));
    const lists: unknown = rawLists === null ? EMPTY_LISTS : JSON.parse(rawLists);
    if (!isLists(lists)) throw new Error('Shopping data could not be read. Restore a backup before continuing.');

    const result = applyStockEventWithFinance({
      portfolio,
      finance,
      lists,
      input: params.input,
      updatePosition: params.updatePosition,
      financeLink: params.financeLink,
    });

    const batch: Record<string, unknown> = { 'lifecalc.stockPortfolio': result.nextPortfolio };
    if (params.financeLink) {
      batch['lifecalc.finance'] = result.nextFinance;
      batch[LISTS_KEY] = result.nextLists;
    }
    const saved = await saveStorageBatch(batch);
    return { saved, event: result.event, portfolio: result.nextPortfolio };
  };
  return navigator.locks ? navigator.locks.request('lifecalc-finance-edits', commit) : commit();
}

export function defaultMyrAmountForEvent(amount: number, symbol: string, fxRate: number): number {
  return positionCurrency(symbol) === 'USD' ? roundCents(amount * fxRate) : roundCents(amount);
}
