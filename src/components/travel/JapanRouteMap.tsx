import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import outline from '@/src/data/japanOutline.json';
import { CITY_BY_ID, JAPAN_AIRPORTS, JAPAN_CITIES } from '@/src/data/japanTravel';
import { JAPANESE_CITY_NAMES, japanPlaceName } from '@/src/data/japanPlaceNames';
import type { JapanItinerary, JourneyEstimate } from '@/src/types/travel';
import { formatCurrency } from '@/src/utils/formatters';
import { openModalWithScrollLock } from '@/src/utils/scrollLock';
import { japanDayStops } from '@/src/utils/japanMapDays';
import { suggestJapanJourney } from '@/src/utils/japanItinerary';
import { ALL_JAPAN_VIEW, fitJapanRoute, layoutJapanLabels, lineInJapanView, pointInJapanView, projectJapanPoint } from '@/src/utils/japanMapLayout';
import type { MapPoint, MapView } from '@/src/utils/japanMapLayout';

export type RouteMapPoint = MapPoint;
export interface RouteMapLine { id: string; points: RouteMapPoint[]; flight: boolean; label?: string; mode?: string; services?: string[]; estimate?: JourneyEstimate; day?: number }
const landPaths = outline.map(ring => ring.map(([lon, lat], index) => `${index === 0 ? 'M' : 'L'}${projectJapanPoint({ lon, lat }).map(n => n.toFixed(2)).join(',')}`).join('') + 'Z');

