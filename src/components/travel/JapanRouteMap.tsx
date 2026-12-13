import type { CSSProperties } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Compass, ExternalLink, Focus, Globe, MapPin, Maximize2, Minus, Plus, Train, X } from 'lucide-react';
import outline from '@/src/data/japanOutline.json';
import { CITY_BY_ID, JAPAN_AIRPORTS, JAPAN_CITIES } from '@/src/data/japanTravel';
import { JAPANESE_CITY_NAMES, japanPlaceName } from '@/src/data/japanPlaceNames';
import type { JapanItinerary, JourneyEstimate, SavedTravelPlace } from '@/src/types/travel';
import { GoogleTravelMap } from '@/src/components/travel/GoogleTravelMap';
import { StreetTravelMap } from '@/src/components/travel/StreetTravelMap';
import type { OsmPlaceCandidate, StreetMapControls, StreetMapView } from '@/src/components/travel/StreetTravelMap';
import type { GoogleMapControls, GoogleMapSession, GooglePlaceDraft, GooglePlacePreview } from '@/src/components/travel/GoogleTravelMap';
import { googleMapsKey } from '@/src/utils/googleMaps';
import { openModalWithScrollLock } from '@/src/utils/scrollLock';
import { japanDayStops } from '@/src/utils/japanMapDays';
import { fullRouteDirectionsUrl, placeSearchGoogleMapsUrl, suggestJapanJourney, transitDirectionsUrl } from '@/src/utils/japanItinerary';
import { ALL_JAPAN_VIEW, fitJapanRoute, layoutJapanLabels, lineInJapanView, pointInJapanView, projectJapanPoint } from '@/src/utils/japanMapLayout';
import type { MapPoint, MapView } from '@/src/utils/japanMapLayout';

export type RouteMapPoint = MapPoint;
export interface RouteMapLine { id: string; points: RouteMapPoint[]; flight: boolean; label?: string; mode?: string; services?: string[]; estimate?: JourneyEstimate; day?: number; directionsUrl?: string }
const landPaths = outline.map(ring => ring.map(([lon, lat], index) => `${index === 0 ? 'M' : 'L'}${projectJapanPoint({ lon, lat }).map(n => n.toFixed(2)).join(',')}`).join('') + 'Z');

