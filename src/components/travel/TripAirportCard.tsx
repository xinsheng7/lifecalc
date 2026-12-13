import { useRef, useState } from 'react';
import { BudgetDialog } from '@/src/components/travel/BudgetSection';
import { CITY_BY_ID, JAPAN_AIRPORTS } from '@/src/data/japanTravel';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { JapanItinerary } from '@/src/types/travel';

const AIRPORTS = [
  { code: 'KUL', name: 'Kuala Lumpur' }, { code: 'PEN', name: 'Penang' },
  { code: 'JHB', name: 'Johor Bahru' }, { code: 'BKI', name: 'Kota Kinabalu' },
  { code: 'KCH', name: 'Kuching' }, { code: 'SIN', name: 'Singapore Changi' },
  { code: 'BKK', name: 'Bangkok Suvarnabhumi' }, { code: 'DMK', name: 'Bangkok Don Mueang' },
  { code: 'ICN', name: 'Seoul Incheon' }, { code: 'TPE', name: 'Taipei Taoyuan' },
  { code: 'HKG', name: 'Hong Kong' }, ...JAPAN_AIRPORTS,
];

function AirportPicker({ field, label, value, onChange }: {
  field: string; label: string; value: string; onChange: (value: string) => void;
}) {
  return <div className="input-group budget-airport-picker">
    <label className="input-label" htmlFor={`trip-${field}-airport`}>{label}</label>
    <span className="input-control"><input id={`trip-${field}-airport`} type="text" list="budget-airports" value={value}
      placeholder="Search code or airport" autoComplete="off" onChange={event => onChange(event.currentTarget.value)} /></span>
  </div>;
}

function airportCity(value: string) {
  const airport = JAPAN_AIRPORTS.find(a => a.code === value.trim().toUpperCase());
  return airport ? CITY_BY_ID[airport.cityId].name : value || 'Not set';
}

export function TripAirportCard({ itinerary, onChange }: {
  itinerary: JapanItinerary; onChange: (update: LocalStorageUpdate<JapanItinerary>) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hasRoute = itinerary.departureAirport || itinerary.arrivalAirport || itinerary.exitAirport || itinerary.returnAirport;
  const summary = hasRoute
    ? `${itinerary.departureAirport || 'Departure'} → ${airportCity(itinerary.arrivalAirport)}${itinerary.exitAirport && itinerary.exitAirport !== itinerary.arrivalAirport ? ` · Leave ${airportCity(itinerary.exitAirport)}` : ''}${itinerary.returnAirport ? ` · Return ${itinerary.returnAirport}` : ''}`
    : 'Add your flight route';
  const closeDialog = () => {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  };

  return <section className="card travel-airport-card budget-flight-route" aria-label="Your flight route">
    <div className="budget-flight-summary">
      <div className="budget-flight-copy">
        <p className="budget-flight-title">{summary}</p>
        <p className="travel-itinerary-note">Route details do not change your budget.</p>
      </div>
      <button ref={triggerRef} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {hasRoute ? 'Edit route' : 'Add route'}
      </button>
    </div>
    {open ? (
      <BudgetDialog title="Your flight route" icon="flights" summary={hasRoute ? summary : 'Route details do not change your budget.'} onClose={closeDialog}>
        <div id="budget-flight-editor" className="travel-airport-grid">
          <datalist id="budget-airports">{AIRPORTS.map(airport => <option key={airport.code} value={airport.code}>{airport.name}</option>)}</datalist>
          {([
            ['departureAirport', 'departure', 'Departure airport'], ['arrivalAirport', 'arrival', 'Arrival airport'],
            ['exitAirport', 'exit', 'Leaving airport'], ['returnAirport', 'return', 'Return airport (optional)'],
          ] as const).map(([field, id, label]) => <AirportPicker key={field} field={id} label={label} value={itinerary[field]}
            onChange={value => onChange(current => ({ ...current, [field]: value }))} />)}
        </div>
        <p className="travel-itinerary-note budget-flight-dialog-note">Route details do not change your budget.</p>
      </BudgetDialog>
    ) : null}
  </section>;
}
