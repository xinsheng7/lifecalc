import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { RefObject } from 'react';
import type * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CITY_BY_ID, JAPAN_AIRPORTS, JAPAN_CITIES } from '@/src/data/japanTravel';
import { japanPlaceName } from '@/src/data/japanPlaceNames';
import type { JapanItinerary } from '@/src/types/travel';
import type { RouteMapLine } from '@/src/components/travel/JapanRouteMap';
import { japanDayStops } from '@/src/utils/japanMapDays';

export interface StreetMapControls { focus: (target: string) => void; zoom: (delta: number) => void }
export interface StreetMapView { center: L.LatLngLiteral; zoom: number; routeKey?: string }
export interface OsmPlaceCandidate { placeId: string; name: string; subtitle: string; lat: number; lon: number; query: string }
interface Props {
  itinerary: JapanItinerary; lines: RouteMapLine[]; day: number; exploring: boolean;
  selectedStopId?: string | null; selectedJourneyId?: string; selectedExploreCityId?: string;
  previewPlace?: OsmPlaceCandidate | null;
  viewRef: RefObject<StreetMapView | null>;
  onStop: (id: string) => void; onJourney: (id: string) => void; onExplore: (id: string) => void;
  onPreviewPlace?: (place: OsmPlaceCandidate | null) => void;
  onControls: (controls: StreetMapControls | null) => void; onFailure: (message: string) => void;
}
const japanBounds: L.LatLngBoundsExpression = [[24, 122], [46, 146]];

function fitMap(map: L.Map, props: Props, target: string, leaflet: typeof import('leaflet')) {
  const city = target !== 'route' && target !== 'all' ? CITY_BY_ID[target] : undefined;
  if (city) { map.setView([city.lat, city.lon], 11, { animate: false }); return; }
  const points = target === 'all' ? [] : [...props.itinerary.stops.map(stop => CITY_BY_ID[stop.cityId]),
    ...JAPAN_AIRPORTS.filter(airport => [props.itinerary.arrivalAirport, props.itinerary.exitAirport].includes(airport.code)), ...props.lines.flatMap(line => line.points)];
  map.fitBounds(points.length ? leaflet.latLngBounds(points.map(point => [point.lat, point.lon])) : japanBounds, { padding: [38, 38], maxZoom: 11, animate: false });
}

