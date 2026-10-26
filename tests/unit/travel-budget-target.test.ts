import { expect, it } from 'vitest';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_TRAVEL_STATE, DEFAULT_WORK_LOG_STATE, normalizeTravelState } from '@/src/state/defaults';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { calculateTripBudget } from '@/src/utils/travelCalculator';

it('preserves optional targets, including zero and stored precision, without changing expense calculations', () => {
  for (const targetBudgetMyr of [0, 10000.123456789]) {
    const trip = { ...DEFAULT_TRAVEL_STATE, budget: { ...DEFAULT_TRAVEL_STATE.budget, targetBudgetMyr } };
    expect(normalizeTravelState(trip).budget.targetBudgetMyr).toBe(targetBudgetMyr);
    expect(calculateTripBudget(trip.budget)).toEqual(calculateTripBudget(DEFAULT_TRAVEL_STATE.budget));
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_WORK_LOG_STATE, trip);
    const restored = parseLifeCalcBackup(JSON.parse(JSON.stringify(backup)));
    expect(restored.travel?.budget.targetBudgetMyr).toBe(targetBudgetMyr);
    expect(restored.travelScenarios?.items[0].state.budget.targetBudgetMyr).toBe(targetBudgetMyr);
  }
});

it('keeps legacy trips without a target and rejects malformed targets on backup import', () => {
  expect(normalizeTravelState(DEFAULT_TRAVEL_STATE).budget).not.toHaveProperty('targetBudgetMyr');
  const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE);
  for (const invalid of [-1, Infinity, NaN, '10000', null]) {
    const trip = { ...DEFAULT_TRAVEL_STATE, budget: { ...DEFAULT_TRAVEL_STATE.budget, targetBudgetMyr: invalid } };
    expect(normalizeTravelState(trip).budget).not.toHaveProperty('targetBudgetMyr');
    expect(() => parseLifeCalcBackup({ ...backup, 'lifecalc.travel': trip })).toThrow('travel data');
  }
});