export function JapanRouteMap({ itinerary, lines, selectedStopId, onFocusStop, onEditStop, onOpenJourney, onFocusJourney, onAddCity, onSavePlace }: {
  itinerary: JapanItinerary; lines: RouteMapLine[]; selectedStopId?: string | null;
  onFocusStop?: (id: string) => void; onEditStop?: (id: string) => void;
  onOpenJourney?: (id: string) => void; onFocusJourney?: (id: string) => void;
  onAddCity?: (cityId: string) => string | void;
  onSavePlace?: (stopId: string, place: SavedTravelPlace) => boolean;
}) {
  const [googleProvider, setGoogleProvider] = useState(false);
  const [streetProvider, setStreetProvider] = useState(true);
  const [streetControls, setStreetControls] = useState<StreetMapControls | null>(null);
  const streetView = useRef<StreetMapView | null>(null);
  const [googleIssue, setGoogleIssue] = useState('');
  const [googleControls, setGoogleControls] = useState<GoogleMapControls | null>(null);
  const [googlePreview, setGooglePreview] = useState<GooglePlacePreview | null>(null);
  const [googlePlaceDraft, setGooglePlaceDraft] = useState<GooglePlaceDraft | null>(null);
  const [googleDetailsHost, setGoogleDetailsHost] = useState<HTMLDivElement | null>(null);
  const googleSession = useRef<GoogleMapSession | null>(null);
  const uid = useId();
  const [selection, setSelection] = useState<{ type: 'stop' | 'journey' | 'city'; id: string } | null>(null);
  const [osmPreview, setOsmPreview] = useState<OsmPlaceCandidate | null>(null);
  const [osmTargetStopId, setOsmTargetStopId] = useState('');
  const [osmSaveStatus, setOsmSaveStatus] = useState('');
  const [exploring, setExploring] = useState(false);
  const [exploreRegion, setExploreRegion] = useState('All');
  const [day, setDay] = useState(0);
  const [expandedHost, setExpandedHost] = useState<HTMLDivElement | null>(null);
  const expanded = expandedHost !== null;
  const [expandedHeight, setExpandedHeight] = useState(0);
  const card = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const expandedContent = useRef<HTMLDivElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const unlock = useRef<(() => void) | undefined>(undefined);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const moved = useRef(false);
  const [focus, setFocus] = useState('route');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; panX: number; panY: number; unitX: number; unitY: number } | null>(null);
  const [mapWidth, setMapWidth] = useState(360);
  const mapRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const zoomWithWheel = (event: WheelEvent) => {
      if (!event.deltaY) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? map.clientHeight : 1);
      setZoom(current => Math.max(.65, Math.min(4, current * Math.exp(-delta * .0015))));
    };
    // A non-passive listener keeps the page still while the user zooms the map.
    map.addEventListener('wheel', zoomWithWheel, { passive: false });
    return () => map.removeEventListener('wheel', zoomWithWheel);
  }, [expanded, googleProvider, streetProvider]);
  useEffect(() => {
    if (!mapRef.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(entries => setMapWidth(Math.max(1, entries[0].contentRect.width)));
    observer.observe(mapRef.current);
    return () => observer.disconnect();
  }, [expanded, googleProvider, streetProvider]);
  useEffect(() => () => unlock.current?.(), []);
  const closeExpanded = () => {
    dialog.current?.close();
    unlock.current?.(); unlock.current = undefined;
    setExpandedHost(null);
    requestAnimationFrame(() => expandButton.current?.focus({ preventScroll: true }));
  };
  const openExpanded = () => {
    if (!dialog.current || !expandedContent.current) return;
    setExpandedHeight(card.current?.getBoundingClientRect().height ?? 0);
    unlock.current = openModalWithScrollLock(dialog.current);
    setExpandedHost(expandedContent.current);
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }));
  };
  const leaveMapFor = (action: () => void) => {
    if (expanded) { closeExpanded(); requestAnimationFrame(action); }
    else action();
  };
  const totalNights = itinerary.stops.reduce((sum, stop) => sum + stop.nights, 0);
  const selectedDay = totalNights > 0 ? Math.min(day, totalNights + 1) : 0;
  const dayStops = japanDayStops(itinerary.stops, selectedDay);
  const activeStop = selection?.type === 'stop' ? itinerary.stops.find(stop => stop.id === (selectedStopId ?? selection.id)) : undefined;
  const activeStopStartDay = activeStop ? 1 + itinerary.stops.slice(0, itinerary.stops.indexOf(activeStop)).reduce((sum, stop) => sum + stop.nights, 0) : 1;
  const activeLine = selection?.type === 'journey' ? lines.find(line => line.id === selection.id) : undefined;
  const exploreCity = selection?.type === 'city' ? JAPAN_CITIES.find(city => city.id === selection.id) : undefined;
  const selectStop = (id: string) => { setGooglePreview(null); setOsmPreview(null); setSelection({ type: 'stop', id }); onFocusStop?.(id); };
  const selectLine = (id: string) => { setGooglePreview(null); setOsmPreview(null); setSelection({ type: 'journey', id }); onFocusJourney?.(id); };
  const fullRouteUrl = fullRouteDirectionsUrl(itinerary.stops, itinerary.arrivalAirport, itinerary.exitAirport);
  const cities = itinerary.stops.map(stop => CITY_BY_ID[stop.cityId]).filter(Boolean);
  const airports = JAPAN_AIRPORTS.filter(a => a.code === itinerary.arrivalAirport || a.code === itinerary.exitAirport);
  const focusedCity = Object.hasOwn(CITY_BY_ID, focus) && cities.some(city => city.id === focus) ? CITY_BY_ID[focus] : null;
  const bounds = focus === 'all' ? ALL_JAPAN_VIEW : fitJapanRoute(focusedCity ? [focusedCity] : [...cities, ...airports, ...lines.flatMap(line => line.points)]);
  const view: MapView = [bounds[0] + bounds[2] * (1 - 1 / zoom) / 2 + pan.x, bounds[1] + bounds[3] * (1 - 1 / zoom) / 2 + pan.y, bounds[2] / zoom, bounds[3] / zoom];
  const scale = view[2] / mapWidth;
  const liveProvider = googleProvider || streetProvider;
  const liveControls = googleProvider ? googleControls : streetControls;
  const chooseFocus = (next: string) => { setFocus(next); setZoom(1); setPan({ x: 0, y: 0 }); if (liveProvider) liveControls?.focus(next); };
  const markers = [...new Set(cities.map(c => c.id))].map(id => ({ ...CITY_BY_ID[id], localName: JAPANESE_CITY_NAMES[id], number: itinerary.stops.flatMap((stop, index) => stop.cityId === id ? [index + 1] : []).join(',') }));
  const labels = layoutJapanLabels(markers, view, mapWidth, airports);
  const availableCities = JAPAN_CITIES.filter(city => !cities.some(stop => stop.id === city.id));
  const exploreRegions = ['All', ...new Set(availableCities.map(city => city.region))];
  const filteredExploreCities = availableCities.filter(city => exploreRegion === 'All' || city.region === exploreRegion);
  const visibleAirports = airports.filter(airport => pointInJapanView(airport, view));
  const visibleLines = lines.filter(line => lineInJapanView(line.points, view));
  const clearPreview = () => { setSelection(null); setOsmPreview(null); setGooglePreview(null); };
  const workspace = <div className={`japan-map-workspace${expanded ? ' is-expanded' : ''}`}>
    <div className="japan-map-main">
    <div className="japan-map-topbar">
      <div className="japan-map-providers" role="group" aria-label="Map provider">
        <button type="button" className="japan-button" aria-pressed={streetProvider} onClick={() => { setStreetProvider(true); setGoogleProvider(false); setGooglePreview(null); setGoogleIssue(''); }}>Map</button>
        <button type="button" className="japan-button" aria-pressed={!liveProvider} onClick={() => { setStreetProvider(false); setGoogleProvider(false); setGooglePreview(null); setGoogleIssue(''); }}>Overview</button>
        {googleMapsKey ? <button type="button" className="japan-button" aria-pressed={googleProvider} onClick={() => {
          setGoogleIssue(''); setStreetProvider(false); setGoogleProvider(true);
        }}>Google</button> : null}
      </div>
      <div className="japan-map-toolbar-group" role="group" aria-label="Map view">
        <button type="button" className="japan-map-view-btn" onClick={() => chooseFocus('route')} aria-pressed={focus === 'route'}><Focus size={13} aria-hidden="true" /><span>Fit</span></button>
        <button type="button" className="japan-map-view-btn" onClick={() => chooseFocus('all')} aria-pressed={focus === 'all'}><Globe size={13} aria-hidden="true" /><span>All Japan</span></button>
        <button type="button" className="japan-map-view-btn japan-map-explore-btn" aria-pressed={exploring} onClick={() => { setExploring(value => !value); if (!exploring) chooseFocus('all'); else if (selection?.type === 'city') setSelection(null); }}><Compass size={13} aria-hidden="true" /><span>Explore</span></button>
      </div>
      <div className="japan-map-topbar-right">
        <div className="japan-map-zoom-group" role="group" aria-label="Map zoom">
          <button type="button" aria-label="Zoom out on Japan map" disabled={liveProvider ? !liveControls : zoom <= .65} onClick={() => liveProvider ? liveControls?.zoom(-1) : setZoom(z => Math.max(.65, z / 1.5))}><Minus size={13} aria-hidden="true" /></button>
          <button type="button" aria-label="Zoom in on Japan map" disabled={liveProvider ? !liveControls : zoom >= 4} onClick={() => liveProvider ? liveControls?.zoom(1) : setZoom(z => Math.min(4, z * 1.5))}><Plus size={13} aria-hidden="true" /></button>
        </div>
        {!expanded ? <button ref={expandButton} type="button" className="japan-button japan-map-expand-btn" aria-label="Expand map" aria-haspopup="dialog" onClick={openExpanded}><Maximize2 size={13} aria-hidden="true" /></button> : null}
      </div>
    </div>
    {googleIssue ? <p role="status" className="travel-itinerary-note">{googleIssue}</p> : null}
    {exploring ? <div className="japan-map-explore">
      {availableCities.length ? <>
        <div className="japan-region-pills" role="group" aria-label="Filter map cities by region">{exploreRegions.map(region => <button type="button" key={region} className="japan-region-pill" aria-pressed={exploreRegion === region} onClick={() => setExploreRegion(region)}>{region}</button>)}</div>
        <div className="japan-explore-chips">{filteredExploreCities.map(city => <button type="button" key={city.id} className="preset-chip" aria-pressed={exploreCity?.id === city.id} onClick={() => { setSelection({ type: 'city', id: city.id }); if (liveProvider) liveControls?.focus(city.id); }}><span>{japanPlaceName(city.id)}</span></button>)}</div>
      </> : <p className="travel-itinerary-note">All supported cities are already in your route.</p>}
    </div> : null}
    {googleProvider ? <GoogleTravelMap itinerary={itinerary} lines={lines} day={selectedDay} exploring={exploring} selectedStopId={selectedStopId} selectedJourneyId={activeLine?.id} sessionRef={googleSession} preview={googlePreview} detailsTarget={expanded ? googleDetailsHost : null} draft={googlePlaceDraft} onDraft={setGooglePlaceDraft}
      onPreview={place => { setGooglePreview(place); if (place) setSelection(null); }} onStop={selectStop} onJourney={selectLine} onExplore={id => { setGooglePreview(null); setSelection({ type: 'city', id }); }} onControls={setGoogleControls}
      onFailure={message => { setGoogleProvider(false); setGooglePreview(null); setGoogleIssue(message); }} onSavePlace={onSavePlace} /> : streetProvider ? <StreetTravelMap itinerary={itinerary} lines={lines} day={selectedDay} exploring={exploring} selectedStopId={selectedStopId} selectedJourneyId={activeLine?.id} selectedExploreCityId={exploreCity?.id} previewPlace={osmPreview} viewRef={streetView} onStop={selectStop} onJourney={selectLine} onExplore={id => { setOsmPreview(null); setSelection({ type: 'city', id }); }} onPreviewPlace={place => { setOsmPreview(place); setOsmSaveStatus(''); if (place) { setSelection(null); setOsmTargetStopId(selectedStopId ?? itinerary.stops[0]?.id ?? ''); } }} onControls={setStreetControls} onFailure={message => { setStreetProvider(false); setGoogleIssue(message); }} /> : <svg ref={mapRef} className={`japan-route-map${dragging ? ' is-dragging' : ''}`} viewBox={view.join(' ')} role="group" tabIndex={0} aria-describedby={`${uid}-help`}
      onPointerDown={event => {
        if (event.button !== 0) return;
        if (pointers.current.size === 0) moved.current = false;
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (pointers.current.size === 2) {
          const [a, b] = [...pointers.current.values()];
          pinch.current = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), zoom };
          drag.current = null; moved.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          return;
        }
        const rect = event.currentTarget.getBoundingClientRect();
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y, unitX: view[2] / rect.width, unitY: view[3] / rect.height };
        if (!(event.target as Element).closest('[data-map-action]')) event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
      }}
      onPointerMove={event => {
        if (!pointers.current.has(event.pointerId)) return;
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (pointers.current.size >= 2 && pinch.current) {
          const [a, b] = [...pointers.current.values()];
          setZoom(Math.max(.65, Math.min(4, pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.distance)));
          return;
        }
        const start = drag.current;
        if (start && start.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) { moved.current = true; event.currentTarget.setPointerCapture(event.pointerId); setPan({ x: start.panX - (event.clientX - start.x) * start.unitX, y: start.panY - (event.clientY - start.y) * start.unitY }); }
      }}
      onPointerUp={event => { pointers.current.delete(event.pointerId); pinch.current = null; drag.current = null; setDragging(false); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
      onPointerCancel={event => { pointers.current.delete(event.pointerId); pinch.current = null; drag.current = null; setDragging(false); }}
      onLostPointerCapture={event => { pointers.current.delete(event.pointerId); drag.current = null; setDragging(false); }}
      onClickCapture={event => { if (moved.current) { event.stopPropagation(); moved.current = false; } }}
      onKeyDown={event => {
        if (event.target !== event.currentTarget) return;
        const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (direction) { event.preventDefault(); setPan(p => ({ x: p.x + direction[0] * view[2] * .15, y: p.y + direction[1] * view[3] * .15 })); }
        else if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom(z => Math.min(4, z * 1.5)); }
        else if (event.key === '-') { event.preventDefault(); setZoom(z => Math.max(.65, z / 1.5)); }
        else if (event.key === 'Home') { event.preventDefault(); chooseFocus('route'); }
      }}
      aria-label={`Japan route map. ${cities.length ? itinerary.stops.map((stop, index) => `${index + 1}: ${japanPlaceName(stop.cityId)}`).join(' → ') : 'Add cities to highlight your route.'}${airports.length ? ` Airports: ${airports.map(a => a.code).join(', ')}.` : ''}`}>
      <rect x={view[0]} y={view[1]} width={view[2]} height={view[3]} className="japan-map-water" />
      <g className="japan-map-land">{landPaths.map((d, i) => <path key={i} d={d} strokeWidth={scale * .8} />)}</g>
      {lines.map(line => <g key={line.id} data-map-action="journey" role="button" tabIndex={0} aria-label={`Preview journey ${line.label ?? line.id}`} aria-pressed={activeLine?.id === line.id} data-active={activeLine?.id === line.id || (selectedDay > 0 && line.day === selectedDay) || undefined} data-dimmed={selectedDay > 0 && line.day !== selectedDay || undefined} onClick={() => selectLine(line.id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); moved.current = false; selectLine(line.id); } }}>
        <polyline data-route-leg={line.id} points={line.points.map(point => projectJapanPoint(point).join(',')).join(' ')} fill="none" className={line.flight ? 'japan-map-line japan-map-flight' : 'japan-map-line'} strokeWidth={scale * (activeLine?.id === line.id || selectedDay > 0 && line.day === selectedDay ? 5 : 2.5)} strokeDasharray={line.flight ? `${scale * 6} ${scale * 5}` : undefined} />
        <polyline className="japan-map-hit-line" points={line.points.map(point => projectJapanPoint(point).join(',')).join(' ')} fill="none" stroke="transparent" strokeWidth={scale * 18} />
      </g>)}
      {exploring ? availableCities.filter(city => pointInJapanView(city, view)).map(city => { const [x, y] = projectJapanPoint(city); const isSelectedExplore = exploreCity?.id === city.id; return <g key={city.id} transform={`translate(${x} ${y})`} data-map-action="explore" role="button" tabIndex={0} aria-label={`Explore ${city.name}`} aria-pressed={isSelectedExplore} onClick={() => setSelection({ type: 'city', id: city.id })} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelection({ type: 'city', id: city.id }); } }}><title>{japanPlaceName(city.id)}</title><circle r={scale * 22} fill="transparent" />{isSelectedExplore ? <circle r={scale * 13} fill="none" className="japan-map-selection-ring" strokeWidth={scale * 2} /> : null}<circle r={scale * 8} className="japan-map-explore-dot" strokeWidth={scale * 2} /><text textAnchor="middle" dominantBaseline="central" fontSize={scale * 11} className="japan-map-explore-plus">+</text></g>; }) : null}
      {visibleAirports.map(airport => {
        const [x, y] = projectJapanPoint(airport);
        return <g key={airport.code} transform={`translate(${x} ${y})`}>
          <path d={`M0,${-scale * 7} L${scale * 7},0 L0,${scale * 7} L${-scale * 7},0 Z`} className="japan-map-airport" strokeWidth={scale * 2} />
          <text x={scale * 10} y={-scale * 9} fontSize={scale * 11} className="japan-map-airport-label" paintOrder="stroke" strokeWidth={scale * 4}>{airport.code}</text>
        </g>;
      })}
      {markers.filter(marker => pointInJapanView(marker, view)).map(marker => {
        const [x, y] = projectJapanPoint(marker);
        const matchingStop = itinerary.stops.find(stop => stop.cityId === marker.id && dayStops.some(active => active.id === stop.id)) ?? itinerary.stops.find(stop => stop.cityId === marker.id)!;
        const highlighted = itinerary.stops.some(stop => stop.cityId === marker.id && stop.id === selectedStopId) || selectedDay > 0 && dayStops.some(stop => stop.cityId === marker.id);
        return <g key={marker.id} transform={`translate(${x} ${y})`} data-map-marker={marker.id} data-map-action="stop" data-active={highlighted || undefined} data-dimmed={selectedDay > 0 && !dayStops.some(stop => stop.cityId === marker.id) || undefined} role="button" tabIndex={0} aria-label={`Preview ${marker.name}, stop ${marker.number}`} aria-pressed={activeStop?.cityId === marker.id} onClick={() => selectStop(matchingStop.id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectStop(matchingStop.id); } }}>
          <title>{marker.number}: {japanPlaceName(marker.id)}</title>
          <circle r={scale * 22} fill="transparent" />
          {highlighted ? <circle r={scale * 15} fill="none" className="japan-map-selection-ring" strokeWidth={scale * 2} /> : null}
          <circle r={scale * 11} className="japan-map-city" strokeWidth={scale * 2} />
          <text textAnchor="middle" dominantBaseline="central" fontSize={scale * (marker.number.length > 2 ? 8 : 11)} className="japan-map-number">{marker.number}</text>
        </g>;
      })}
      {labels.map(label => {
        const marker = markers.find(item => item.id === label.id)!;
        return <g key={label.id} data-map-label={label.id}>
          <line x1={view[0] + label.pointX * scale} y1={view[1] + label.pointY * scale} x2={view[0] + (label.x + label.width / 2) * scale} y2={view[1] + (label.y + label.height / 2) * scale} className="japan-map-leader" strokeWidth={scale} />
          <rect x={view[0] + label.x * scale} y={view[1] + label.y * scale} width={label.width * scale} height={label.height * scale} rx={scale * 4} className="japan-map-label-box" />
          <text x={view[0] + (label.x + 6) * scale} y={view[1] + (label.y + 13) * scale} fontSize={scale * 11} className="japan-map-place-label">{marker.number} {marker.name}<tspan x={view[0] + (label.x + 6) * scale} dy={scale * 13} fontSize={scale * 10} lang="ja">{marker.localName}</tspan></text>
        </g>;
      })}
    </svg>}
    <div className="japan-map-bottom-bar">
      {totalNights > 0 ? <div className="japan-map-days-inline" style={{ '--day-progress': `${(selectedDay / (totalNights + 1)) * 100}%` } as CSSProperties}><label htmlFor={`${uid}-day`} data-active={selectedDay > 0 || undefined}>{selectedDay ? `Day ${selectedDay}` : 'All days'}</label><input id={`${uid}-day`} type="range" min="0" max={totalNights + 1} value={selectedDay} aria-label="Trip day" aria-valuetext={selectedDay ? `Day ${selectedDay}: ${dayStops.map(stop => CITY_BY_ID[stop.cityId].name).join(', ')}` : 'All days'} onChange={event => { setDay(Number(event.currentTarget.value)); chooseFocus('route'); }} /></div> : <div className="japan-map-key" aria-label="Visible map features">{visibleLines.some(line => !line.flight) ? <span><i /> Rail</span> : null}{visibleLines.some(line => line.flight) ? <span><i className="flight" /> Flight</span> : null}{visibleAirports.length > 0 ? <span>◆ Airport</span> : null}</div>}
      {fullRouteUrl ? <a className="japan-full-route-link" href={fullRouteUrl} target="_blank" rel="noreferrer"><span>Full route in Google Maps</span><ExternalLink size={12} aria-hidden="true" /></a> : null}
    </div>
    {googleProvider ? <div className="google-map-policies"><a href="/google-maps-privacy.html" target="_blank" rel="noreferrer">Maps privacy</a><a href="/google-maps-terms.html" target="_blank" rel="noreferrer">Maps terms</a></div> : null}
    </div>
    <div className="japan-map-side">
      <div ref={setGoogleDetailsHost} />
      {activeStop ? <section className="japan-map-preview" aria-label="Destination preview" aria-live="polite"><div className="japan-map-preview-head"><MapPin size={14} aria-hidden="true" /><strong>{japanPlaceName(activeStop.cityId)}</strong><span className="japan-chip-region">{CITY_BY_ID[activeStop.cityId].region}</span><button type="button" className="japan-preview-close" aria-label="Close preview" onClick={clearPreview}><X size={14} aria-hidden="true" /></button></div><p className="japan-map-preview-meta">{activeStop.nights} {activeStop.nights === 1 ? 'night' : 'nights'}{totalNights > 0 ? ` · Day ${activeStopStartDay}${activeStop.nights ? `–${activeStopStartDay + activeStop.nights}` : ''}` : ''}</p>{activeStop.highlights?.trim() ? <p>{activeStop.highlights}</p> : null}{activeStop.notes.trim() ? <p className="japan-map-preview-notes">{activeStop.notes}</p> : null}<div className="japan-preview-actions">{onEditStop ? <button type="button" className="japan-button" onClick={() => leaveMapFor(() => onEditStop(activeStop.id))}>Edit stop</button> : null}<a className="japan-button japan-preview-link" href={placeSearchGoogleMapsUrl(`${CITY_BY_ID[activeStop.cityId].name} Japan`)} target="_blank" rel="noreferrer"><span>Google Maps</span><ExternalLink size={12} aria-hidden="true" /></a></div></section> : null}
      {activeLine ? <section className="japan-map-preview" aria-label="Journey preview"><div className="japan-map-preview-head"><Train size={14} aria-hidden="true" /><strong>{activeLine.label}</strong><button type="button" className="japan-preview-close" aria-label="Close preview" onClick={clearPreview}><X size={14} aria-hidden="true" /></button></div><p className="japan-map-preview-meta">{activeLine.mode}{activeLine.services?.length ? ` · ${activeLine.services.join(' · ')}` : ''}</p><div className="japan-preview-actions">{onOpenJourney ? <button type="button" className="japan-button" onClick={() => leaveMapFor(() => onOpenJourney(activeLine.id))}>Edit estimate</button> : null}{activeLine.directionsUrl ? <a className="japan-button japan-preview-link" href={activeLine.directionsUrl} target="_blank" rel="noreferrer"><span>{activeLine.flight ? 'Compare flights' : 'Google Maps transit'}</span><ExternalLink size={12} aria-hidden="true" /></a> : null}</div></section> : null}
      {osmPreview ? <section className="japan-map-preview" aria-label="Place preview" aria-live="polite"><div className="japan-map-preview-head"><MapPin size={14} aria-hidden="true" /><strong>{osmPreview.name}</strong><button type="button" className="japan-preview-close" aria-label="Close preview" onClick={clearPreview}><X size={14} aria-hidden="true" /></button></div><p className="japan-map-preview-meta">{osmPreview.subtitle}</p>{itinerary.stops.length && onSavePlace ? <div className="japan-osm-save-row"><select aria-label="Save place to stop" value={osmTargetStopId || itinerary.stops[0].id} onChange={event => { setOsmTargetStopId(event.currentTarget.value); setOsmSaveStatus(''); }}>{itinerary.stops.map((stop, index) => <option key={stop.id} value={stop.id}>{index + 1}. {japanPlaceName(stop.cityId)}</option>)}</select><button type="button" className="japan-button japan-button-primary" onClick={() => { const targetId = osmTargetStopId || itinerary.stops[0]?.id; if (!targetId) return; const saved = onSavePlace(targetId, { id: `place-${crypto.randomUUID()}`, placeId: osmPreview.placeId, label: osmPreview.name, lat: osmPreview.lat, lon: osmPreview.lon, query: osmPreview.query }); setOsmSaveStatus(saved ? 'Saved to stop.' : 'Already saved.'); }}>Save pin</button></div> : <p className="travel-itinerary-note">Add a stop first to save this pin.</p>}{osmSaveStatus ? <p role="status" className="travel-itinerary-note">{osmSaveStatus}</p> : null}<div className="japan-preview-actions"><a className="japan-button japan-preview-link" href={placeSearchGoogleMapsUrl(osmPreview.query)} target="_blank" rel="noreferrer"><span>Google Maps</span><ExternalLink size={12} aria-hidden="true" /></a>{itinerary.stops.length ? <a className="japan-button japan-preview-link" href={transitDirectionsUrl(`${CITY_BY_ID[(itinerary.stops.find(s => s.id === (osmTargetStopId || itinerary.stops[0].id)) ?? itinerary.stops[0]).cityId].name} Japan`, osmPreview.query)} target="_blank" rel="noreferrer"><span>Transit route</span><ExternalLink size={12} aria-hidden="true" /></a> : null}</div></section> : null}
      {exploreCity ? <section className="japan-map-preview" aria-label="City preview"><div className="japan-map-preview-head"><Compass size={14} aria-hidden="true" /><strong>{japanPlaceName(exploreCity.id)}</strong><span className="japan-chip-region">{exploreCity.region}</span><button type="button" className="japan-preview-close" aria-label="Close preview" onClick={clearPreview}><X size={14} aria-hidden="true" /></button></div><div className="japan-preview-actions">{onAddCity ? <button type="button" className="japan-button japan-button-primary" disabled={!availableCities.some(city => city.id === exploreCity.id)} onClick={() => { const id = onAddCity(exploreCity.id); if (id) selectStop(id); }}>+ Add to route</button> : null}<a className="japan-button japan-preview-link" href={placeSearchGoogleMapsUrl(`${exploreCity.name} Japan`)} target="_blank" rel="noreferrer"><span>Google Maps</span><ExternalLink size={12} aria-hidden="true" /></a></div></section> : null}
      {expanded ? <>
        <h3>Your itinerary</h3>
        <div className="japan-map-stops" aria-label="Focus a stop on the map">{itinerary.stops.map((stop, index) => <button type="button" key={stop.id} onClick={() => { chooseFocus(stop.cityId); selectStop(stop.id); }} aria-label={`Focus stop ${index + 1}, ${CITY_BY_ID[stop.cityId].name}, on map`} aria-pressed={selectedStopId ? selectedStopId === stop.id : activeStop?.id === stop.id}><span>{index + 1}</span>{japanPlaceName(stop.cityId)}{stop.nights > 0 ? <small>{stop.nights}n</small> : null}</button>)}</div>
      </> : null}
    </div>
  </div>;
  return <section ref={card} className="card japan-map-card" aria-label="Japan route map workspace" style={expanded ? { minHeight: expandedHeight } : undefined}>
    {!expanded ? workspace : createPortal(workspace, expandedHost)}
    <dialog ref={dialog} className="japan-expanded-map" aria-label="Expanded Japan route map" onCancel={event => { event.preventDefault(); closeExpanded(); }} onClose={() => { unlock.current?.(); unlock.current = undefined; setExpandedHost(null); }}><header className="japan-expanded-map-header"><strong>Explore your Japan trip</strong><button type="button" className="japan-button" onClick={closeExpanded}>Close map</button></header><div ref={expandedContent} /></dialog>
  </section>;
}

export function cityRoutePoints(from: string, to: string): RouteMapPoint[] {
  return suggestJapanJourney(from, to).via.map(id => CITY_BY_ID[id]);
}
