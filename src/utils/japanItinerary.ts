import { CITY_BY_ID, EMPTY_JAPAN_ITINERARY, JAPAN_AIRPORTS } from '@/src/data/japanTravel';
import type { ItineraryStop, JapanItinerary, JourneyEstimate } from '@/src/types/travel';
import { normalizeSavedTravelPlaces } from '@/src/utils/travelPlaces';

export function normalizeJapanItinerary(value: unknown): JapanItinerary {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...EMPTY_JAPAN_ITINERARY, stops: [] };
  const raw = value as Record<string, unknown>;
  const text = (key: string) => typeof raw[key] === 'string' ? raw[key] as string : '';
  const ids = new Set<string>();
  const stops: ItineraryStop[] = Array.isArray(raw.stops) ? raw.stops.flatMap((stop, index) => {
    if (!stop || typeof stop !== 'object' || typeof stop.cityId !== 'string' || !Object.hasOwn(CITY_BY_ID, stop.cityId)) return [];
    const requestedId = typeof stop.id === 'string' && stop.id ? stop.id : `stop-${index}`;
    let id = requestedId;
    while (ids.has(id)) id += `-${index}`;
    ids.add(id);
    return [{ id, cityId: stop.cityId, nights: typeof stop.nights === 'number' && Number.isFinite(stop.nights) ? Math.max(0, Math.floor(stop.nights)) : 0, notes: typeof stop.notes === 'string' ? stop.notes : '',
      ...(typeof stop.highlights === 'string' ? { highlights: stop.highlights } : {}),
      ...(typeof stop.arrivalMode === 'string' ? { arrivalMode: stop.arrivalMode } : {}),
      ...(typeof stop.estimatedNightlyStayMyr === 'number' && Number.isFinite(stop.estimatedNightlyStayMyr) && stop.estimatedNightlyStayMyr >= 0 ? { estimatedNightlyStayMyr: stop.estimatedNightlyStayMyr } : {}),
      ...(Array.isArray(stop.places) ? { places: normalizeSavedTravelPlaces(stop.places) } : {}),
    }];
  }) : [];
  const estimates = raw.journeyEstimates && typeof raw.journeyEstimates === 'object' && !Array.isArray(raw.journeyEstimates)
    ? Object.fromEntries(Object.entries(raw.journeyEstimates).flatMap(([key, value]) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
      const estimate = Object.fromEntries(['durationMinutes', 'fareMyr', 'transfers'].flatMap(field => {
        const number = (value as Record<string, unknown>)[field];
        return typeof number === 'number' && Number.isFinite(number) && number >= 0
          ? [[field, field === 'fareMyr' ? number : Math.floor(number)]] : [];
      })) as JourneyEstimate;
      return Object.keys(estimate).length ? [[key, estimate]] : [];
    })) : undefined;
  return { departureAirport: text('departureAirport'), arrivalAirport: text('arrivalAirport'), exitAirport: text('exitAirport'), returnAirport: text('returnAirport'), stops,
    ...(estimates && Object.keys(estimates).length ? { journeyEstimates: estimates } : {}),
  };
}

interface Connection { from: string; to: string; service: string; kind: 'rail' | 'shinkansen' | 'bus' }
const CONNECTIONS: Connection[] = [
  { from: 'tokyo', to: 'nagoya', service: 'Tokaido Shinkansen', kind: 'shinkansen' },
  { from: 'nagoya', to: 'kyoto', service: 'Tokaido Shinkansen', kind: 'shinkansen' },
  { from: 'kyoto', to: 'osaka', service: 'JR Kyoto Line rapid service', kind: 'rail' },
  { from: 'osaka', to: 'nara', service: 'JR Yamatoji Line or Kintetsu Nara Line', kind: 'rail' },
  { from: 'kyoto', to: 'nara', service: 'JR Nara Line or Kintetsu Kyoto Line', kind: 'rail' },
  { from: 'osaka', to: 'kobe', service: 'JR, Hankyu or Hanshin trains', kind: 'rail' },
  { from: 'osaka', to: 'okayama', service: 'Sanyo Shinkansen from Shin-Osaka', kind: 'shinkansen' },
  { from: 'kobe', to: 'okayama', service: 'Sanyo Shinkansen via Shin-Kobe', kind: 'shinkansen' },
  { from: 'okayama', to: 'hiroshima', service: 'Sanyo Shinkansen', kind: 'shinkansen' },
  { from: 'hiroshima', to: 'fukuoka', service: 'Sanyo Shinkansen to / from Hakata', kind: 'shinkansen' },
  { from: 'fukuoka', to: 'kumamoto', service: 'Kyushu Shinkansen via Hakata', kind: 'shinkansen' },
  { from: 'kumamoto', to: 'kagoshima', service: 'Kyushu Shinkansen via Kagoshima-Chuo', kind: 'shinkansen' },
  { from: 'fukuoka', to: 'nagasaki', service: 'Relay Kamome + Nishi Kyushu Shinkansen; change at Takeo-Onsen', kind: 'shinkansen' },
  { from: 'tokyo', to: 'sendai', service: 'Tohoku Shinkansen', kind: 'shinkansen' },
  { from: 'tokyo', to: 'nagano', service: 'Hokuriku Shinkansen', kind: 'shinkansen' },
  { from: 'nagano', to: 'kanazawa', service: 'Hokuriku Shinkansen', kind: 'shinkansen' },
  { from: 'kanazawa', to: 'kyoto', service: 'Hokuriku Shinkansen + Thunderbird; change at Tsuruga', kind: 'shinkansen' },
  { from: 'nagoya', to: 'takayama', service: 'JR Hida limited express', kind: 'rail' },
  { from: 'takayama', to: 'kanazawa', service: 'Highway bus via Shirakawa-go; check reservations', kind: 'bus' },
  { from: 'tokyo', to: 'yokohama', service: 'JR city / regional trains', kind: 'rail' },
  { from: 'tokyo', to: 'hakone', service: 'Odakyu trains via Odawara to Hakone-Yumoto', kind: 'rail' },
  { from: 'hakone', to: 'nagoya', service: 'Local train to Odawara + Tokaido Shinkansen (check stopping services)', kind: 'shinkansen' },
  { from: 'tokyo', to: 'kawaguchiko', service: 'Fuji Excursion limited express or highway bus; reserve ahead', kind: 'rail' },
  { from: 'tokyo', to: 'nikko', service: 'Tobu limited express or JR trains via Utsunomiya', kind: 'rail' },
];

