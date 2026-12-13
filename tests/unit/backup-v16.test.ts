import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMMUTE_STATE,
  DEFAULT_FINANCE_STATE,
  DEFAULT_GOALS_STATE,
  DEFAULT_TRAVEL_STATE,
  DEFAULT_WORK_LOG_STATE,
} from '@/src/state/defaults';
import { DEFAULT_GAMING_HUB_STATE, DEFAULT_MONTHLY_PASS_TRACKERS } from '@/src/state/gamingHub';
import { DEFAULT_PARKING_STATE } from '@/src/state/parking';
import { DEFAULT_POKEMON_GO_BAG } from '@/src/state/pokemonGoBag';
import { createSalaryRecord } from '@/src/state/salary';
import { createTaxReceipt, DEFAULT_TAX_TRACKER_STATE } from '@/src/state/taxTracker';
import { createCommuteScenarioCollection, createTravelScenarioCollection } from '@/src/state/scenarios';
import {
  createLifeCalcBackup,
  LIFECALC_BACKUP_VERSION,
  parseLifeCalcBackup,
  STOCK_PORTFOLIO_KEY,
  STOCKS_STORAGE_KEY,
} from '@/src/utils/backup';
import { DEFAULT_BUCKET_LIST_STATE } from '@/src/utils/bucketList';
import { DEFAULT_BILLING_CYCLE_SETTINGS } from '@/src/utils/purchasePaymentTimeline';

