import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TripCostPieChart } from '@/src/components/travel/TripCostPieChart';
import { EMPTY_JAPAN_ITINERARY, JAPAN_CITIES } from '@/src/data/japanTravel';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_TRAVEL_STATE, DEFAULT_WORK_LOG_STATE, normalizeTravelState } from '@/src/state/defaults';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { fullRouteDirectionsUrl, normalizeJapanItinerary, placeSearchGoogleMapsUrl, suggestJapanJourney } from '@/src/utils/japanItinerary';
import { googlePlaceUrl, normalizeSavedTravelPlaces } from '@/src/utils/travelPlaces';
import { calculateTripBudget } from '@/src/utils/travelCalculator';

afterEach(cleanup);

describe('saved Japan itinerary compatibility', () => {
  it('opens older trips with an empty itinerary and unchanged budget calculations', () => {
    const legacy = { ...DEFAULT_TRAVEL_STATE };
    delete legacy.itinerary;
    const normalized = normalizeTravelState(legacy);
    expect(normalized.itinerary).toEqual(EMPTY_JAPAN_ITINERARY);
    expect(calculateTripBudget(normalized.budget)).toEqual(calculateTripBudget(DEFAULT_TRAVEL_STATE.budget));
  });

  it('preserves airport routes, repeated cities, notes and the itinerary tab through backup export/import', () => {
    const itinerary = { departureAirport: 'KUL', arrivalAirport: 'HND', exitAirport: 'KIX', returnAirport: 'SIN', stops: [
      { id: 'a', cityId: 'tokyo', nights: 3, notes: '浅草\nHotel near Ueno' },
      { id: 'b', cityId: 'kyoto', nights: 2, notes: 'Temples' },
      { id: 'c', cityId: 'tokyo', nights: 0, notes: 'Return visit' },
    ] };
    const travel = { ...DEFAULT_TRAVEL_STATE, activeTab: 'itinerary' as const, itinerary };
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_WORK_LOG_STATE, travel);
    const restored = parseLifeCalcBackup(backup);
    expect(restored.travel?.itinerary).toEqual(itinerary);
    expect(restored.travelScenarios?.items[0].state.itinerary).toEqual(itinerary);
    expect(restored.travel?.activeTab).toBe('itinerary');
    const invalid = structuredClone(backup);
    invalid['lifecalc.travelScenarios'].items[0].state = structuredClone(invalid['lifecalc.travelScenarios'].items[0].state);
    invalid['lifecalc.travelScenarios'].items[0].state.itinerary!.stops[0].nights = -1;
    expect(() => parseLifeCalcBackup(invalid)).toThrow(/travel scenarios/);
  });

  it('repairs corrupt stops and duplicate record IDs without losing repeated visits or generic airports', () => {
    const result = normalizeJapanItinerary({ arrivalAirport: 'BKK', exitAirport: 'SIN', stops: [null,
      { id: 'a', cityId: 'unknown', nights: 1 }, { id: 'b', cityId: 'tokyo', nights: -1, notes: 'First' },
      { id: 'b', cityId: 'tokyo', nights: Infinity, notes: 'Again' }, { cityId: 'nara', nights: 2.8 },
    ] });
    expect(result.arrivalAirport).toBe('BKK');
    expect(result.stops.map(stop => stop.cityId)).toEqual(['tokyo', 'tokyo', 'nara']);
    expect(result.stops.map(stop => stop.nights)).toEqual([0, 0, 2]);
    expect(new Set(result.stops.map(stop => stop.id)).size).toBe(3);
  });
});

describe('Japan transport suggestions', () => {
  it('uses local trains within Kansai, bullet trains for the main corridor, and airport connections for islands', () => {
    expect(suggestJapanJourney('osaka', 'nara')).toMatchObject({ kind: 'rail', mode: 'Local / limited express trains', via: ['osaka', 'nara'] });
    expect(suggestJapanJourney('tokyo', 'kyoto').services).toContain('Tokaido Shinkansen');
    expect(suggestJapanJourney('kanazawa', 'kyoto').services.join(' ')).toContain('Tsuruga');
    expect(suggestJapanJourney('fukuoka', 'nagasaki').services.join(' ')).toContain('Takeo-Onsen');
    expect(suggestJapanJourney('tokyo', 'naha')).toMatchObject({ kind: 'flight', via: ['tokyo', 'naha'] });
    expect(suggestJapanJourney('sapporo', 'osaka').kind).toBe('flight');
    expect(suggestJapanJourney('naha', 'naha').kind).toBe('local');
  });

  it('connects every supported city pair, including reverse trips and repeated visits', () => {
    for (const from of JAPAN_CITIES) for (const to of JAPAN_CITIES) {
      const journey = suggestJapanJourney(from.id, to.id);
      expect(journey.via[0]).toBe(from.id);
      expect(journey.via.at(-1)).toBe(to.id);
      expect(journey.services.length).toBeGreaterThan(0);
    }
  });
});

it('renders live MYR category amounts in the pie and handles zero or single-category budgets', () => {
  const budget = structuredClone(DEFAULT_TRAVEL_STATE.budget);
  budget.expenses = { flightsAndTransport: 100, hotelPerNight: 0, foodDailyPerPax: 0, activities: 0, shoppingMisc: 0, contingencyPercent: 0 };
  const { rerender, container } = render(<TripCostPieChart calculation={calculateTripBudget(budget)} />);
  expect(screen.getByRole('img')).toHaveAccessibleName(/Transport RM100.00, 100.0%/);
  expect(container.querySelectorAll('circle[class]')).toHaveLength(1);
  budget.expenses.flightsAndTransport = 0;
  rerender(<TripCostPieChart calculation={calculateTripBudget(budget)} />);
  expect(screen.getByRole('img')).toHaveAccessibleName(/no expenses yet/);
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
});

it('builds key-free Google Maps route URLs and preserves OSM place pins safely', () => {
  expect(fullRouteDirectionsUrl([{ cityId: 'tokyo' }], '', '')).toBeNull();
  expect(fullRouteDirectionsUrl([{ cityId: 'tokyo' }, { cityId: 'kyoto' }], 'NRT', 'KIX')).toBe(
    'https://www.google.com/maps/dir/Tokyo%20Narita%20Airport%20Japan/Tokyo%20Japan/Kyoto%20Japan/Osaka%20Kansai%20Airport%20Japan',
  );
  expect(placeSearchGoogleMapsUrl('Senso-ji, Tokyo, Japan')).toContain('query=Senso-ji');

  const saved = normalizeSavedTravelPlaces([
    { id: 'p1', placeId: 'osm:N:12345', label: 'Senso-ji', lat: 35.71476, lon: 139.79665, query: 'Senso-ji, Tokyo, Japan' },
    { id: 'bad', placeId: 'osm:N:99', label: 'Invalid lat', lat: 200, lon: 139 },
  ]);
  expect(saved).toHaveLength(1);
  expect(googlePlaceUrl(saved[0].placeId, saved[0].query)).toBe(
    'https://www.google.com/maps/search/?api=1&query=Senso-ji%2C+Tokyo%2C+Japan',
  );
});
