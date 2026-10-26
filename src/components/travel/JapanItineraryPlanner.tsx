import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { TravelStatus } from '@/src/components/travel/TravelStatus';
import { ItineraryProgress } from '@/src/components/travel/ItineraryProgress';
import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { JapanStopDetails } from '@/src/components/travel/JapanStopDetails';
import { JourneyPlanEstimate } from '@/src/components/travel/JourneyPlanEstimate';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import { JapanRouteMap, cityRoutePoints } from '@/src/components/travel/JapanRouteMap';
import type { RouteMapLine } from '@/src/components/travel/JapanRouteMap';
import { CITY_BY_ID, JAPAN_AIRPORTS, JAPAN_CITIES, JAPAN_TRAVEL_SOURCES } from '@/src/data/japanTravel';
import { isJapanDestination, JAPANESE_CITY_NAMES, japanPlaceName } from '@/src/data/japanPlaceNames';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { ItineraryStop, JapanItinerary } from '@/src/types/travel';
import { formatCurrency } from '@/src/utils/formatters';
import { suggestJapanJourney, transitDirectionsUrl } from '@/src/utils/japanItinerary';

interface JapanItineraryPlannerProps {
  itinerary: JapanItinerary;
  budgetNights: number;
  destinationName: string;
  nightlyStayCostMyr?: number;
  onChange: (update: LocalStorageUpdate<JapanItinerary>) => void;
  onSyncBudgetNights: (nights: number) => void;
}

