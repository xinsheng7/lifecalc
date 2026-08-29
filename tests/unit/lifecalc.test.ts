import { describe, expect, it } from 'vitest';
import { DEFAULT_COMMUTE_STATE, DEFAULT_TRAVEL_STATE } from '@/src/state/defaults';
import { createCommuteScenarioCollection, normalizeCommuteScenarioCollection } from '@/src/state/scenarios';
import { advanceAnnualRenewal, createRenewalCalendar } from '@/src/utils/calendar';
import { addCalendarMonthsClamped } from '@/src/utils/runwayCalculator';
import { calculateTripBudget, convertTravelBudgetCurrency } from '@/src/utils/travelCalculator';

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
