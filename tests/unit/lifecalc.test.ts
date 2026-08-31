import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_COMMUTE_STATE,
  DEFAULT_FINANCE_STATE,
  DEFAULT_GOALS_STATE,
  DEFAULT_TRAVEL_STATE,
  DEFAULT_WORK_LOG_STATE,
} from '@/src/state/defaults';
import {
  createCommuteScenarioCollection,
  createTravelScenarioCollection,
  normalizeCommuteScenarioCollection,
} from '@/src/state/scenarios';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { advanceAnnualRenewal, createRenewalCalendar } from '@/src/utils/calendar';
import { fetchLatestRateToMyr } from '@/src/utils/exchangeRates';
import { addCalendarMonthsClamped } from '@/src/utils/runwayCalculator';
import { calculateTripBudget, convertTravelBudgetCurrency } from '@/src/utils/travelCalculator';
import { calculateGoalPlan } from '@/src/utils/goalCalculator';

describe('goal cash-flow planning', () => {
  it('reduces contributions while an installment is active and releases the cash afterward', () => {
    const plan = calculateGoalPlan({
      ...DEFAULT_GOALS_STATE,
      targetAmount: 9000,
      targetDate: '2027-02-28',
      startingAmount: 0,
      monthlyIncome: 4000,
      essentialExpenses: 2000,
      plannedMonthlyContribution: 1500,
      commuteChoice: 'routeA',
    }, {
      monthlySubscriptions: 300,
      routeAMonthlyCost: 400,
      routeBMonthlyCost: 200,
      monthlyInstallment: 500,
      installmentMonths: 3,
    }, new Date('2026-08-31T00:00:00.000Z'));

    expect(plan.monthsUntilTarget).toBe(6);
    expect(plan.timeline[0].contribution).toBe(800);
    expect(plan.timeline[3].contribution).toBe(1300);
    expect(plan.projectedAtTarget).toBe(6300);
    expect(plan.isOnTrack).toBe(false);
    expect(plan.completionMonth).toBe(9);
  });

  it('shows how a cheaper commute moves a goal closer', () => {
    const state = {
      ...DEFAULT_GOALS_STATE,
      targetAmount: 9000,
      targetDate: '2027-02-28',
      startingAmount: 0,
      monthlyIncome: 4000,
      essentialExpenses: 2000,
      plannedMonthlyContribution: 1500,
      commuteChoice: 'routeA' as const,
    };
    const costs = {
      monthlySubscriptions: 300,
      routeAMonthlyCost: 400,
      routeBMonthlyCost: 200,
      monthlyInstallment: 500,
      installmentMonths: 3,
    };

    const current = calculateGoalPlan(state, costs, new Date('2026-08-31T00:00:00.000Z'));
    const switched = calculateGoalPlan(state, costs, new Date('2026-08-31T00:00:00.000Z'), 'routeB');
    expect(switched.projectedAtTarget).toBeGreaterThan(current.projectedAtTarget);
    expect(switched.completionMonth).toBeLessThan(current.completionMonth as number);
  });
});

describe('travel currency preservation', () => {
  it('converts foreign entry values when switching directly to MYR', () => {
    const before = calculateTripBudget(DEFAULT_TRAVEL_STATE.budget).totalTripCostMyr;
    const converted = convertTravelBudgetCurrency(DEFAULT_TRAVEL_STATE.budget, 'MYR');
    const after = calculateTripBudget(converted).totalTripCostMyr;

    expect(converted.inputMode).toBe('MYR');
    expect(converted.expenses.flightsAndTransport).toBe(DEFAULT_TRAVEL_STATE.budget.expenses.flightsAndTransport);
    expect(after).toBeCloseTo(before, 2);
  });
});