export function JapanRouteMap({ itinerary, lines, selectedStopId, onFocusStop, onEditStop, onOpenJourney, onFocusJourney, onAddCity }: {
  itinerary: JapanItinerary; lines: RouteMapLine[]; selectedStopId?: string | null;
  onFocusStop?: (id: string) => void; onEditStop?: (id: string) => void;
  onOpenJourney?: (id: string) => void; onFocusJourney?: (id: string) => void;
  onAddCity?: (cityId: string) => string | void;
}) {
  const uid = useId();
  const [selection, setSelection] = useState<{ type: 'stop' | 'journey' | 'city'; id: string } | null>(null);
  const [exploring, setExploring] = useState(false);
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
  }, [expanded]);
  useEffect(() => {
    if (!mapRef.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(entries => setMapWidth(Math.max(1, entries[0].contentRect.width)));
    observer.observe(mapRef.current);
    return () => observer.disconnect();
  }, [expanded]);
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
  const selectStop = (id: string) => { setSelection({ type: 'stop', id }); onFocusStop?.(id); };
  const selectLine = (id: string) => { setSelection({ type: 'journey', id }); onFocusJourney?.(id); };
  const cities = itinerary.stops.map(stop => CITY_BY_ID[stop.cityId]).filter(Boolean);
  const airports = JAPAN_AIRPORTS.filter(a => a.code === itinerary.arrivalAirport || a.code === itinerary.exitAirport);
  const focusedCity = Object.hasOwn(CITY_BY_ID, focus) && cities.some(city => city.id === focus) ? CITY_BY_ID[focus] : null;
  const bounds = focus === 'all' ? ALL_JAPAN_VIEW : fitJapanRoute(focusedCity ? [focusedCity] : [...cities, ...airports, ...lines.flatMap(line => line.points)]);
  const view: MapView = [bounds[0] + bounds[2] * (1 - 1 / zoom) / 2 + pan.x, bounds[1] + bounds[3] * (1 - 1 / zoom) / 2 + pan.y, bounds[2] / zoom, bounds[3] / zoom];
  const scale = view[2] / mapWidth;
  const chooseFocus = (next: string) => { setFocus(next); setZoom(1); setPan({ x: 0, y: 0 }); };
  const markers = [...new Set(cities.map(c => c.id))].map(id => ({ ...CITY_BY_ID[id], localName: JAPANESE_CITY_NAMES[id], number: itinerary.stops.flatMap((stop, index) => stop.cityId === id ? [index + 1] : []).join(',') }));
  const labels = layoutJapanLabels(markers, view, mapWidth, airports);
  const availableCities = JAPAN_CITIES.filter(city => !cities.some(stop => stop.id === city.id));
  const visibleAirports = airports.filter(airport => pointInJapanView(airport, view));
  const visibleLines = lines.filter(line => lineInJapanView(line.points, view));
  const workspace = <div className={`japan-map-workspace${expanded ? ' is-expanded' : ''}`}>
    <div className="japan-map-main">
    <div className="card-header"><div><p className="eyebrow">Your Japan, connected</p><h2 id={`${uid}-title`}>Route map</h2></div><div className="japan-planner-meta"><span className="travel-panel-note">North ↑</span><InfoTooltip label="About the route map" explanation="Tap a city or connection to preview it. Drag to move, pinch or scroll to zoom. Arrow keys move the focused map; Home or Fit route resets it. Lines are schematic reference connections, not exact tracks or flight paths." /></div></div>
    <div className="japan-map-toolbar" role="group" aria-label="Map view">
      <button type="button" onClick={() => chooseFocus('route')} aria-pressed={focus === 'route'}>Fit route</button>
      <button type="button" onClick={() => chooseFocus('all')} aria-pressed={focus === 'all'}>All Japan</button>
      <button type="button" aria-label="Zoom in on Japan map" disabled={zoom >= 4} onClick={() => setZoom(z => Math.min(4, z * 1.5))}>+</button>
      <button type="button" aria-label="Zoom out on Japan map" disabled={zoom <= .65} onClick={() => setZoom(z => Math.max(.65, z / 1.5))}>−</button>
      <button type="button" aria-pressed={exploring} onClick={() => { setExploring(value => !value); if (!exploring) chooseFocus('all'); else if (selection?.type === 'city') setSelection(null); }}>Explore cities</button>
      {!expanded ? <button ref={expandButton} type="button" aria-haspopup="dialog" onClick={openExpanded}>Expand map</button> : null}
    </div>
    {exploring ? <div className="japan-map-explore"><label htmlFor={`${uid}-explore`}>Explore available cities</label><select id={`${uid}-explore`} value={exploreCity?.id ?? ''} onChange={event => { if (event.currentTarget.value) { setSelection({ type: 'city', id: event.currentTarget.value }); chooseFocus('all'); } }}><option value="">Choose a city to preview</option>{availableCities.map(city => <option key={city.id} value={city.id}>{japanPlaceName(city.id)} · {city.region}</option>)}</select>{!availableCities.length ? <p>All supported cities are already in your route.</p> : null}</div> : null}
    <svg ref={mapRef} className={`japan-route-map${dragging ? ' is-dragging' : ''}`} viewBox={view.join(' ')} role="group" tabIndex={0} aria-describedby={`${uid}-help`}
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
      {exploring ? availableCities.filter(city => pointInJapanView(city, view)).map(city => { const [x, y] = projectJapanPoint(city); return <g key={city.id} transform={`translate(${x} ${y})`} data-map-action="explore" role="button" tabIndex={0} aria-label={`Explore ${city.name}`} aria-pressed={exploreCity?.id === city.id} onClick={() => setSelection({ type: 'city', id: city.id })} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelection({ type: 'city', id: city.id }); } }}><title>{japanPlaceName(city.id)}</title><circle r={scale * 22} fill="transparent" /><circle r={scale * 8} className="japan-map-explore-dot" strokeWidth={scale * 2} /><text textAnchor="middle" dominantBaseline="central" fontSize={scale * 11} className="japan-map-explore-plus">+</text></g>; }) : null}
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
    </svg>
    <p id={`${uid}-help`} className="travel-itinerary-note">Tap cities or lines · Drag to move · Pinch or scroll to zoom</p>
    <div className="japan-map-key" aria-label="Visible map features">
      {visibleLines.some(line => !line.flight) ? <span><i /> Suggested connection</span> : null}
      {visibleLines.some(line => line.flight) ? <span><i className="flight" /> Flight connection</span> : null}
      {visibleAirports.length > 0 ? <span>◆ Airport</span> : null}
    </div>
    {totalNights > 0 ? <div className="japan-map-days"><label htmlFor={`${uid}-day`}>{selectedDay ? `Day ${selectedDay} of ${totalNights + 1}` : 'All days'}</label><input id={`${uid}-day`} type="range" min="0" max={totalNights + 1} value={selectedDay} aria-label="Trip day" aria-valuetext={selectedDay ? `Day ${selectedDay}: ${dayStops.map(stop => CITY_BY_ID[stop.cityId].name).join(', ')}` : 'All days'} onChange={event => { setDay(Number(event.currentTarget.value)); chooseFocus('route'); }} /><p className="travel-itinerary-note" aria-live="polite">{selectedDay ? dayStops.map(stop => `${japanPlaceName(stop.cityId)}${stop.nights === 0 ? ' (day visit)' : ''}`).join(' → ') : 'Slide to highlight a day. Days follow your allocated nights.'}</p></div> : <p className="travel-itinerary-note">Allocate nights to explore your trip day by day.</p>}
    {!cities.length ? <p className="travel-itinerary-note">Add a stop to highlight your route.</p> : null}
    <a className="japan-map-attribution" href="https://www.naturalearthdata.com/about/terms-of-use/" target="_blank" rel="noreferrer">Map outline: Natural Earth · public domain</a>
    </div>
    <div className="japan-map-side">
      {activeStop ? <section className="japan-map-preview" aria-label="Destination preview" aria-live="polite"><strong>{japanPlaceName(activeStop.cityId)}</strong><p>{activeStop.nights} {activeStop.nights === 1 ? 'night' : 'nights'} · {totalNights > 0 ? `Day ${activeStopStartDay}${activeStop.nights ? ` – ${activeStopStartDay + activeStop.nights}` : ' · day visit'}` : 'Dates not allocated'}</p><p>{activeStop.highlights?.trim() || 'No sights added yet.'}</p>{onEditStop ? <button type="button" className="japan-button" onClick={() => leaveMapFor(() => onEditStop(activeStop.id))}>Edit destination</button> : null}</section> : null}
      {activeLine ? <section className="japan-map-preview" aria-label="Journey preview"><strong>{activeLine.label}</strong><p>{activeLine.mode}</p>{activeLine.services?.length ? <p>{activeLine.services.join(' · ')}</p> : null}<dl><div><dt>Duration</dt><dd>{activeLine.estimate?.durationMinutes === undefined ? 'Not set' : `${activeLine.estimate.durationMinutes} min`}</dd></div><div><dt>Fare / person</dt><dd>{activeLine.estimate?.fareMyr === undefined ? 'Not set' : formatCurrency(activeLine.estimate.fareMyr)}</dd></div><div><dt>Transfers</dt><dd>{activeLine.estimate?.transfers === undefined ? 'Unverified' : activeLine.estimate.transfers === 0 ? 'Direct' : activeLine.estimate.transfers}</dd></div></dl><p className="travel-itinerary-note">Suggested connection · Your planning estimates</p>{onOpenJourney ? <button type="button" className="japan-button" onClick={() => leaveMapFor(() => onOpenJourney(activeLine.id))}>Open journey details</button> : null}</section> : null}
      {exploreCity ? <section className="japan-map-preview" aria-label="City preview"><strong>{japanPlaceName(exploreCity.id)}</strong><p>{exploreCity.region}, Japan</p><p>Add as the next stop, then set your nights and sights.</p>{onAddCity ? <button type="button" className="japan-button japan-button-primary" disabled={!availableCities.some(city => city.id === exploreCity.id)} onClick={() => { const id = onAddCity(exploreCity.id); if (id) selectStop(id); }}>Add to route</button> : null}</section> : null}
      {expanded ? <h3>Your itinerary</h3> : null}
      <div className="japan-map-stops" aria-label="Focus a stop on the map">{itinerary.stops.map((stop, index) => <button type="button" key={stop.id} onClick={() => { chooseFocus(stop.cityId); selectStop(stop.id); }} aria-label={`Focus stop ${index + 1}, ${CITY_BY_ID[stop.cityId].name}, on map`} aria-pressed={selectedStopId ? selectedStopId === stop.id : activeStop?.id === stop.id}><span>{index + 1}</span>{japanPlaceName(stop.cityId)}</button>)}</div>
      {lines.length ? <details className="japan-map-journey-picker"><summary>Choose a journey</summary><div>{lines.map(line => <button type="button" className="japan-button" key={line.id} aria-pressed={activeLine?.id === line.id} onClick={() => { chooseFocus('route'); selectLine(line.id); }}>{line.label ?? line.id}</button>)}</div></details> : null}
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
