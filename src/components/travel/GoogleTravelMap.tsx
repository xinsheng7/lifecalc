import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { RefObject } from 'react';
import { CITY_BY_ID, JAPAN_AIRPORTS, JAPAN_CITIES } from '@/src/data/japanTravel';
import { japanPlaceName } from '@/src/data/japanPlaceNames';
import type { ItineraryStop, JapanItinerary, SavedTravelPlace } from '@/src/types/travel';
import type { RouteMapLine } from '@/src/components/travel/JapanRouteMap';
import { googleMapsMapId, googleMapsRequest, loadGoogleMaps } from '@/src/utils/googleMaps';
import { googlePlaceUrl } from '@/src/utils/travelPlaces';
import { japanDayStops } from '@/src/utils/japanMapDays';

export interface GooglePlacePreview {
  placeId: string; name: string; address: string; position: google.maps.LatLngLiteral;
  attributions: { name: string; url: string | null }[];
}
export interface GoogleMapControls { focus: (city: string) => void; zoom: (delta: number) => void }
export interface GooglePlaceDraft { placeId: string; stopId: string; label: string; offset: string }
export interface GoogleMapSession {
  map: google.maps.Map; element: HTMLDivElement;
  maps: google.maps.MapsLibrary; markers: google.maps.MarkerLibrary;
  places: Map<string, GooglePlacePreview>;
  lastPreview?: GooglePlacePreview | null;
}
interface Props {
  itinerary: JapanItinerary; lines: RouteMapLine[]; day: number; exploring: boolean;
  selectedStopId?: string | null; selectedJourneyId?: string;
  sessionRef: RefObject<GoogleMapSession | null>; preview: GooglePlacePreview | null;
  detailsTarget: HTMLDivElement | null;
  draft: GooglePlaceDraft | null; onDraft: (draft: GooglePlaceDraft) => void;
  onPreview: (place: GooglePlacePreview | null) => void;
  onStop: (id: string) => void; onJourney: (id: string) => void; onExplore: (id: string) => void;
  onControls: (controls: GoogleMapControls | null) => void;
  onFailure: (message: string) => void;
  onSavePlace?: (stopId: string, place: SavedTravelPlace) => boolean;
}

function previewFor(place: google.maps.places.Place): GooglePlacePreview {
  if (!place.location || !place.id) throw new Error('This place has no map location. Choose another result.');
  return { placeId: place.id, name: place.displayName || 'Selected place', address: place.formattedAddress || '', position: place.location.toJSON(),
    attributions: (place.attributions ?? []).map(item => ({ name: item.provider || 'Data provider', url: item.providerURI })) };
}
const fields = ['displayName', 'formattedAddress', 'location', 'attributions'];

