import type { SavedTravelPlace } from '@/src/types/travel';

export function isSavedTravelPlace(value: unknown): value is SavedTravelPlace {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const place = value as Record<string, unknown>;
  const validCoord = (n: unknown, max: number) => n === undefined || (typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= max);
  return typeof place.id === 'string' && Boolean(place.id.trim())
    && typeof place.placeId === 'string' && Boolean(place.placeId.trim())
    && typeof place.label === 'string'
    && (place.dayOffset === undefined || typeof place.dayOffset === 'number' && Number.isSafeInteger(place.dayOffset) && place.dayOffset >= 0)
    && validCoord(place.lat, 90)
    && validCoord(place.lon, 180)
    && (place.query === undefined || typeof place.query === 'string');
}

export function normalizeSavedTravelPlaces(value: unknown): SavedTravelPlace[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  return value.filter(isSavedTravelPlace).flatMap(place => {
    if (ids.has(place.id)) return [];
    ids.add(place.id);
    return [{ id: place.id, placeId: place.placeId, label: place.label,
      ...(place.dayOffset === undefined ? {} : { dayOffset: place.dayOffset }),
      ...(place.lat === undefined || place.lon === undefined ? {} : { lat: place.lat, lon: place.lon }),
      ...(place.query === undefined ? {} : { query: place.query }) }];
  });
}

export function googlePlaceUrl(placeId: string, query?: string) {
  if (placeId.startsWith('osm:') && query?.trim()) {
    return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query })}`;
  }
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: query?.trim() || 'Place', query_place_id: placeId })}`;
}