export function StreetTravelMap(props: Props) {
  const { itinerary, lines, day, exploring, selectedStopId, selectedJourneyId, selectedExploreCityId, previewPlace, viewRef, onStop, onJourney, onExplore, onPreviewPlace, onControls } = props;
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });
  const [map, setMap] = useState<L.Map | null>(null);
  const [leaflet, setLeaflet] = useState<typeof import('leaflet') | null>(null);
  const focusedMarker = useRef<string | null>(null);
  const [query, setQuery] = useState('');
  const [remotePlaces, setRemotePlaces] = useState<OsmPlaceCandidate[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const search = query.trim().toLocaleLowerCase();
  const results = search ? JAPAN_CITIES.filter(city => `${city.name} ${city.localName} ${city.region}`.toLocaleLowerCase().includes(search)) : [];
  const routeKey = JSON.stringify([...new Set([...itinerary.stops.map(stop => CITY_BY_ID[stop.cityId]), ...JAPAN_AIRPORTS.filter(airport => [itinerary.arrivalAirport, itinerary.exitAirport].includes(airport.code)), ...lines.flatMap(line => line.points)].map(point => `${point.lat},${point.lon}`))].sort());

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    const controller = new AbortController();
    let timeoutId: number | undefined;
    const timer = window.setTimeout(async () => {
      setSearchingPlaces(true);
      timeoutId = window.setTimeout(() => controller.abort(), 4_500);
      try {
        const params = new URLSearchParams({ q: trimmed, bbox: '122,24,146,46', limit: '6', lang: 'en' });
        const response = await fetch(`https://photon.komoot.io/api/?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Search unavailable');
        const data = await response.json() as {
          features?: Array<{
            geometry?: { coordinates?: [number, number] };
            properties?: { osm_id?: number; osm_type?: string; name?: string; city?: string; state?: string; county?: string; countrycode?: string; osm_value?: string };
          }>;
        };
        if (controller.signal.aborted) return;
        const parsed: OsmPlaceCandidate[] = (data.features ?? []).flatMap(feature => {
          const coords = feature.geometry?.coordinates;
          const p = feature.properties;
          if (!coords || coords.length < 2 || !p?.name) return [];
          if (p.countrycode && p.countrycode.toUpperCase() !== 'JP') return [];
          const [lon, lat] = coords;
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
          const area = [p.city || p.county, p.state].filter(Boolean).join(', ');
          const kind = p.osm_value ? p.osm_value.replace(/_/g, ' ') : '';
          const subtitle = [kind, area || 'Japan'].filter(Boolean).join(' · ');
          const osmKey = p.osm_type && p.osm_id ? `osm:${p.osm_type}:${p.osm_id}` : `osm:pt:${lat.toFixed(5)},${lon.toFixed(5)}`;
          return [{ placeId: osmKey, name: p.name, subtitle, lat, lon, query: [p.name, area || 'Japan'].filter(Boolean).join(', ') }];
        });
        setRemotePlaces(parsed);
      } catch {
        if (!controller.signal.aborted) setRemotePlaces([]);
      } finally {
        window.clearTimeout(timeoutId);
        if (!controller.signal.aborted) setSearchingPlaces(false);
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [query]);
  const visibleRemotePlaces = search.length >= 2 ? remotePlaces : [];

  useEffect(() => {
    let active: L.Map | undefined;
    let disposed = false;
    let starting = false;
    let successes = 0, failures = 0;
    let timeout: number | undefined;
    const fail = () => { if (!disposed) latest.current.onFailure('Street map tiles are unavailable right now. Your route overview is still ready to use.'); };
    const start = async () => {
      if (!host.current || !host.current.clientWidth || !host.current.clientHeight || disposed) return;
      if (active) { active.invalidateSize({ pan: false, animate: false }); return; }
      if (starting) return;
      starting = true;
      try {
        const sdk = await import('leaflet');
        if (disposed || !host.current) return;
        active = sdk.map(host.current, { zoomControl: false, minZoom: 3, maxZoom: 19, scrollWheelZoom: true, attributionControl: true, zoomAnimation: false, fadeAnimation: false });
        active.attributionControl.setPrefix(false);
        const previous = viewRef.current;
        active.setView(previous?.center ?? { lat: 36.5, lng: 137.5 }, previous?.zoom ?? 5);
        const tiles = sdk.tileLayer(import.meta.env.VITE_TRAVEL_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19, updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 1,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
        });
        tiles.on('tileload', () => { successes++; window.clearTimeout(timeout); });
        tiles.on('tileerror', () => { failures++; });
        tiles.on('load', () => { if (!successes && failures) fail(); });
        tiles.addTo(active);
        timeout = window.setTimeout(() => { if (!successes) fail(); }, 15000);
        const remember = () => {
          if (!active || disposed) return;
          const center = active.getCenter();
          viewRef.current = { ...viewRef.current, center: { lat: center.lat, lng: center.lng }, zoom: active.getZoom() };
          if (host.current) { host.current.dataset.zoom = String(active.getZoom()); host.current.dataset.center = `${center.lat},${center.lng}`; }
        };
        active.on('moveend zoomend', remember);
        remember();
        onControls({ focus: target => { if (active) fitMap(active, latest.current, target, sdk); }, zoom: delta => { active?.setZoom(Math.max(3, Math.min(19, active.getZoom() + delta)), { animate: false }); } });
        setLeaflet(sdk);
        setMap(active);
      } catch { fail(); }
    };
    const frame = requestAnimationFrame(() => { void start(); });
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => { void start(); });
    if (host.current) observer?.observe(host.current);
    return () => { disposed = true; cancelAnimationFrame(frame); window.clearTimeout(timeout); observer?.disconnect(); onControls(null); active?.remove(); };
  }, [onControls, viewRef]);

  useEffect(() => {
    if (!map || !leaflet || viewRef.current?.routeKey === routeKey) return;
    fitMap(map, latest.current, 'route', leaflet);
    const center = map.getCenter();
    viewRef.current = { center: { lat: center.lat, lng: center.lng }, zoom: map.getZoom(), routeKey };
  }, [map, leaflet, routeKey, viewRef]);

  useEffect(() => {
    if (!map || !leaflet) return;
    const container = host.current;
    const layer = leaflet.layerGroup().addTo(map);
    const activeStops = japanDayStops(itinerary.stops, day);
    const tokens = getComputedStyle(host.current!);
    const accent = tokens.getPropertyValue('--travel-accent').trim();
    const flight = tokens.getPropertyValue('--coral').trim();
    lines.forEach(line => {
      const active = selectedJourneyId === line.id || day > 0 && line.day === day;
      const path = leaflet.polyline(line.points.map(point => [point.lat, point.lon]), { color: line.flight ? flight : accent, weight: active ? 6 : 4, opacity: day > 0 && line.day !== day ? .25 : .9, dashArray: line.flight ? '8 7' : undefined, bubblingMouseEvents: false }).addTo(layer);
      path.on('click', () => onJourney(line.id));
      const text = document.createElement('span'); text.textContent = line.label || 'Planned connection'; path.bindTooltip(text);
    });
    const pin = (lat: number, lon: number, glyph: string, title: string, action: () => void, active = false, dimmed = false, cityId?: string) => {
      const content = document.createElement('span'); content.className = `street-map-pin${active ? ' is-active' : ''}`; content.textContent = glyph;
      const marker = leaflet.marker([lat, lon], { title, alt: title, keyboard: true, opacity: dimmed ? .4 : 1, icon: leaflet.divIcon({ html: content, className: 'street-map-marker', iconSize: [44, 44], iconAnchor: [22, 22] }) }).addTo(layer);
      const label = document.createElement('span'); label.textContent = title; marker.bindTooltip(label, { direction: 'top', offset: [0, -15], className: 'street-map-label' });
      marker.on('click', action);
      const element = marker.getElement();
      if (element) {
        element.setAttribute('aria-label', title); element.setAttribute('role', 'button');
        if (cityId) element.dataset.streetCity = cityId;
        element.addEventListener('focus', () => marker.openTooltip());
        element.addEventListener('blur', () => marker.closeTooltip());
        element.addEventListener('keydown', event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); action(); } });
      }
    };
    [...new Set(itinerary.stops.map(stop => stop.cityId))].forEach(id => {
      const visits = itinerary.stops.filter(stop => stop.cityId === id);
      const visit = visits.find(stop => activeStops.some(active => active.id === stop.id)) ?? visits[0];
      const city = CITY_BY_ID[id];
      pin(city.lat, city.lon, visits.map(stop => itinerary.stops.indexOf(stop) + 1).join(','), `Preview ${japanPlaceName(id)}`, () => onStop(visit.id), visits.some(stop => stop.id === selectedStopId), day > 0 && !activeStops.some(stop => stop.cityId === id), id);
    });
    JAPAN_AIRPORTS.filter(airport => [itinerary.arrivalAirport, itinerary.exitAirport].includes(airport.code)).forEach(airport => pin(airport.lat, airport.lon, '◆', airport.code, () => map.setView([airport.lat, airport.lon], 12, { animate: false })));
    if (exploring) JAPAN_CITIES.filter(city => !itinerary.stops.some(stop => stop.cityId === city.id)).forEach(city => pin(city.lat, city.lon, '+', `Explore ${city.name}`, () => onExplore(city.id), selectedExploreCityId === city.id));
    itinerary.stops.forEach(stop => {
      const stopActive = day === 0 || activeStops.some(item => item.id === stop.id);
      (stop.places ?? []).forEach(place => {
        if (typeof place.lat !== 'number' || typeof place.lon !== 'number') return;
        pin(place.lat, place.lon, '★', place.label || place.query || 'Saved place', () => {
          onStop(stop.id);
          map.setView([place.lat!, place.lon!], Math.max(map.getZoom(), 14), { animate: false });
        }, false, !stopActive);
      });
    });
    if (previewPlace) {
      pin(previewPlace.lat, previewPlace.lon, '★', previewPlace.name, () => {
        map.setView([previewPlace.lat, previewPlace.lon], Math.max(map.getZoom(), 14), { animate: false });
      }, true, false);
    }
    if (focusedMarker.current) {
      [...(host.current?.querySelectorAll<HTMLElement>('.street-map-marker') ?? [])].find(element => element.getAttribute('aria-label') === focusedMarker.current)?.focus({ preventScroll: true });
      focusedMarker.current = null;
    }
    return () => {
      const focused = document.activeElement;
      focusedMarker.current = focused instanceof HTMLElement && container?.contains(focused) && focused.classList.contains('street-map-marker') ? focused.getAttribute('aria-label') : null;
      layer.clearLayers(); layer.remove();
    };
  }, [map, leaflet, itinerary, lines, day, exploring, selectedStopId, selectedJourneyId, selectedExploreCityId, previewPlace, onStop, onJourney, onExplore]);

  return <div className="street-travel-map">
    <div className="street-map-search-wrap">
      <Search size={14} className="street-map-search-icon" aria-hidden="true" />
      <input type="search" className="street-map-search-input" aria-label="Find a destination" value={query} placeholder="Search Japan cities, stations, sights…" onChange={event => { const next = event.currentTarget.value; setQuery(next); if (next.trim().length < 2) { setRemotePlaces([]); setSearchingPlaces(false); } }} onKeyDown={event => { if (event.key === 'Escape') { setQuery(''); setRemotePlaces([]); setSearchingPlaces(false); } }} />
    </div>
    {search ? <div className="street-map-results" aria-label="Destination search results">{results.map(city => <button type="button" className="japan-button" key={city.id} onClick={() => {
      const visit = itinerary.stops.find(stop => stop.cityId === city.id);
      if (visit) onStop(visit.id); else onExplore(city.id);
      onPreviewPlace?.(null);
      map?.setView([city.lat, city.lon], 11, { animate: false }); setQuery('');
    }}><span>{japanPlaceName(city.id)}</span><small>{city.region}{itinerary.stops.some(stop => stop.cityId === city.id) ? ' · In route' : ''}</small></button>)}{visibleRemotePlaces.map(place => <button type="button" className="japan-button" key={`${place.placeId}-${place.lat}`} onClick={() => {
      onPreviewPlace?.(place);
      map?.setView([place.lat, place.lon], 14, { animate: false });
      setQuery('');
    }}><span>{place.name}</span><small>{place.subtitle}</small></button>)}{!results.length && !visibleRemotePlaces.length ? <p className="travel-itinerary-note">{searchingPlaces ? 'Searching Japan…' : 'No match found.'}</p> : null}</div> : null}
    <div ref={host} className="street-map-host" aria-label="Map of your Japan destinations" onKeyDown={event => { if (event.key === 'Home' && event.target === event.currentTarget && map && leaflet) { event.preventDefault(); fitMap(map, latest.current, 'route', leaflet); } }} />
  </div>;
}