function PlacePlanForm({ place, stops, selectedDay, preferredStopId, onSave, draft, onDraft }: {
  place: GooglePlacePreview; stops: ItineraryStop[]; selectedDay: number; preferredStopId?: string | null;
  onSave: (stopId: string, place: SavedTravelPlace) => boolean;
  draft: GooglePlaceDraft | null; onDraft: (draft: GooglePlaceDraft) => void;
}) {
  const initialStop = stops.find(stop => stop.id === preferredStopId) ?? stops[0];
  const firstDay = 1 + stops.slice(0, stops.indexOf(initialStop)).reduce((sum, stop) => sum + stop.nights, 0);
  const currentDraft = draft?.placeId === place.placeId ? draft : { placeId: place.placeId, stopId: initialStop?.id ?? '', label: '', offset: selectedDay >= firstDay && selectedDay <= firstDay + (initialStop?.nights ?? 0) ? String(selectedDay - firstDay + 1) : '' };
  const { stopId, label, offset } = currentDraft;
  const [status, setStatus] = useState('');
  const stop = stops.find(item => item.id === stopId) ?? stops[0];
  const allocated = stops.some(item => item.nights > 0);
  const dayOffset = allocated && offset !== '' ? Number(offset) - 1 : undefined;
  const validDay = dayOffset === undefined || Number.isSafeInteger(dayOffset) && dayOffset >= 0 && dayOffset <= (stop?.nights ?? 0);
  const duplicate = stop?.places?.some(saved => saved.placeId === place.placeId && saved.dayOffset === dayOffset);
  if (!stop) return <p className="travel-itinerary-note">Add a destination to your itinerary to save this place.</p>;
  return <form className="google-place-plan" onSubmit={event => {
    event.preventDefault();
    if (!validDay || duplicate) return;
    if (onSave(stop.id, { id: `place-${crypto.randomUUID()}`, placeId: place.placeId, label: label.trim(), ...(dayOffset === undefined ? {} : { dayOffset }) })) setStatus('Place saved to your destination.');
  }}>
    <label>Save to destination<select aria-label="Save to destination" value={stop.id} onChange={event => { onDraft({ ...currentDraft, stopId: event.currentTarget.value, offset: '' }); setStatus(''); }}>{stops.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {japanPlaceName(item.cityId)}</option>)}</select></label>
    <label>Your label (optional)<input value={label} maxLength={200} placeholder="e.g. Lunch stop or hotel" onChange={event => onDraft({ ...currentDraft, label: event.currentTarget.value })} /></label>
    {allocated ? <label>Day within destination (optional)<input aria-label="Day within destination (optional)" type="number" min="1" max={stop.nights + 1} step="1" value={offset} placeholder="Unscheduled" onChange={event => { onDraft({ ...currentDraft, offset: event.currentTarget.value }); setStatus(''); }} /><small>1 is this destination’s first day. Leave blank to plan later.</small></label> : <p className="travel-itinerary-note">Saved without a day until nights are allocated.</p>}
    <button type="submit" className="japan-button japan-button-primary" disabled={!validDay || duplicate}>{duplicate ? 'Already saved for this day' : 'Save place to itinerary'}</button>
    <p role="status" className="travel-itinerary-note">{status || (!validDay ? 'Choose a day within this destination’s stay.' : '')}</p>
  </form>;
}

