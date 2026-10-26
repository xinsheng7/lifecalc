import { expect, it } from 'vitest';
import { japanDayStops } from '@/src/utils/japanMapDays';

const stops = [
  { id: 'a', cityId: 'tokyo', nights: 3, notes: '' },
  { id: 'b', cityId: 'nara', nights: 0, notes: '' },
  { id: 'c', cityId: 'kyoto', nights: 2, notes: '' },
  { id: 'd', cityId: 'tokyo', nights: 1, notes: '' },
];

it('includes arrival, transition day visits, repeated cities and the departure day without mutating stops', () => {
  const original = structuredClone(stops);
  expect(japanDayStops(stops, 1).map(stop => stop.id)).toEqual(['a']);
  expect(japanDayStops(stops, 4).map(stop => stop.id)).toEqual(['a', 'b', 'c']);
  expect(japanDayStops(stops, 5).map(stop => stop.id)).toEqual(['c']);
  expect(japanDayStops(stops, 6).map(stop => stop.id)).toEqual(['c', 'd']);
  expect(japanDayStops(stops, 7).map(stop => stop.id)).toEqual(['d']);
  expect(japanDayStops(stops, 8)).toEqual([]);
  expect(japanDayStops(stops, 0)).toEqual([]);
  expect(stops).toEqual(original);
});

it('does not assign dates to an empty or unallocated route', () => {
  expect(japanDayStops([], 1)).toEqual([]);
  expect(japanDayStops(stops.map(stop => ({ ...stop, nights: 0 })), 1)).toEqual([]);
});