describe('exchange rate requests', () => {
  it('aborts the active provider request without starting the fallback', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const { signal } = init ?? {};
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
    }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    try {
      const request = fetchLatestRateToMyr('JPY', controller.signal);
      controller.abort();
      await expect(request).rejects.toMatchObject({ name: 'AbortError' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('calendar dates', () => {
  it('clamps month-end fixed deposit maturity dates', () => {
    expect(addCalendarMonthsClamped(new Date('2026-01-31T00:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2026-02-28');
    expect(addCalendarMonthsClamped(new Date('2028-01-31T00:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2028-02-29');
  });

  it('advances leap-day renewals safely and emits a calendar event', () => {
    expect(advanceAnnualRenewal('2028-02-29')).toBe('2029-02-28');
    const calendar = createRenewalCalendar([{
      id: 'insurance',
      name: 'Car Insurance',
      amount: 1200,
      billingCycle: 'annual',
      category: 'insurance',
      renewalDate: '2028-02-29',
      isActive: true,
    }]);
    expect(calendar).toContain('DTSTART;VALUE=DATE:20280229');
    expect(calendar).toContain('SUMMARY:Car Insurance renewal');
  });
});

describe('scenario normalization', () => {
  it('preserves a valid active scenario and rejects duplicate ids', () => {
    const collection = createCommuteScenarioCollection(DEFAULT_COMMUTE_STATE);
    expect(normalizeCommuteScenarioCollection(collection).activeId).toBe('commute-primary');
    expect(normalizeCommuteScenarioCollection({ ...collection, items: [...collection.items, collection.items[0]] }).items).toHaveLength(1);
  });
});

describe('backup integrity', () => {
  it('round-trips the current goal plan', () => {
    const goals = { ...DEFAULT_GOALS_STATE, customName: 'New laptop', targetAmount: 7200 };
    const backup = createLifeCalcBackup(
      DEFAULT_COMMUTE_STATE,
      DEFAULT_FINANCE_STATE,
      DEFAULT_WORK_LOG_STATE,
      DEFAULT_TRAVEL_STATE,
      new Date('2026-08-31T00:00:00Z'),
      createCommuteScenarioCollection(DEFAULT_COMMUTE_STATE),
      createTravelScenarioCollection(DEFAULT_TRAVEL_STATE),
      goals,
    );

    expect(parseLifeCalcBackup(backup).goals).toMatchObject({ customName: 'New laptop', targetAmount: 7200 });
  });

  it('rejects malformed current-schema subscriptions instead of silently dropping them', () => {
    const backup = createLifeCalcBackup(
      DEFAULT_COMMUTE_STATE,
      DEFAULT_FINANCE_STATE,
      DEFAULT_WORK_LOG_STATE,
      DEFAULT_TRAVEL_STATE,
      new Date('2026-08-30T00:00:00Z'),
      createCommuteScenarioCollection(DEFAULT_COMMUTE_STATE),
      createTravelScenarioCollection(DEFAULT_TRAVEL_STATE),
    );
    const corrupted = structuredClone(backup) as unknown as Record<string, unknown>;
    const finance = structuredClone(DEFAULT_FINANCE_STATE) as unknown as Record<string, unknown>;
    finance.subscriptions = [{ id: 'broken', name: 'Broken', amount: 'not-a-number' }];
    corrupted['lifecalc.finance'] = finance;

    expect(() => parseLifeCalcBackup(corrupted)).toThrow('finance data');
  });

  it('reconciles a legacy split-brain backup to the visible current state', () => {
    const visibleCommute = {
      ...DEFAULT_COMMUTE_STATE,
      routeA: { ...DEFAULT_COMMUTE_STATE.routeA, name: 'Newest visible route' },
    };
    const staleScenarios = createCommuteScenarioCollection(DEFAULT_COMMUTE_STATE);
    const backup = createLifeCalcBackup(
      visibleCommute,
      DEFAULT_FINANCE_STATE,
      DEFAULT_WORK_LOG_STATE,
      DEFAULT_TRAVEL_STATE,
      new Date('2026-08-30T00:00:00Z'),
      staleScenarios,
      createTravelScenarioCollection(DEFAULT_TRAVEL_STATE),
    );

    const parsed = parseLifeCalcBackup(backup);
    const active = parsed.commuteScenarios.items.find((item) => item.id === parsed.commuteScenarios.activeId);
    expect(active?.state.routeA.name).toBe('Newest visible route');
  });
});