function QuickAddCities({ onAdd }: { onAdd: (id: string) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const measure = () => {
    const el = scroller.current;
    if (el) setEdges({ start: el.scrollLeft > 1, end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
  };
  useEffect(() => {
    measure();
    if (!scroller.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(scroller.current);
    return () => observer.disconnect();
  }, []);
  return <div className={`japan-quick-add-wrap${edges.start ? ' fade-start' : ''}${edges.end ? ' fade-end' : ''}`}><div ref={scroller} onScroll={measure} className="japan-quick-add" role="group" aria-label="Quick add cities">{JAPAN_CITIES.slice(0, 6).map(city => <button type="button" className="preset-chip" key={city.id} onClick={() => onAdd(city.id)} aria-label={`Quick add ${city.name}`}><span aria-hidden="true">+ </span>{japanPlaceName(city.id)}</button>)}</div></div>;
}

function StopMenu({ label, onRemove, onMove, canMoveUp, canMoveDown }: { label: string; onRemove: () => void; onMove: (direction: number) => void; canMoveUp: boolean; canMoveDown: boolean }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
  return <details ref={menu} className="japan-stop-menu" onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); }
  }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
    <summary aria-label={`${label}, more actions`}>···</summary>
    <div className="japan-stop-popover"><button type="button" aria-label={`Move ${label.replace(/^Stop/, 'stop')}, up`} disabled={!canMoveUp} onClick={event => { event.stopPropagation(); if (menu.current) menu.current.open = false; menu.current?.querySelector('summary')?.focus(); onMove(-1); }}>Move up</button><button type="button" aria-label={`Move ${label.replace(/^Stop/, 'stop')}, down`} disabled={!canMoveDown} onClick={event => { event.stopPropagation(); if (menu.current) menu.current.open = false; menu.current?.querySelector('summary')?.focus(); onMove(1); }}>Move down</button><button type="button" aria-label={`Remove ${label.replace(/^Stop/, 'stop')}`} onClick={event => { event.stopPropagation(); if (menu.current) menu.current.open = false; onRemove(); }}>Remove stop</button></div>
  </details>;
}

export function JapanItineraryPlanner({ itinerary, budgetNights, destinationName, nightlyStayCostMyr = 0, onChange, onSyncBudgetNights }: JapanItineraryPlannerProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedJourneyId, setSelectedJourneyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [removed, setRemoved] = useState<{ stop: ItineraryStop; index: number } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const stopListRef = useRef<HTMLOListElement>(null);
  const query = search.trim().toLocaleLowerCase();
  const results = JAPAN_CITIES.filter(city => `${city.name} ${city.localName} ${city.region}`.toLocaleLowerCase().includes(query));
  const totalNights = itinerary.stops.reduce((sum, stop) => sum + stop.nights, 0);
  const japanDestination = isJapanDestination(destinationName);
  const arrival = JAPAN_AIRPORTS.find(a => a.code === itinerary.arrivalAirport);
  const exit = JAPAN_AIRPORTS.find(a => a.code === itinerary.exitAirport);
  const legs: { id: string; estimateKey: string; from: string; to: string; fromQuery: string; toQuery: string; journey: ReturnType<typeof suggestJapanJourney>; airportTransfer?: string; airportHub?: string; transferAt?: 'start' | 'end' }[] = [];
  const lines: RouteMapLine[] = [];
  const first = itinerary.stops[0], last = itinerary.stops.at(-1);
  if (arrival && first) {
    const journey = suggestJapanJourney(arrival.cityId, first.cityId);
    legs.push({ id: 'arrival', estimateKey: JSON.stringify(['airport', arrival.code, first.id, first.cityId]), from: `${arrival.code} arrival`, to: japanPlaceName(first.cityId), fromQuery: `${arrival.name} Airport Japan`, toQuery: `${CITY_BY_ID[first.cityId].name} Japan`, journey, airportTransfer: arrival.transfer, airportHub: arrival.cityId, transferAt: 'start' });
    lines.push({ id: 'arrival', points: [arrival, ...cityRoutePoints(arrival.cityId, first.cityId)], flight: journey.kind === 'flight' });
  }
  itinerary.stops.slice(1).forEach((stop, index) => {
    const previous = itinerary.stops[index];
    const journey = suggestJapanJourney(previous.cityId, stop.cityId);
    legs.push({ id: stop.id, estimateKey: JSON.stringify([previous.id, previous.cityId, stop.id, stop.cityId]), from: japanPlaceName(previous.cityId), to: japanPlaceName(stop.cityId), fromQuery: `${CITY_BY_ID[previous.cityId].name} Japan`, toQuery: `${CITY_BY_ID[stop.cityId].name} Japan`, journey });
    lines.push({ id: stop.id, points: cityRoutePoints(previous.cityId, stop.cityId), flight: journey.kind === 'flight' });
  });
  if (exit && last) {
    const journey = suggestJapanJourney(last.cityId, exit.cityId);
    legs.push({ id: 'departure', estimateKey: JSON.stringify([last.id, last.cityId, 'airport', exit.code]), from: japanPlaceName(last.cityId), to: `${exit.code} departure`, fromQuery: `${CITY_BY_ID[last.cityId].name} Japan`, toQuery: `${exit.name} Airport Japan`, journey, airportTransfer: exit.transfer, airportHub: exit.cityId, transferAt: 'end' });
    lines.push({ id: 'departure', points: [...cityRoutePoints(last.cityId, exit.cityId), exit], flight: journey.kind === 'flight' });
  }
  useEffect(() => {
    if (!removed) return;
    const timer = window.setTimeout(() => setRemoved(null), 8000);
    return () => window.clearTimeout(timer);
  }, [removed]);

  useEffect(() => {
    const revealSearch = () => {
      setSearchOpen(true);
      const url = new URL(window.location.href);
      if (url.searchParams.has('addStop')) { url.searchParams.delete('addStop'); window.history.replaceState({}, '', url); }
      requestAnimationFrame(() => { searchRef.current?.focus(); searchRef.current?.scrollIntoView({ block: 'center' }); });
    };
    if (new URL(window.location.href).searchParams.get('addStop') === '1') revealSearch();
    window.addEventListener('lifecalc.travel.add-stop', revealSearch);
    return () => window.removeEventListener('lifecalc.travel.add-stop', revealSearch);
  }, []);

  const addStop = (cityId: string) => {
    const stop = { id: `stop-${crypto.randomUUID()}`, cityId, nights: 0, notes: '' };
    onChange(current => ({ ...current, stops: [...current.stops, stop] }));
    setSearch('');
    setSelectedStopId(stop.id);
    setStatus(`${japanPlaceName(cityId)} added to your route.`);
    searchRef.current?.focus();
    return stop.id;
  };
  const updateStop = (id: string, fields: Partial<ItineraryStop>) => onChange(current => ({ ...current, stops: current.stops.map(stop => stop.id === id ? { ...stop, ...fields } : stop) }));
  const moveStop = (id: string, direction: number) => {
    onChange(current => {
      const index = current.stops.findIndex(stop => stop.id === id), destination = index + direction;
      if (index < 0 || destination < 0 || destination >= current.stops.length) return current;
      const stops = [...current.stops];
      [stops[index], stops[destination]] = [stops[destination], stops[index]];
      return { ...current, stops };
    });
    setStatus('Stop order updated. Map and transport suggestions updated.');
  };
  const removeStop = (stop: ItineraryStop, index: number) => {
    setRemoved({ stop, index });
    onChange(current => ({ ...current, stops: current.stops.filter(item => item.id !== stop.id) }));
    setStatus('');
    const rows = stopListRef.current?.querySelectorAll<HTMLElement>('.japan-stop');
    const nextRow = rows?.[index + 1] ?? rows?.[index - 1];
    if (nextRow) nextRow.querySelector<HTMLElement>('.japan-stop-menu > summary')?.focus();
    else addButtonRef.current?.focus();
  };
  const undoRemove = () => {
    if (!removed) return;
    onChange(current => {
      if (current.stops.some(stop => stop.id === removed.stop.id)) return current;
      const stops = [...current.stops];
      stops.splice(Math.min(removed.index, stops.length), 0, removed.stop);
      return { ...current, stops };
    });
    setStatus(`${japanPlaceName(removed.stop.cityId)} restored.`);
    setRemoved(null);
  };

  const estimateFor = (leg: (typeof legs)[number]) => Object.hasOwn(itinerary.journeyEstimates ?? {}, leg.estimateKey) ? itinerary.journeyEstimates?.[leg.estimateKey] : undefined;
  const mapLines = lines.map(line => {
    const leg = legs.find(item => item.id === line.id)!;
    const stopIndex = itinerary.stops.findIndex(stop => stop.id === line.id);
    return { ...line, label: `${leg.from} → ${leg.to}`, mode: leg.airportTransfer && leg.journey.kind === 'local' ? 'Airport transfer' : leg.journey.mode,
      services: [...new Set([...(leg.airportTransfer ? [leg.airportTransfer] : []), ...leg.journey.services])], estimate: estimateFor(leg),
      day: line.id === 'arrival' ? 1 : line.id === 'departure' ? totalNights + 1 : 1 + itinerary.stops.slice(0, stopIndex).reduce((sum, stop) => sum + stop.nights, 0) };
  });
  const editMapStop = (id: string) => {
    const row = [...(stopListRef.current?.querySelectorAll<HTMLElement>('.japan-stop') ?? [])].find(item => item.dataset.stopId === id);
    row?.querySelector<HTMLButtonElement>('.japan-stop-editor-trigger')?.click();
  };
  const openMapJourney = (id: string) => {
    const row = [...(stopListRef.current?.querySelectorAll<HTMLElement>('.japan-journey-connection') ?? [])].find(item => item.dataset.journeyId === id);
    const connection = row?.querySelector<HTMLDetailsElement>('.japan-connection-disclosure');
    if (connection) {
      connection.open = true;
      const details = connection.querySelector<HTMLDetailsElement>('.japan-connection-details');
      if (details) details.open = true;
      connection.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
      connection.scrollIntoView({ block: 'center' });
      setSelectedJourneyId(id);
    }
  };
  const pricedFares = legs.flatMap(leg => estimateFor(leg)?.fareMyr === undefined ? [] : [estimateFor(leg)!.fareMyr!]);
  const openJourneyEditor = () => {
    const index = legs.findIndex(leg => { const estimate = estimateFor(leg); return estimate?.durationMinutes === undefined || estimate.fareMyr === undefined || estimate.transfers === undefined; });
    const row = document.querySelectorAll<HTMLElement>('.japan-journey-connection')[Math.max(0, index)];
    const connection = row?.querySelector<HTMLDetailsElement>('.japan-connection-disclosure');
    const editor = row?.querySelector<HTMLDetailsElement>('.japan-journey-estimate details');
    if (connection && editor) { connection.open = true; editor.open = true; editor.querySelector<HTMLInputElement>('input')?.focus(); editor.scrollIntoView({ block: 'center' }); }
  };
  const renderConnection = (leg: (typeof legs)[number]) => <li className="japan-journey-connection" key={leg.estimateKey} data-journey-id={leg.id} data-selected={selectedJourneyId === leg.id || undefined}>
    <details className="japan-connection-disclosure"><summary aria-label={`Journey from ${leg.from} to ${leg.to}`}>
      <span className="japan-connection-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={leg.journey.kind === 'flight' ? 'm3 10 7 2 8-9 3 1-6 10 5 4-1 2-7-3-4 4-2-1 2-6-5-3Z' : 'M5 16V5c0-4 14-4 14 0v11H5ZM5 10h14M8 20l-3 3M16 20l3 3'} /></svg></span>
      <span className="japan-connection-summary-text"><strong>{leg.airportTransfer && leg.journey.kind === 'local' ? 'Airport transfer' : leg.journey.mode}</strong><small>To {leg.to} · {estimateFor(leg)?.fareMyr === undefined ? 'Fare not set' : 'Fare estimate / person'}</small>{estimateFor(leg)?.fareMyr !== undefined ? <small className="japan-connection-fare" style={{ fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(12, formatCurrency(estimateFor(leg)!.fareMyr!).length)} * 1.7), 14px)` }}>{formatCurrency(estimateFor(leg)!.fareMyr!)}</small> : null}</span><span className="japan-connection-chevron" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg></span>
    </summary><div className="japan-connection-body">
          <div className="japan-journey-heading"><span>{leg.airportTransfer && leg.journey.kind === 'local' ? 'Airport transfer' : leg.journey.kind === 'flight' ? 'Flight journey' : leg.journey.kind === 'bus' ? 'Bus & rail journey' : leg.journey.kind === 'rail' ? 'Train journey' : 'Local journey'}</span><TravelStatus icon="check">Suggested</TravelStatus></div>
          <div className="japan-leg-route"><span className="japan-journey-endpoint"><strong>{leg.from}</strong><small>Departure</small></span><span className="japan-journey-arrow" aria-hidden="true">→</span><span className="japan-journey-endpoint"><strong>{leg.to}</strong><small>Arrival</small></span></div>
          <p className="japan-journey-mode">{leg.airportTransfer && leg.journey.kind === 'local' ? 'Airport transfer' : leg.journey.mode}</p>
          <details className="japan-connection-details"><summary>Route details</summary>
          {leg.journey.via.length > 2 ? <p className="travel-itinerary-note">Route via major cities · Intermediate cities do not mean train changes. Exact stations and transfers depend on the service.</p> : null}
          <ol className="japan-journey-steps japan-city-timeline" aria-label={`Connections from ${leg.from} to ${leg.to}`}>
            {[
              ...(leg.transferAt === 'start' ? [{ name: leg.from, service: leg.airportTransfer }] : []),
              ...leg.journey.via.map((id, index) => ({ name: japanPlaceName(id), service: leg.journey.steps[index]?.service ?? (leg.transferAt === 'end' ? leg.airportTransfer : undefined) })),
              ...(leg.transferAt === 'end' ? [{ name: leg.to, service: undefined }] : []),
              ...(!leg.journey.via.length ? [{ name: leg.from, service: leg.journey.services.join(' · ') }, { name: leg.to, service: undefined }] : []),
            ].map((point, index, route) => <li key={index}><p>{point.name}</p><small>{index === 0 ? 'Departure point' : index === route.length - 1 ? 'Arrival point' : 'Via city · train change not confirmed'}</small>{point.service ? <span className="japan-timeline-service">{point.service}</span> : null}</li>)}
          </ol>
          </details>
          <JourneyPlanEstimate id={leg.id} estimate={Object.hasOwn(itinerary.journeyEstimates ?? {}, leg.estimateKey) ? itinerary.journeyEstimates?.[leg.estimateKey] : undefined} onChange={estimate => onChange(current => {
            const journeyEstimates = { ...current.journeyEstimates };
            if (Object.keys(estimate).length) journeyEstimates[leg.estimateKey] = estimate;
            else delete journeyEstimates[leg.estimateKey];
            return { ...current, journeyEstimates };
          })} />
          <p className="japan-verify-note">Verify route details before booking.</p>
          <a href={leg.journey.kind === 'flight' ? `https://www.google.com/travel/flights?${new URLSearchParams({ q: `Flights from ${leg.fromQuery} to ${leg.toQuery}` })}` : transitDirectionsUrl(leg.fromQuery, leg.toQuery)} target="_blank" rel="noreferrer">{leg.journey.kind === 'flight' ? 'Compare flights' : 'Check route & times'} <span aria-hidden="true">↗</span></a>
    </div></details>
  </li>;

  return <div className="japan-planner-layout japan-itinerary-workspace">
    {!japanDestination ? <aside className="japan-destination-notice" role="note"><strong>Japan-only planner</strong><p>Your destination is {destinationName || 'not set'}. These saved stops, maps and transport suggestions apply to Japan. They do not change your destination or budget. Budget night syncing is available for Japan destinations.</p></aside> : null}
    <div className="japan-plan-column">
    <section className="card japan-stops-card" aria-labelledby="japan-planner-title">
      <div className="card-header"><div><p className="eyebrow">Build your journey</p><h2 id="japan-planner-title">Japan itinerary</h2></div><div className="japan-planner-meta"><button ref={addButtonRef} type="button" className="japan-button" aria-expanded={searchOpen} aria-controls="japan-add-search" onClick={() => setSearchOpen(open => !open)}>+ Add stop</button><span className="travel-panel-note">{itinerary.stops.length} {itinerary.stops.length === 1 ? 'stop' : 'stops'}</span><InfoTooltip label="About itinerary day numbers" explanation="When every stop has zero nights, dates are not allocated. After overnight stays are planned, relative day numbers start at 1 and advance with each night; a day visit shares that day. Calendar dates are not set automatically. Ready means nights have been allocated somewhere on the route and this stop has an arrival method and sightseeing plans; zero nights then means a day visit." /></div></div>
      <div className="japan-nights-status"><p aria-live="polite">Planned {totalNights} of {budgetNights} budgeted nights</p><button type="button" className="japan-button" disabled={!japanDestination || totalNights <= 0 || totalNights === budgetNights} onClick={() => {
        if (!japanDestination || totalNights <= 0 || totalNights === budgetNights) return;
        if (window.confirm(`Set budget nights from ${budgetNights} to ${totalNights}? This recalculates accommodation costs. Trip days and other budget inputs stay unchanged.`)) {
          onSyncBudgetNights(totalNights);
          setStatus('Budget nights updated after confirmation.');
        }
      }}>Use itinerary nights in budget</button></div>
      <div className="japan-add-toolbar">
        <QuickAddCities onAdd={addStop} />
      </div>
      {searchOpen ? <form id="japan-add-search" className="japan-city-search" onSubmit={event => { event.preventDefault(); if (results.length === 1) addStop(results[0].id); }} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); setSearchOpen(false); addButtonRef.current?.focus(); } }}>
        <label className="input-label" htmlFor="japan-city-search">Find a place in Japan</label>
        <span className="input-control"><input id="japan-city-search" ref={searchRef} autoFocus type="search" value={search} onChange={event => setSearch(event.currentTarget.value)} placeholder="Tokyo, Osaka, 京都, 奈良…" aria-describedby="japan-city-help" /></span>
        <p id="japan-city-help" className="travel-itinerary-note">Search {JAPAN_CITIES.length} places by English, Chinese or Japanese name.</p>
        <div className="japan-city-results" aria-label="Matching places">{(query ? results : JAPAN_CITIES.slice(0, 6)).map(city => <button type="button" key={city.id} className="preset-chip" onClick={() => addStop(city.id)} aria-label={`Add ${city.name} to itinerary`}>{city.name}<small lang="ja">{JAPANESE_CITY_NAMES[city.id]}</small></button>)}{!results.length ? <p className="travel-itinerary-note">No matching place. Try a nearby city or browse all supported places.</p> : null}</div>
        <details className="japan-all-places"><summary>Browse all places</summary><div className="japan-city-results">{JAPAN_CITIES.map(city => <button type="button" className="preset-chip" key={city.id} onClick={() => addStop(city.id)}>{japanPlaceName(city.id)}</button>)}</div></details>
      </form> : null}
      <ol className="japan-stop-list japan-journey-timeline" ref={stopListRef}>
        {legs.find(leg => leg.transferAt === 'start') ? renderConnection(legs.find(leg => leg.transferAt === 'start')!) : null}
        {itinerary.stops.map((stop, index) => {
          const city = CITY_BY_ID[stop.cityId];
          return <Fragment key={stop.id}>{index > 0 ? renderConnection(legs.find(leg => !leg.transferAt && leg.id === stop.id)!) : null}<li className="japan-stop" data-stop-id={stop.id} data-selected={selectedStopId === stop.id || undefined} onClick={() => setSelectedStopId(stop.id)} onFocusCapture={() => setSelectedStopId(stop.id)} aria-labelledby={`stop-title-${stop.id}`}>
            <div className="japan-stop-heading"><span className="japan-stop-number" aria-hidden="true">{index + 1}</span><div><h3 id={`stop-title-${stop.id}`}>{city.name}<small lang="ja"> · {JAPANESE_CITY_NAMES[city.id]}</small></h3><p>{city.region}, Japan</p></div></div>
            <div className="japan-stop-actions" role="group" aria-label={`Stop ${index + 1}, ${city.name}, actions`}>
              <StopMenu label={`Stop ${index + 1}, ${city.name}`} onRemove={() => removeStop(stop, index)} onMove={direction => moveStop(stop.id, direction)} canMoveUp={index > 0} canMoveDown={index < itinerary.stops.length - 1} />
            </div>
            <JapanStopDetails stop={stop} index={index} cityName={city.name}
              startDay={1 + itinerary.stops.slice(0, index).reduce((sum, previous) => sum + previous.nights, 0)}
              datesAllocated={totalNights > 0} nightlyCostMyr={nightlyStayCostMyr}
              arrival={index === 0 ? arrival ? `Suggested · ${arrival.transfer}` : 'Add your arrival method' : `Suggested · ${suggestJapanJourney(itinerary.stops[index - 1].cityId, stop.cityId).mode}`}
              onChange={fields => updateStop(stop.id, fields)} />
          </li></Fragment>;
        })}
        {legs.find(leg => leg.transferAt === 'end') ? renderConnection(legs.find(leg => leg.transferAt === 'end')!) : null}
      </ol>
      {!itinerary.stops.length ? <div className="japan-empty-route"><strong>Where would you like to go?</strong><p>Add a stop, or try Tokyo · 東京 → Kyoto · 京都 → Nara · 奈良 → Osaka · 大阪.</p><button type="button" className="japan-button japan-button-primary" onClick={() => {
        const stops = ['tokyo', 'kyoto', 'nara', 'osaka'].map(cityId => ({ id: `stop-${crypto.randomUUID()}`, cityId, nights: 0, notes: '' }));
        onChange(current => ({ ...current, stops }));
        setStatus('Example route added. Set your own nights and plans.');
      }}>Add example route</button></div> : null}
      <p role="status" className="japan-status">{status}</p>
    </section>
      <section className="card japan-transport-card" aria-labelledby="japan-transport-title">
        <div className="card-header"><div><p className="eyebrow">Across your route</p><h2 id="japan-transport-title">Transport overview</h2></div><span className="travel-panel-note">{legs.length} {legs.length === 1 ? 'journey' : 'journeys'}</span></div>
        <dl className="japan-transport-overview"><div><dt>Estimated fares · per person</dt><dd style={{ fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(12, formatCurrency(pricedFares.reduce((sum, fare) => sum + fare, 0)).length)} * 1.7), 18px)` }}>{pricedFares.length ? formatCurrency(pricedFares.reduce((sum, fare) => sum + fare, 0)) : 'Not set'}</dd>{pricedFares.length > 0 && pricedFares.length < legs.length ? <small>Partial · unpriced journeys excluded</small> : null}</div><div><dt>Routes priced</dt><dd>{pricedFares.length} / {legs.length}</dd></div></dl>
        {legs.length ? <button type="button" className="japan-button japan-manage-transport" onClick={openJourneyEditor}>Manage journey estimates <span aria-hidden="true">→</span></button> : <p className="travel-itinerary-note">Add two stops, or one stop and an airport, to see suggested connections.</p>}
        <details className="japan-transport-details"><summary>Tickets, passes & planning notes</summary>
          <p>For Kansai city visits, compare individual JR / private railway tickets and local IC card use. For longer trips, compare your exact journeys with regional or nationwide rail passes; a pass is not automatically cheaper.</p>
          <p>These reference suggestions follow your stop order. They do not optimize fares or schedules. Check current services, transfers, reservations and pass coverage before booking. Transport prices are not added to your budget automatically.</p>
          <p>References: <a href={JAPAN_TRAVEL_SOURCES.rail} target="_blank" rel="noreferrer">JNTO rail guide</a> · <a href={JAPAN_TRAVEL_SOURCES.nara} target="_blank" rel="noreferrer">Nara access</a> · <a href={JAPAN_TRAVEL_SOURCES.airports} target="_blank" rel="noreferrer">Airport access</a> · <a href={JAPAN_TRAVEL_SOURCES.flights} target="_blank" rel="noreferrer">Domestic flights</a>. Reviewed 18 Oct 2026.</p>
        </details>
      </section>
    </div>
    <div className="japan-route-column"><JapanRouteMap itinerary={itinerary} lines={mapLines} selectedStopId={selectedStopId} onFocusStop={setSelectedStopId} onEditStop={editMapStop} onOpenJourney={openMapJourney} onFocusJourney={setSelectedJourneyId} onAddCity={addStop} /><ItineraryProgress stops={itinerary.stops} budgetNights={budgetNights} nightlyStayCostMyr={nightlyStayCostMyr} fares={legs.flatMap(leg => {
      const estimate = Object.hasOwn(itinerary.journeyEstimates ?? {}, leg.estimateKey) ? itinerary.journeyEstimates?.[leg.estimateKey] : undefined;
      return estimate?.fareMyr === undefined ? [] : [estimate.fareMyr];
    })} journeyCount={legs.length} completedJourneys={legs.filter(leg => {
      const estimate = Object.hasOwn(itinerary.journeyEstimates ?? {}, leg.estimateKey) ? itinerary.journeyEstimates?.[leg.estimateKey] : undefined;
      return estimate?.durationMinutes !== undefined && estimate.fareMyr !== undefined && estimate.transfers !== undefined;
    }).length} onTask={task => {
      if (task === 'journeys' && legs.length) {
        openJourneyEditor();
      } else if (itinerary.stops.length && task !== 'journeys') {
        const index = task === 'sights' ? itinerary.stops.findIndex(stop => !stop.highlights?.trim()) : itinerary.stops.findIndex(stop => stop.nights === 0);
        const row = stopListRef.current?.querySelectorAll<HTMLElement>('.japan-stop')[Math.max(0, index)];
        row?.querySelector<HTMLButtonElement>('.japan-stop-editor-trigger')?.click();
        row?.querySelector<HTMLInputElement>(task === 'sights' ? 'input[id^="sights-"]' : 'input[id^="nights-"]')?.focus({ preventScroll: true });
      } else { setSearchOpen(true); requestAnimationFrame(() => { searchRef.current?.focus(); searchRef.current?.scrollIntoView({ block: 'center' }); }); }
    }} /></div>
    {removed ? createPortal(<div className="japan-itinerary-toast"><UndoNotice message={`Removed ${japanPlaceName(removed.stop.cityId)}.`} onUndo={undoRemove} onDismiss={() => setRemoved(null)} /></div>, document.body) : null}
  </div>;
}
