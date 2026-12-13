import { TravelStatus } from '@/src/components/travel/TravelStatus';
import { ItineraryProgress } from '@/src/components/travel/ItineraryProgress';
import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Bus, ChevronRight, Copy, ExternalLink, MoreHorizontal, Plane, Plus, Train, Trash2 } from 'lucide-react';
import { JapanStopDetails } from '@/src/components/travel/JapanStopDetails';
import { JourneyPlanEstimate } from '@/src/components/travel/JourneyPlanEstimate';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import { JapanRouteMap, cityRoutePoints } from '@/src/components/travel/JapanRouteMap';
import type { RouteMapLine } from '@/src/components/travel/JapanRouteMap';
import { CITY_BY_ID, JAPAN_AIRPORTS, JAPAN_CITIES, JAPAN_TRAVEL_SOURCES } from '@/src/data/japanTravel';
import { isJapanDestination, JAPANESE_CITY_NAMES, japanPlaceName } from '@/src/data/japanPlaceNames';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { ItineraryStop, JapanItinerary, SavedTravelPlace } from '@/src/types/travel';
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
    <summary aria-label={`${label}, more actions`}><MoreHorizontal size={16} aria-hidden="true" /></summary>
    <div className="japan-stop-popover">
      <button type="button" aria-label={`Move ${label.replace(/^Stop/, 'stop')}, up`} disabled={!canMoveUp} onClick={event => { event.stopPropagation(); if (menu.current) menu.current.open = false; menu.current?.querySelector('summary')?.focus(); onMove(-1); }}><ArrowUp size={14} aria-hidden="true" /><span>Move up</span></button>
      <button type="button" aria-label={`Move ${label.replace(/^Stop/, 'stop')}, down`} disabled={!canMoveDown} onClick={event => { event.stopPropagation(); if (menu.current) menu.current.open = false; menu.current?.querySelector('summary')?.focus(); onMove(1); }}><ArrowDown size={14} aria-hidden="true" /><span>Move down</span></button>
      <button type="button" className="japan-stop-remove" aria-label={`Remove ${label.replace(/^Stop/, 'stop')}`} onClick={event => { event.stopPropagation(); if (menu.current) menu.current.open = false; onRemove(); }}><Trash2 size={14} aria-hidden="true" /><span>Remove stop</span></button>
    </div>
  </details>;
}