export interface JapanJourney {
  mode: string;
  kind: 'rail' | 'flight' | 'bus' | 'local';
  services: string[];
  via: string[];
  steps: { from: string; to: string; service: string }[];
}

// Choose a connection through the reference network by geographic length.
// This does not optimize fares, timetables, transfers, or the user's stop order.
export function suggestJapanJourney(from: string, to: string): JapanJourney {
  if (!Object.hasOwn(CITY_BY_ID, from) || !Object.hasOwn(CITY_BY_ID, to)) {
    return { mode: 'Check local connections', kind: 'local', services: ['Select a supported city to see connections.'], via: [], steps: [] };
  }
  if (from === to) return { mode: 'Local transport', kind: 'local', services: ['Use city rail, subway, bus or walking for your exact address.'], via: [from], steps: [] };
  if ([from, to].some(id => id === 'naha' || id === 'sapporo')) {
    return { mode: 'Domestic flight + local transfers', kind: 'flight', services: ['Compare flights between nearby airports, including connecting services. Add airport transfers, check-in and baggage time.'], via: [from, to], steps: [{ from, to, service: 'Domestic flight + airport transfers; check direct or connecting services' }] };
  }
  const distances = new Map<string, number>([[from, 0]]);
  const previous = new Map<string, { city: string; connection: Connection }>();
  const visited = new Set<string>();
  while (true) {
    const next = [...distances].filter(([id]) => !visited.has(id)).sort((a, b) => a[1] - b[1])[0];
    if (!next || next[0] === to) break;
    const [city, distance] = next;
    visited.add(city);
    for (const connection of CONNECTIONS) {
      const neighbor = connection.from === city ? connection.to : connection.to === city ? connection.from : null;
      if (!neighbor) continue;
      const a = CITY_BY_ID[city], b = CITY_BY_ID[neighbor];
      const weight = Math.hypot((a.lon - b.lon) * Math.cos(37 * Math.PI / 180), a.lat - b.lat);
      if (distance + weight < (distances.get(neighbor) ?? Infinity)) {
        distances.set(neighbor, distance + weight);
        previous.set(neighbor, { city, connection });
      }
    }
  }
  const edges: Connection[] = [];
  const via = [to];
  let current = to;
  while (current !== from) {
    const step = previous.get(current);
    if (!step) return { mode: 'Check connections', kind: 'local', services: ['Check the exact route with a journey planner.'], via: [from, to], steps: [] };
    edges.unshift(step.connection);
    via.unshift(step.city);
    current = step.city;
  }
  const hasBulletTrain = edges.some(edge => edge.kind === 'shinkansen');
  const hasBus = edges.some(edge => edge.kind === 'bus');
  return {
    mode: hasBus ? (edges.length === 1 ? 'Highway bus' : 'Rail + highway bus') : hasBulletTrain ? 'Shinkansen + rail connections' : 'Local / limited express trains',
    kind: hasBus ? 'bus' : 'rail',
    services: [...new Set(edges.map(edge => edge.service))], via,
    steps: edges.map((edge, index) => ({ from: via[index], to: via[index + 1], service: edge.service.replace('from Shin-Osaka', 'via Shin-Osaka') })),
  };
}

export function transitDirectionsUrl(from: string, to: string) {
  const query = new URLSearchParams({ api: '1', origin: from, destination: to, travelmode: 'transit' });
  return `https://www.google.com/maps/dir/?${query}`;
}

export function placeSearchGoogleMapsUrl(query: string) {
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query })}`;
}

export function fullRouteDirectionsUrl(stops: { cityId: string }[], arrivalAirport?: string, exitAirport?: string): string | null {
  const arrival = JAPAN_AIRPORTS.find(airport => airport.code === arrivalAirport);
  const exit = JAPAN_AIRPORTS.find(airport => airport.code === exitAirport);
  const points = [
    ...(arrival ? [`${arrival.name} Airport Japan`] : []),
    ...stops.flatMap(stop => Object.hasOwn(CITY_BY_ID, stop.cityId) ? [`${CITY_BY_ID[stop.cityId].name} Japan`] : []),
    ...(exit ? [`${exit.name} Airport Japan`] : []),
  ];
  const deduped = points.filter((point, index) => index === 0 || point !== points[index - 1]);
  if (deduped.length < 2) return null;
  if (deduped.length === 2) return transitDirectionsUrl(deduped[0], deduped[1]);
  return `https://www.google.com/maps/dir/${deduped.map(point => encodeURIComponent(point)).join('/')}`;
}