/** Only this adapter touches the SDK. The original SVG map remains independent. */
export function GoogleTravelMap(props: Props) {
  const { itinerary, lines, day, exploring, selectedStopId, selectedJourneyId, sessionRef, preview, onPreview, onStop, onJourney, onExplore, onControls, onSavePlace, detailsTarget, draft, onDraft } = props;
  const previewRef = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const searchHost = useRef<HTMLDivElement>(null);
  const current = useRef(props);
  useEffect(() => { current.current = props; });
  const [ready, setReady] = useState<GoogleMapSession | null>(null);
  const [searchError, setSearchError] = useState('');
  const [searchReady, setSearchReady] = useState(false);
  const [savedError, setSavedError] = useState(false);
  const [savedDetails, setSavedDetails] = useState<Record<string, GooglePlacePreview>>({});
  const savedKey = JSON.stringify([...new Set(itinerary.stops.flatMap(stop => (stop.places ?? []).map(place => place.placeId)))]);
  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | undefined;
    const fail = () => current.current.onFailure('Google Maps could not connect. Your route overview is still available.');
    window.addEventListener('lifecalc.googlemaps.error', fail);
    void (async () => {
      try {
        await loadGoogleMaps();
        if (disposed || !host.current) return;
        if (!sessionRef.current) {
          const [maps, markers] = await googleMapsRequest(Promise.all([google.maps.importLibrary('maps'), google.maps.importLibrary('marker')])) as [google.maps.MapsLibrary, google.maps.MarkerLibrary];
          if (disposed || !host.current) return;
          const element = document.createElement('div');
          element.className = 'google-travel-map-canvas';
          host.current.append(element);
          const map = new maps.Map(element, { center: { lat: 36.5, lng: 137.5 }, zoom: 5, minZoom: 3, maxZoom: 20,
            mapId: googleMapsMapId, colorScheme: document.documentElement.dataset.theme === 'dark' ? 'DARK' : 'LIGHT',
            gestureHandling: 'cooperative', mapTypeControl: false, streetViewControl: false, fullscreenControl: false, clickableIcons: false });
          sessionRef.current = { map, element, maps, markers, places: new Map() };
        }
        const active = sessionRef.current;
        host.current.append(active.element);
        const fit = (target: string) => {
          const latest = current.current;
          if (target !== 'route' && target !== 'all' && CITY_BY_ID[target]) { const city = CITY_BY_ID[target]; active.map.setCenter({ lat: city.lat, lng: city.lon }); active.map.setZoom(10); return; }
          const points = target === 'all' ? [] : [...latest.itinerary.stops.map(stop => CITY_BY_ID[stop.cityId]), ...JAPAN_AIRPORTS.filter(airport => [latest.itinerary.arrivalAirport, latest.itinerary.exitAirport].includes(airport.code)), ...latest.lines.flatMap(line => line.points)];
          if (!points.length) { active.map.fitBounds({ south: 24, west: 122, north: 46, east: 146 }, 32); return; }
          const bounds = new google.maps.LatLngBounds();
          points.forEach(point => bounds.extend({ lat: point.lat, lng: point.lon }));
          active.map.fitBounds(bounds, 48);
          if (points.every(point => point.lat === points[0].lat && point.lon === points[0].lon)) active.map.setZoom(10);
        };
        // Reuse the same billed map instance when expanding, collapsing or switching providers.
        if (!active.element.dataset.fitted) { fit('route'); active.element.dataset.fitted = 'true'; }
        observer = new ResizeObserver(() => { const center = active.map.getCenter(); google.maps.event.trigger(active.map, 'resize'); if (center) active.map.setCenter(center); });
        observer.observe(host.current);
        onControls({ focus: fit, zoom: delta => active.map.setZoom(Math.max(3, Math.min(20, (active.map.getZoom() ?? 5) + delta))) });
        setReady(active);
      } catch { if (!disposed) fail(); }
    })();
    return () => { disposed = true; observer?.disconnect(); window.removeEventListener('lifecalc.googlemaps.error', fail); onControls(null); sessionRef.current?.element.remove(); };
  }, [onControls, sessionRef]);

  useEffect(() => {
    if (!ready || !searchHost.current) return;
    let disposed = false;
    let request = 0;
    let widget: google.maps.places.PlaceAutocompleteElement | undefined;
    let boundsListener: google.maps.MapsEventListener | undefined;
    const onError = () => setSearchError('Place search is unavailable. You can still use the map and saved plans.');
    const onSelect = async (event: google.maps.places.PlacePredictionSelectEvent) => {
      const token = ++request;
      setSearchError('');
      try {
        const place = event.placePrediction.toPlace();
        await googleMapsRequest(place.fetchFields({ fields }));
        if (disposed || token !== request) return;
        const result = previewFor(place);
        ready.places.set(result.placeId, result);
        current.current.onPreview(result);
      } catch { if (!disposed && token === request) setSearchError('This place could not be loaded. Try another search.'); }
    };
    void (async () => {
      try {
        const places = await googleMapsRequest(google.maps.importLibrary('places')) as google.maps.PlacesLibrary;
        if (disposed || !searchHost.current) return;
        widget = new places.PlaceAutocompleteElement({ includedRegionCodes: ['jp'] });
        widget.setAttribute('aria-label', 'Find hotels, stations and sights in Japan');
        widget.addEventListener('gmp-select', onSelect);
        widget.addEventListener('gmp-error', onError);
        searchHost.current.append(widget);
        boundsListener = ready.map.addListener('bounds_changed', () => { if (widget) widget.locationBias = ready.map.getBounds() ?? null; });
        setSearchReady(true);
      } catch { if (!disposed) onError(); }
    })();
    return () => { disposed = true; request++; boundsListener?.remove(); widget?.removeEventListener('gmp-select', onSelect); widget?.removeEventListener('gmp-error', onError); widget?.remove(); };
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    let disposed = false;
    void (async () => {
      const ids = (JSON.parse(savedKey) as string[]).filter(id => !id.startsWith('osm:'));
      const places = await googleMapsRequest(google.maps.importLibrary('places')) as google.maps.PlacesLibrary;
      const results = await Promise.allSettled(ids.map(async id => {
        const cached = ready.places.get(id);
        if (cached) return cached;
        const place = new places.Place({ id });
        await googleMapsRequest(place.fetchFields({ fields }));
        const result = previewFor(place); ready.places.set(id, result); return result;
      }));
      if (!disposed) {
        setSavedDetails(Object.fromEntries(results.flatMap(result => result.status === 'fulfilled' ? [[result.value.placeId, result.value]] : [])));
        setSavedError(results.some(result => result.status === 'rejected'));
      }
    })().catch(() => { if (!disposed) setSavedError(true); });
    return () => { disposed = true; };
  }, [ready, savedKey]);

  useEffect(() => {
    if (!ready) return;
    const markers: google.maps.marker.AdvancedMarkerElement[] = [];
    const polylines: google.maps.Polyline[] = [];
    const listeners: google.maps.MapsEventListener[] = [];
    const colors = getComputedStyle(host.current!);
    const accent = colors.getPropertyValue('--travel-accent').trim();
    const flight = colors.getPropertyValue('--coral').trim();
    const activeStops = japanDayStops(itinerary.stops, day);
    const marker = (position: google.maps.LatLngLiteral, text: string, title: string, action: () => void, active: boolean, dimmed = false) => {
      const content = document.createElement('span'); content.className = `google-travel-marker${active ? ' is-active' : ''}`; content.textContent = text; content.style.opacity = dimmed ? '.35' : '1';
      const pin = new ready.markers.AdvancedMarkerElement({ map: ready.map, position, title, gmpClickable: true });
      pin.append(content); pin.addEventListener('gmp-click', action); markers.push(pin);
    };
    lines.forEach(line => {
      const active = selectedJourneyId === line.id || day > 0 && line.day === day;
      const path = new ready.maps.Polyline({ map: ready.map, path: line.points.map(point => ({ lat: point.lat, lng: point.lon })), strokeColor: line.flight ? flight : accent,
        strokeOpacity: day > 0 && line.day !== day ? .25 : .9, strokeWeight: active ? 5 : 3, clickable: true });
      listeners.push(path.addListener('click', () => onJourney(line.id))); polylines.push(path);
    });
    [...new Set(itinerary.stops.map(stop => stop.cityId))].forEach(id => {
      const visits = itinerary.stops.filter(stop => stop.cityId === id);
      const stop = visits.find(item => activeStops.some(active => active.id === item.id)) ?? visits[0];
      const city = CITY_BY_ID[id];
      marker({ lat: city.lat, lng: city.lon }, visits.map(visit => itinerary.stops.indexOf(visit) + 1).join(','), `Preview ${japanPlaceName(id)}`, () => onStop(stop.id), visits.some(visit => visit.id === selectedStopId), day > 0 && !activeStops.some(visit => visit.cityId === id));
    });
    JAPAN_AIRPORTS.filter(airport => [itinerary.arrivalAirport, itinerary.exitAirport].includes(airport.code)).forEach(airport => marker({ lat: airport.lat, lng: airport.lon }, '◆', airport.code, () => ready.map.panTo({ lat: airport.lat, lng: airport.lon }), false));
    if (exploring) JAPAN_CITIES.filter(city => !itinerary.stops.some(stop => stop.cityId === city.id)).forEach(city => marker({ lat: city.lat, lng: city.lon }, '+', `Explore ${city.name}`, () => onExplore(city.id), false));
    let start = 1;
    itinerary.stops.forEach(stop => {
      for (const saved of stop.places ?? []) {
        const details = savedDetails[saved.placeId];
        const scheduled = saved.dayOffset !== undefined && saved.dayOffset <= stop.nights;
        if (details && (!day || scheduled && day === start + saved.dayOffset!)) marker(details.position, '•', saved.label || details.name, () => onPreview(details), preview?.placeId === saved.placeId);
      }
      start += stop.nights;
    });
    if (preview) marker(preview.position, '★', preview.name, () => onPreview(preview), true);
    return () => { markers.forEach(pin => { pin.map = null; }); polylines.forEach(line => line.setMap(null)); listeners.forEach(listener => listener.remove()); };
  }, [ready, itinerary, lines, day, exploring, selectedStopId, selectedJourneyId, savedDetails, preview, onPreview, onStop, onJourney, onExplore]);

  useEffect(() => { if (ready && preview) { ready.map.panTo(preview.position); ready.map.setZoom(15); } }, [ready, preview]);
  useEffect(() => {
    const active = sessionRef.current;
    if (!ready || !active || active.lastPreview === preview) return;
    active.lastPreview = preview;
    if (preview) { const frame = requestAnimationFrame(() => previewRef.current?.scrollIntoView({ block: 'nearest' })); return () => cancelAnimationFrame(frame); }
  }, [preview, ready, sessionRef]);
  const savedCount = itinerary.stops.reduce((sum, stop) => sum + (stop.places?.length ?? 0), 0);
  const placeDetails = preview ? <section ref={previewRef} className="japan-map-preview google-place-preview" aria-label="Google place preview" aria-live="polite"><details open><summary><strong>{preview.name}</strong></summary><p>{preview.address}</p><a href={googlePlaceUrl(preview.placeId)} target="_blank" rel="noreferrer">Open in Google Maps ↗</a><span className="google-place-attribution">Google Maps{preview.attributions.map((item, index) => <span key={index}> · {item.url && /^https?:\/\//i.test(item.url) ? <a href={item.url} target="_blank" rel="noreferrer">{item.name}</a> : item.name}</span>)}</span>{onSavePlace ? <PlacePlanForm key={preview.placeId} place={preview} stops={itinerary.stops} selectedDay={day} preferredStopId={selectedStopId} onSave={onSavePlace} draft={draft} onDraft={onDraft} /> : null}<button type="button" className="japan-button" onClick={() => onPreview(null)}>Close place preview</button></details></section> : null;
  return <div className="google-travel-map">
    <div className="google-travel-search"><span>Find hotels, stations & sights</span><div ref={searchHost} />{!searchReady && !searchError ? <p role="status" className="travel-itinerary-note">{ready ? 'Loading place search…' : 'Connecting to Google Maps…'}</p> : null}{searchError ? <p role="status" className="travel-itinerary-note">{searchError}</p> : null}</div>
    <div ref={host} className="google-travel-map-host" aria-label="Google map of your Japan itinerary" />
    <p className="travel-itinerary-note">Connections show your planned city order, not verified rail tracks or live directions.</p>
    {detailsTarget ? createPortal(placeDetails, detailsTarget) : placeDetails}
    {savedCount ? <details className="google-saved-places"><summary>Saved places · {savedCount}</summary>{itinerary.stops.map(stop => (stop.places ?? []).map(saved => <div key={`${stop.id}-${saved.id}`}><button type="button" className="japan-button" disabled={!savedDetails[saved.placeId]} onClick={() => onPreview(savedDetails[saved.placeId])}>{saved.label || savedDetails[saved.placeId]?.name || 'Saved place'}<small>{japanPlaceName(stop.cityId)}</small></button><a href={googlePlaceUrl(saved.placeId)} target="_blank" rel="noreferrer" aria-label={`Open ${saved.label || 'saved place'} in Google Maps`}>↗</a></div>))}{savedError ? <p className="travel-itinerary-note">Some place details could not be loaded. Saved references are retained.</p> : null}</details> : null}
  </div>;
}
