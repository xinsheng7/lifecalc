import { expect, it } from 'vitest';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_WORK_LOG_STATE, DEFAULT_TRAVEL_STATE } from '@/src/state/defaults';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { normalizeJapanItinerary } from '@/src/utils/japanItinerary';
import { calculateTripBudget } from '@/src/utils/travelCalculator';

it('round-trips optional stop details and pair-specific estimates without changing the financial budget', () => {
  const itinerary = { departureAirport: 'KUL', arrivalAirport: 'NRT', exitAirport: 'KIX', returnAirport: 'KUL', stops: [
    { id: 'a', cityId: 'tokyo', nights: 3, notes: 'Keep original notes', highlights: 'Asakusa · 浅草', arrivalMode: 'Shinkansen', estimatedNightlyStayMyr: 700.123456 },
    { id: 'b', cityId: 'kyoto', nights: 0, notes: '', estimatedNightlyStayMyr: 0 },
  ], journeyEstimates: { '["a","tokyo","b","kyoto"]': { durationMinutes: 148, fareMyr: 450.5, transfers: 0 } } };
  expect(normalizeJapanItinerary(itinerary)).toEqual(itinerary);
  const trip = { ...DEFAULT_TRAVEL_STATE, itinerary };
  const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_WORK_LOG_STATE, trip);
  const restored = parseLifeCalcBackup(JSON.parse(JSON.stringify(backup)));
  expect(restored.travel?.itinerary).toEqual(itinerary);
  expect(restored.travelScenarios?.items[0].state.itinerary).toEqual(itinerary);
  expect(calculateTripBudget(restored.travel!.budget)).toEqual(calculateTripBudget(DEFAULT_TRAVEL_STATE.budget));
});

it('normalizes malformed optional estimates and rejects invalid new fields on backup import', () => {
  const raw = { stops: [{ id: 'a', cityId: 'tokyo', nights: 0, notes: 'Keep', highlights: false, arrivalMode: {}, estimatedNightlyStayMyr: -2 }],
    journeyEstimates: { valid: { durationMinutes: 2.9, fareMyr: 0, transfers: 1.9 }, invalid: { durationMinutes: Infinity, transfers: -1, fareMyr: '50' } } };
  const normalized = normalizeJapanItinerary(raw);
  expect(normalized.stops[0]).toEqual({ id: 'a', cityId: 'tokyo', nights: 0, notes: 'Keep' });
  expect(normalized.journeyEstimates).toEqual({ valid: { durationMinutes: 2, fareMyr: 0, transfers: 1 } });
  const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE);
  for (const fields of [{ highlights: 1 }, { arrivalMode: false }, { estimatedNightlyStayMyr: -1 }]) {
    expect(() => parseLifeCalcBackup({ ...backup, 'lifecalc.travel': { ...DEFAULT_TRAVEL_STATE, itinerary: { ...normalized, stops: [{ ...normalized.stops[0], ...fields }] } } })).toThrow('travel data');
  }
  for (const estimate of [{ durationMinutes: -1 }, { fareMyr: NaN }, { transfers: 1.5 }]) {
    expect(() => parseLifeCalcBackup({ ...backup, 'lifecalc.travel': { ...DEFAULT_TRAVEL_STATE, itinerary: { ...normalized, journeyEstimates: { invalid: estimate } } } })).toThrow('travel data');
  }
});