export function JapanItineraryPlanner({ itinerary, budgetNights, destinationName, nightlyStayCostMyr = 0, onChange, onSyncBudgetNights }: JapanItineraryPlannerProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedJourneyId, setSelectedJourneyId] = useState<string | null>(null);
  const [selectedRegion, setSelectedRegion] = useState('All');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [removed, setRemoved] = useState<{ stop: ItineraryStop; index: number } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const stopListRef = useRef<HTMLOListElement>(null);
  const query = search.trim().toLocaleLowerCase();
  const regions = ['All', ...new Set(JAPAN_CITIES.map(city => city.region))];
  const results = JAPAN_CITIES.filter(city => (selectedRegion === 'All' || city.region === selectedRegion) && `${city.name} ${city.localName} ${city.region}`.toLocaleLowerCase().includes(query));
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
  const savePlace = (stopId: string, place: SavedTravelPlace) => {
    const stop = itinerary.stops.find(item => item.id === stopId);
    if (!stop || stop.places?.some(item => item.placeId === place.placeId && item.dayOffset === place.dayOffset)) return false;
    onChange(current => ({ ...current, stops: current.stops.map(item => item.id === stopId
      && !item.places?.some(saved => saved.placeId === place.placeId && saved.dayOffset === place.dayOffset)
      ? { ...item, places: [...(item.places ?? []), place] } : item) }));
    setStatus('Place saved to your destination.');
    return true;
  };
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
      directionsUrl: leg.journey.kind === 'flight' ? `https://www.google.com/travel/flights?${new URLSearchParams({ q: `Flights from ${leg.fromQuery} to ${leg.toQuery}` })}` : transitDirectionsUrl(leg.fromQuery, leg.toQuery),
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
      connection.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
      connection.scrollIntoView({ block: 'center' });
      setSelectedJourneyId(id);
    }
  };
  const pricedFares = legs.flatMap(leg => estimateFor(leg)?.fareMyr === undefined ? [] : [estimateFor(leg)!.fareMyr!]);
  const summaryLines = [
    'Japan itinerary',
    `${itinerary.stops.length} stops · ${totalNights} planned nights (budget: ${budgetNights} nights)`,
    ...itinerary.stops.flatMap((stop, index) => {
      const start = 1 + itinerary.stops.slice(0, index).reduce((sum, previous) => sum + previous.nights, 0);
      const day = totalNights ? (stop.nights ? `Day ${start}–${start + stop.nights}` : `Day ${start} · day visit`) : 'Days not allocated';
      return [`${index + 1}. ${japanPlaceName(stop.cityId)} · ${day} · ${stop.nights} ${stop.nights === 1 ? 'night' : 'nights'}`,
        ...(stop.arrivalMode?.trim() ? [`   Arrival: ${stop.arrivalMode.trim()}`] : []),
        ...(stop.highlights?.trim() ? [`   Sights: ${stop.highlights.trim()}`] : []),
        ...(stop.notes.trim() ? [`   Plans: ${stop.notes.trim()}`] : [])];
    }),
    ...(legs.length ? ['', 'Journey estimates · per person', ...legs.map(leg => {
      const estimate = estimateFor(leg);
      return `${leg.from} → ${leg.to}: ${[estimate?.fareMyr === undefined ? 'fare not set' : formatCurrency(estimate.fareMyr), estimate?.durationMinutes === undefined ? 'duration not set' : `${estimate.durationMinutes} min`, estimate?.transfers === undefined ? 'transfers not set' : `${estimate.transfers} transfers`].join(' · ')}`;
    })] : []),
    '', 'Planning estimates only; verify routes and bookings. Journey fares are not automatically added to the trip budget.',
  ];
  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryLines.join('\n'));
      setCopyStatus('Itinerary copied.');
    } catch {
      setCopyStatus('Could not copy automatically. Select and copy the summary below.');
    }
  };
  const openJourneyEditor = () => {
    const index = legs.findIndex(leg => { const estimate = estimateFor(leg); return estimate?.durationMinutes === undefined || estimate.fareMyr === undefined || estimate.transfers === undefined; });
    const row = document.querySelectorAll<HTMLElement>('.japan-journey-connection')[Math.max(0, index)];
    const connection = row?.querySelector<HTMLDetailsElement>('.japan-connection-disclosure');
    if (connection) { connection.open = true; connection.querySelector<HTMLInputElement>('.japan-journey-estimate input')?.focus(); connection.scrollIntoView({ block: 'center' }); }
  };
  const renderConnection = (leg: (typeof legs)[number]) => {
    const estimate = estimateFor(leg);
    const modeLabel = leg.airportTransfer && leg.journey.kind === 'local' ? 'Airport transfer' : leg.journey.mode;
    const ModeIcon = leg.journey.kind === 'flight' ? Plane : leg.journey.kind === 'bus' ? Bus : Train;
    const directionsHref = leg.journey.kind === 'flight'
      ? `https://www.google.com/travel/flights?${new URLSearchParams({ q: `Flights from ${leg.fromQuery} to ${leg.toQuery}` })}`
      : transitDirectionsUrl(leg.fromQuery, leg.toQuery);
    return <li className="japan-journey-connection" key={leg.estimateKey} data-journey-id={leg.id} data-selected={selectedJourneyId === leg.id || undefined}>
    <details className="japan-connection-disclosure"><summary aria-label={`Journey from ${leg.from} to ${leg.to}`}>
      <span className="japan-connection-icon" aria-hidden="true"><ModeIcon size={13} /></span>
      <span className="japan-connection-inline">
        <span className="japan-connection-mode-text">{modeLabel}</span>
        {estimate?.durationMinutes !== undefined ? <small className="japan-connection-pill">{estimate.durationMinutes}m</small> : null}
        {estimate?.fareMyr !== undefined ? <small className="japan-connection-pill">{formatCurrency(estimate.fareMyr)}</small> : null}
        {estimate?.transfers !== undefined ? <small className="japan-connection-pill">{estimate.transfers === 0 ? 'Direct' : `${estimate.transfers} chg`}</small> : null}
      </span>
      <a className="japan-connection-maps-btn" href={directionsHref} target="_blank" rel="noreferrer" aria-label={leg.journey.kind === 'flight' ? `Compare flights from ${leg.from} to ${leg.to}` : `Google Maps transit from ${leg.from} to ${leg.to}`} onClick={event => event.stopPropagation()}><span>{leg.journey.kind === 'flight' ? 'Flights' : 'Maps'}</span><ExternalLink size={11} aria-hidden="true" /></a>
      <span className="japan-connection-chevron" aria-hidden="true"><ChevronRight size={14} /></span>
    </summary><div className="japan-connection-body">
          <div className="japan-journey-heading"><strong>{leg.from} → {leg.to}</strong><TravelStatus icon="check">{leg.journey.services[0] ?? modeLabel}</TravelStatus></div>
          {leg.journey.services.length > 1 || leg.airportTransfer ? <p className="japan-connection-services">{[...(leg.airportTransfer ? [leg.airportTransfer] : []), ...leg.journey.services].join(' · ')}</p> : null}
          <JourneyPlanEstimate id={leg.id} estimate={Object.hasOwn(itinerary.journeyEstimates ?? {}, leg.estimateKey) ? itinerary.journeyEstimates?.[leg.estimateKey] : undefined} onChange={estimate => onChange(current => {
            const journeyEstimates = { ...current.journeyEstimates };
            if (Object.keys(estimate).length) journeyEstimates[leg.estimateKey] = estimate;
            else delete journeyEstimates[leg.estimateKey];
            return { ...current, journeyEstimates };
          })} />
    </div></details>
  </li>;
  };

  const totalStayEstimate = itinerary.stops.reduce((sum, stop) => sum + stop.nights * (stop.estimatedNightlyStayMyr ?? nightlyStayCostMyr), 0);
  const totalFaresEstimate = pricedFares.reduce((sum, fare) => sum + fare, 0);

  return <div className="japan-planner-layout japan-itinerary-workspace">
    {!japanDestination ? <aside className="japan-destination-notice" role="note"><strong>Japan-only planner</strong><p>Your destination is {destinationName || 'not set'}. These saved stops, maps and transport suggestions apply to Japan. Budget night syncing is available for Japan destinations.</p></aside> : null}
    <div className="japan-plan-column">
    <section className="card japan-stops-card" aria-labelledby="japan-planner-title">
      <div className="japan-pane-header">
        <div className="japan-pane-title">
          <h2 id="japan-planner-title">Japan itinerary</h2>
          <span className="travel-panel-note">{itinerary.stops.length} {itinerary.stops.length === 1 ? 'stop' : 'stops'}</span>
        </div>
        <div className="japan-planner-meta">
          {itinerary.stops.length > 0 ? <button type="button" className="japan-button japan-icon-btn" title="Copy itinerary summary" aria-label="Copy itinerary" onClick={copySummary}><Copy size={14} aria-hidden="true" /></button> : null}
          <button ref={addButtonRef} type="button" className="japan-button japan-button-primary" aria-expanded={searchOpen} aria-controls="japan-add-search" onClick={() => setSearchOpen(open => !open)}>+ Add stop</button>
        </div>
      </div>
      <div className="japan-nights-status">
        <p aria-live="polite">Planned {totalNights} of {budgetNights} budgeted nights</p>
        <button type="button" className="japan-button" disabled={!japanDestination || totalNights <= 0 || totalNights === budgetNights} onClick={() => {
          if (!japanDestination || totalNights <= 0 || totalNights === budgetNights) return;
          if (window.confirm(`Set budget nights from ${budgetNights} to ${totalNights}? This recalculates accommodation costs. Trip days and other budget inputs stay unchanged.`)) {
            onSyncBudgetNights(totalNights);
            setStatus('Budget nights updated after confirmation.');
          }
        }}>Use itinerary nights in budget</button>
      </div>
      {copyStatus ? <p role="status" className="japan-status">{copyStatus}</p> : null}
      {searchOpen ? <form id="japan-add-search" className="japan-city-search" onSubmit={event => { event.preventDefault(); if (results.length === 1) addStop(results[0].id); }} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); setSearchOpen(false); addButtonRef.current?.focus(); } }}>
        <label className="input-label" htmlFor="japan-city-search">Find a place in Japan</label>
        <span className="input-control"><input id="japan-city-search" ref={searchRef} autoFocus type="search" value={search} onChange={event => setSearch(event.currentTarget.value)} placeholder="Tokyo, Osaka, 京都, 奈良…" /></span>
        <div className="japan-region-pills" role="group" aria-label="Filter places by region">{regions.map(region => <button type="button" key={region} className="japan-region-pill" aria-pressed={selectedRegion === region} onClick={() => setSelectedRegion(region)}>{region}</button>)}</div>
        <div className="japan-city-results" aria-label="Matching places">{(query || selectedRegion !== 'All' ? results : JAPAN_CITIES.slice(0, 8)).map(city => <button type="button" key={city.id} className="preset-chip" onClick={() => addStop(city.id)} aria-label={`Add ${city.name} to itinerary`}><Plus size={12} aria-hidden="true" /><span>{city.name}</span><small lang="ja">{JAPANESE_CITY_NAMES[city.id]}</small></button>)}{!results.length ? <p className="travel-itinerary-note">No matching place.</p> : null}</div>
      </form> : null}
      <ol className="japan-stop-list japan-journey-timeline" ref={stopListRef}>
        {legs.find(leg => leg.transferAt === 'start') ? renderConnection(legs.find(leg => leg.transferAt === 'start')!) : null}
        {itinerary.stops.map((stop, index) => {
          const city = CITY_BY_ID[stop.cityId];
          return <Fragment key={stop.id}>{index > 0 ? renderConnection(legs.find(leg => !leg.transferAt && leg.id === stop.id)!) : null}<li className="japan-stop" data-stop-id={stop.id} data-selected={selectedStopId === stop.id || undefined} onClick={() => setSelectedStopId(stop.id)} onFocusCapture={() => setSelectedStopId(stop.id)} aria-labelledby={`stop-title-${stop.id}`}>
            <div className="japan-stop-heading"><span className="japan-stop-number" aria-hidden="true">{index + 1}</span><h3 id={`stop-title-${stop.id}`}>{city.name}<small lang="ja"> · {JAPANESE_CITY_NAMES[city.id]}</small></h3></div>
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
      {!itinerary.stops.length ? <div className="japan-empty-route"><strong>Start your Japan route</strong><p>Add cities one by one or load the classic Golden Route.</p><div className="japan-empty-actions"><button type="button" className="japan-button japan-button-primary" onClick={() => {
        const stops = ['tokyo', 'kyoto', 'nara', 'osaka'].map(cityId => ({ id: `stop-${crypto.randomUUID()}`, cityId, nights: 0, notes: '' }));
        onChange(current => ({ ...current, stops }));
        setStatus('Example route added.');
      }}>Add Tokyo → Kyoto → Nara → Osaka</button></div></div> : null}
      <p role="status" className="japan-status">{status}</p>
      {itinerary.stops.length > 0 ? <details className="japan-summary-footer">
        <summary>
          <span className="japan-footer-metrics">
            <span>Stay {totalNights > 0 ? formatCurrency(totalStayEstimate) : '—'}</span>
            <span>Fares {pricedFares.length ? formatCurrency(totalFaresEstimate) : '—'}</span>
          </span>
          <span className="japan-footer-toggle">Trip checklist & export</span>
        </summary>
        <div className="japan-summary-footer-body">
          <ItineraryProgress stops={itinerary.stops} budgetNights={budgetNights} nightlyStayCostMyr={nightlyStayCostMyr} fares={pricedFares} journeyCount={legs.length} completedJourneys={legs.filter(leg => {
            const estimate = estimateFor(leg);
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
          }} />
          <div className="japan-route-summary-body">
            <textarea aria-label="Itinerary summary" readOnly rows={Math.min(12, Math.max(5, summaryLines.length))} value={summaryLines.join('\n')} />
            <div className="japan-summary-actions"><button type="button" className="japan-button" onClick={copySummary}><Copy size={13} aria-hidden="true" /><span>Copy summary</span></button><span className="japan-ref-links"><a href={JAPAN_TRAVEL_SOURCES.rail} target="_blank" rel="noreferrer">JR guide</a> · <a href={JAPAN_TRAVEL_SOURCES.airports} target="_blank" rel="noreferrer">Airports</a></span></div>
          </div>
        </div>
      </details> : null}
    </section>
    </div>
    <div className="japan-route-column"><JapanRouteMap itinerary={itinerary} lines={mapLines} selectedStopId={selectedStopId} onFocusStop={setSelectedStopId} onEditStop={editMapStop} onOpenJourney={openMapJourney} onFocusJourney={setSelectedJourneyId} onAddCity={addStop} onSavePlace={savePlace} /></div>
    {removed ? createPortal(<div className="japan-itinerary-toast"><UndoNotice message={`Removed ${japanPlaceName(removed.stop.cityId)}.`} onUndo={undoRemove} onDismiss={() => setRemoved(null)} /></div>, document.body) : null}
  </div>;
}
