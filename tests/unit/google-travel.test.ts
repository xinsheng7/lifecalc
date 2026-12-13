import { afterEach, expect, it, vi } from 'vitest';
import { normalizeJapanItinerary } from '@/src/utils/japanItinerary';
import { googlePlaceUrl } from '@/src/utils/travelPlaces';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_TRAVEL_STATE, DEFAULT_WORK_LOG_STATE } from '@/src/state/defaults';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';

afterEach(() => {
  vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules();
  document.getElementById('lifecalc-google-maps-sdk')?.remove();
  delete window.lifecalcGoogleMapsReady; delete window.gm_authFailure;
});

it('keeps only place references and personal fields through normalization and backup round trips', () => {
  const itinerary = normalizeJapanItinerary({ stops: [{ id: 'a', cityId: 'tokyo', nights: 3, notes: 'Keep', places: [
    { id: 'p', placeId: 'google-id', label: 'Lunch stop', dayOffset: 1, displayName: 'API name', lat: 35, formattedAddress: 'API address' },
  ] }] });
  expect(itinerary.stops[0].places).toEqual([{ id: 'p', placeId: 'google-id', label: 'Lunch stop', dayOffset: 1 }]);
  const travel = { ...DEFAULT_TRAVEL_STATE, itinerary };
  const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_WORK_LOG_STATE, travel);
  const restored = parseLifeCalcBackup(JSON.parse(JSON.stringify(backup)));
  expect(restored.travel?.itinerary).toEqual(itinerary);
  expect(restored.travel?.budget).toEqual(DEFAULT_TRAVEL_STATE.budget);
  expect(parseLifeCalcBackup({ ...backup, schemaVersion: 12 }).travel?.itinerary).toEqual(itinerary);
  expect(googlePlaceUrl('id&x=1')).toContain('query_place_id=id%26x%3D1');
});

it('rejects corrupt or duplicate saved places on import and retains out-of-range days for later planning', () => {
  const valid = { id: 'p', placeId: 'google-id', label: '', dayOffset: 5 };
  const itinerary = normalizeJapanItinerary({ stops: [{ id: 'a', cityId: 'tokyo', nights: 0, notes: '', places: [valid] }] });
  expect(itinerary.stops[0].places).toEqual([valid]);
  const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE);
  for (const places of [[{ ...valid, dayOffset: -1 }], [{ ...valid, dayOffset: 1.5 }], [{ ...valid, placeId: '' }], [{ ...valid, label: null }], [valid, valid]]) {
    expect(() => parseLifeCalcBackup({ ...backup, 'lifecalc.travel': { ...DEFAULT_TRAVEL_STATE, itinerary: { ...itinerary, stops: [{ ...itinerary.stops[0], places }] } } })).toThrow('travel data');
  }
});

it('does not request the SDK when no key is configured', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');
  const { loadGoogleMaps } = await import('@/src/utils/googleMaps');
  await expect(loadGoogleMaps()).rejects.toThrow('not connected');
  expect(document.querySelector('script[src*="maps.googleapis.com"]')).toBeNull();
});

it('deduplicates script loads, resolves on the SDK callback, and reports authentication failure', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'fixture-browser-key');
  const { loadGoogleMaps } = await import('@/src/utils/googleMaps');
  const first = loadGoogleMaps(), second = loadGoogleMaps();
  expect(second).toBe(first);
  expect(document.querySelectorAll('script[src*="maps.googleapis.com"]')).toHaveLength(1);
  window.lifecalcGoogleMapsReady?.();
  await expect(first).resolves.toBeUndefined();
  const failed = vi.fn();
  window.addEventListener('lifecalc.googlemaps.error', failed, { once: true });
  window.gm_authFailure?.();
  expect(failed).toHaveBeenCalledOnce();
  await expect(loadGoogleMaps()).rejects.toThrow('could not authorize');
});

it('bounds SDK library/detail requests that never settle', async () => {
  vi.useFakeTimers();
  const { googleMapsRequest } = await import('@/src/utils/googleMaps');
  const pending = googleMapsRequest(new Promise<never>(() => {}));
  const rejected = expect(pending).rejects.toThrow('timed out');
  await vi.advanceTimersByTimeAsync(20000); await rejected;
});

it('times out failed connections and allows a retry without leaving duplicate scripts', async () => {
  vi.useFakeTimers(); vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'fixture-browser-key');
  const { loadGoogleMaps } = await import('@/src/utils/googleMaps');
  const first = loadGoogleMaps();
  const rejected = expect(first).rejects.toThrow('could not connect');
  await vi.advanceTimersByTimeAsync(20000); await rejected;
  expect(document.getElementById('lifecalc-google-maps-sdk')).toBeNull();
  const retry = loadGoogleMaps(); window.lifecalcGoogleMapsReady?.();
  await expect(retry).resolves.toBeUndefined();
});