describe('Schema v16 complete JSON backup coverage', () => {
  it('round-trips all newly covered workspaces and travel/finance upgrade fields', () => {
    const travel = {
      ...DEFAULT_TRAVEL_STATE,
      activeTab: 'tracker' as const,
      budget: {
        ...DEFAULT_TRAVEL_STATE.budget,
        startDate: '2027-02-05',
        endDate: '2027-02-10',
      },
      checklist: [{ id: 'c1', label: 'Check passport', category: 'documents' as const, done: true }],
      actualExpenses: [
        { id: 'e1', date: '2027-02-05', category: 'transport' as const, title: 'Flight', amount: 1800, currency: 'MYR' as const, amountMyr: 1800 },
      ],
      customStops: [
        { id: 's1', placeName: 'Taipei', nights: 4, activities: 'Night markets', notes: 'MRT pass', estimatedCostMyr: 1200 },
      ],
    };

    const finance = { ...DEFAULT_FINANCE_STATE, activeTab: 'tax' as const };
    const receipt = createTaxReceipt({ taxYear: 2026, category: 'lifestyle', title: 'Books', amount: 250, date: '2026-04-01' });
    const salaryRecord = createSalaryRecord(5500, '2026-11', 'Nov pay');

    const backup = createLifeCalcBackup(
      DEFAULT_COMMUTE_STATE,
      finance,
      DEFAULT_WORK_LOG_STATE,
      travel,
      new Date('2026-12-11T00:00:00Z'),
      createCommuteScenarioCollection(DEFAULT_COMMUTE_STATE),
      createTravelScenarioCollection(travel),
      DEFAULT_GOALS_STATE,
      DEFAULT_PARKING_STATE,
      undefined,
      undefined,
      undefined,
      DEFAULT_POKEMON_GO_BAG,
      [],
      {
        stocks: [{ symbol: 'NASDAQ:AAPL', name: 'Apple', market: 'US', targetBuy: 200 }],
        stockPortfolio: {
          positions: [{ symbol: 'NASDAQ:AAPL', quantity: 2, averageCost: 180, totalCost: 360, costFxRate: 4.45 }],
          referenceUsdMyr: 4.35,
          costUsdMyr: 4.45,
          targetWeights: { 'NASDAQ:AAPL': 100 },
          dcaBudget: 400,
        },
        salaryRecords: { records: [salaryRecord] },
        taxTracker: { ...DEFAULT_TAX_TRACKER_STATE, selectedYear: 2026, receipts: [receipt] },
        gamingHub: {
          ...DEFAULT_GAMING_HUB_STATE,
          passes: [{ id: 'p1', gameId: 'genshin-impact', name: 'Welkin', amountMyr: 24.9, cycle: 'monthly', active: true }],
        },
        bucketList: DEFAULT_BUCKET_LIST_STATE,
        billingCycles: DEFAULT_BILLING_CYCLE_SETTINGS,
        paymentChecker: [{ id: 'pc1', name: 'Keyboard', price: 350, purchasedOn: '2026-10-01', paymentMethod: 'credit_card' }],
        nbaFavoriteTeams: ['20', '13'],
        nbaFavoritePlayers: [{ id: '1966', name: 'LeBron James' }],
      },
    );

    expect(backup.schemaVersion).toBe(LIFECALC_BACKUP_VERSION);
    const parsed = parseLifeCalcBackup(JSON.parse(JSON.stringify(backup)));

    expect(parsed.finance.activeTab).toBe('tax');
    expect(parsed.travel?.activeTab).toBe('tracker');
    expect(parsed.travel?.budget.startDate).toBe('2027-02-05');
    expect(parsed.travel?.checklist).toHaveLength(1);
    expect(parsed.travel?.actualExpenses).toHaveLength(1);
    expect(parsed.travel?.customStops).toHaveLength(1);
    expect(parsed.stocks).toEqual([{ symbol: 'NASDAQ:AAPL', name: 'Apple', market: 'US', targetBuy: 200 }]);
    expect(parsed.stockPortfolio?.positions[0].costFxRate).toBe(4.45);
    expect(parsed.salaryRecords?.records).toHaveLength(1);
    expect(parsed.taxTracker?.receipts).toHaveLength(1);
    expect(parsed.gamingHub?.passes).toHaveLength(1);
    expect(parsed.gamingHub?.monthlyPassTrackers).toHaveLength(DEFAULT_MONTHLY_PASS_TRACKERS.length);
    expect(parsed.gamingHub?.monthlyPassTrackers?.[0].benchmarkRemainingDays).toBe(207);
    expect(parsed.bucketList?.activeId).toBe('tesla-model-3');
    expect(parsed.billingCycles?.creditCardDueDay).toBe(DEFAULT_BILLING_CYCLE_SETTINGS.creditCardDueDay);
    expect(parsed.paymentChecker).toHaveLength(1);
    expect(parsed.nbaFavoriteTeams).toEqual(['20', '13']);
    expect(parsed.nbaFavoritePlayers).toEqual([{ id: '1966', name: 'LeBron James' }]);
  });

  it('imports legacy v15 backups safely with null for omitted v16 fields', () => {
    const base = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_WORK_LOG_STATE, DEFAULT_TRAVEL_STATE);
    const v15 = { ...base, schemaVersion: 15 };
    const parsed = parseLifeCalcBackup(v15);
    expect(parsed.stocks).toBeNull();
    expect(parsed.stockPortfolio).toBeNull();
    expect(parsed.salaryRecords).toBeNull();
    expect(parsed.taxTracker).toBeNull();
    expect(parsed.gamingHub).toBeNull();
  });

  it('rejects malformed v16 stocks, portfolio, tax tracker, and gaming hub payloads', () => {
    const base = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_WORK_LOG_STATE, DEFAULT_TRAVEL_STATE);
    expect(() => parseLifeCalcBackup({ ...base, [STOCKS_STORAGE_KEY]: [{ symbol: 'BAD', name: 'X', market: 'US' }] })).toThrow(/stocks watchlist/);
    expect(() => parseLifeCalcBackup({ ...base, [STOCK_PORTFOLIO_KEY]: { positions: [], referenceUsdMyr: -1 } })).toThrow(/stock portfolio/);
    expect(() => parseLifeCalcBackup({ ...base, 'lifecalc.taxTracker': { selectedYear: 1999, years: {}, receipts: [] } })).toThrow(/tax tracker/);
    expect(() => parseLifeCalcBackup({ ...base, 'lifecalc.gamingHub': { games: [], pullPlans: {}, passes: [] } })).toThrow(/Gaming Hub/);
    expect(() => parseLifeCalcBackup({
      ...base,
      'lifecalc.gamingHub': {
        ...DEFAULT_GAMING_HUB_STATE,
        monthlyPassTrackers: [{ id: 'bad', gameId: 'genshin-impact', passName: 'Welkin', bonusCurrencyName: 'Crystals', dailyCurrencyName: 'Primos', benchmarkDate: 'not-a-date', benchmarkRemainingDays: 10 }],
      },
    })).toThrow(/Gaming Hub/);
  });
});
