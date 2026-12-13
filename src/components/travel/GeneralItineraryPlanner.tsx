import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { NumberInput } from '@/src/components/common/NumberInput';
import type { GeneralItineraryStop } from '@/src/types/travel';
import { formatCurrency } from '@/src/utils/formatters';

interface GeneralItineraryPlannerProps {
  destinationName: string;
  budgetNights: number;
  stops: GeneralItineraryStop[];
  onChange: (next: GeneralItineraryStop[]) => void;
  onSyncBudgetNights: (nights: number) => void;
}

interface StopDraft {
  id: string | null;
  placeName: string;
  nights: number;
  activities: string;
  notes: string;
  estimatedCostMyr: number;
}

export function GeneralItineraryPlanner({
  destinationName,
  budgetNights,
  stops,
  onChange,
  onSyncBudgetNights,
}: GeneralItineraryPlannerProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [draft, setDraft] = useState<StopDraft>({
    id: null,
    placeName: '',
    nights: 2,
    activities: '',
    notes: '',
    estimatedCostMyr: 0,
  });

  const totalNights = stops.reduce((sum, s) => sum + s.nights, 0);
  const totalEstCost = stops.reduce((sum, s) => sum + (s.estimatedCostMyr ?? 0), 0);

  const openAdd = () => {
    setFormError('');
    setDraft({
      id: null,
      placeName: '',
      nights: 2,
      activities: '',
      notes: '',
      estimatedCostMyr: 0,
    });
    setDrawerOpen(true);
  };

  const openEdit = (stop: GeneralItineraryStop) => {
    setFormError('');
    setDraft({
      id: stop.id,
      placeName: stop.placeName,
      nights: stop.nights,
      activities: stop.activities,
      notes: stop.notes,
      estimatedCostMyr: stop.estimatedCostMyr ?? 0,
    });
    setDrawerOpen(true);
  };

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.placeName.trim()) {
      setFormError('Enter a city, area, or destination name.');
      return;
    }
    const cleanStop: GeneralItineraryStop = {
      id: draft.id ?? (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `gstop-${crypto.randomUUID()}`
        : `gstop-${Date.now()}`),
      placeName: draft.placeName.trim().slice(0, 120),
      nights: Math.max(0, Math.round(draft.nights)),
      activities: draft.activities.trim().slice(0, 400),
      notes: draft.notes.trim().slice(0, 500),
      ...(draft.estimatedCostMyr > 0 ? { estimatedCostMyr: Math.round(draft.estimatedCostMyr * 100) / 100 } : {}),
    };
    if (draft.id) {
      onChange(stops.map(s => (s.id === draft.id ? cleanStop : s)));
    } else {
      onChange([...stops, cleanStop]);
    }
    setDrawerOpen(false);
  };

  const moveStop = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= stops.length) return;
    const next = [...stops];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const stopsWithDays = stops.reduce<Array<{ stop: GeneralItineraryStop; startDay: number; endDay: number }>>(
    (acc, stop) => {
      const startDay = acc.length === 0 ? 1 : acc[acc.length - 1].endDay;
      const endDay = stop.nights > 0 ? startDay + stop.nights : startDay;
      acc.push({ stop, startDay, endDay });
      return acc;
    },
    [],
  );

  return (
    <section className="travel-general-itinerary" aria-labelledby="general-itinerary-title">
      <div className="card-header">
        <div>
          <p className="eyebrow">Destination route</p>
          <h2 id="general-itinerary-title">{destinationName || 'Trip'} itinerary</h2>
        </div>
        <div className="travel-general-actions">
          {stops.length > 0 && totalNights !== budgetNights && (
            <button
              type="button"
              className="ui-button ui-secondary"
              onClick={() => onSyncBudgetNights(totalNights)}
            >
              Sync budget to {totalNights} {totalNights === 1 ? 'night' : 'nights'}
            </button>
          )}
          <button type="button" className="ui-button ui-primary" onClick={openAdd}>
            <Plus size={15} aria-hidden="true" />
            <span>Add stop</span>
          </button>
        </div>
      </div>

      <dl className="travel-general-summary">
        <div>
          <dt>Planned stops</dt>
          <dd>{stops.length}</dd>
        </div>
        <div>
          <dt>Itinerary nights</dt>
          <dd>{totalNights} of {budgetNights} budgeted</dd>
        </div>
        {totalEstCost > 0 && (
          <div>
            <dt>Estimated stop costs</dt>
            <dd>{formatCurrency(totalEstCost)}</dd>
          </div>
        )}
      </dl>

      {stopsWithDays.length > 0 ? (
        <ol className="travel-general-stop-list">
          {stopsWithDays.map(({ stop, startDay, endDay }, index) => {
            const dayLabel = stop.nights > 0 ? `Days ${startDay}–${endDay}` : `Day ${startDay} visit`;
            const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              destinationName ? `${stop.placeName} ${destinationName}` : stop.placeName,
            )}`;
            return (
              <li key={stop.id} className="travel-general-stop-card">
                <div className="travel-general-stop-head">
                  <div className="travel-general-stop-title">
                    <span className="travel-day-badge">{dayLabel}</span>
                    <h3>{stop.placeName}</h3>
                    <span className="travel-nights-pill">
                      {stop.nights === 0 ? 'Day trip' : `${stop.nights} ${stop.nights === 1 ? 'night' : 'nights'}`}
                    </span>
                  </div>
                  <div className="travel-general-stop-controls">
                    <a
                      href={mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ui-icon-button"
                      aria-label={`Open ${stop.placeName} in Google Maps`}
                      title="Open in Google Maps"
                    >
                      <MapPin size={15} aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      className="ui-icon-button"
                      aria-label={`Move ${stop.placeName} up`}
                      disabled={index === 0}
                      onClick={() => moveStop(index, -1)}
                    >
                      <ArrowUp size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="ui-icon-button"
                      aria-label={`Move ${stop.placeName} down`}
                      disabled={index === stops.length - 1}
                      onClick={() => moveStop(index, 1)}
                    >
                      <ArrowDown size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="ui-icon-button"
                      aria-label={`Edit ${stop.placeName}`}
                      onClick={() => openEdit(stop)}
                    >
                      <Pencil size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="ui-icon-button"
                      aria-label={`Remove ${stop.placeName}`}
                      onClick={() => onChange(stops.filter(s => s.id !== stop.id))}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {stop.activities && <p className="travel-general-stop-activities">{stop.activities}</p>}
                {stop.notes && <p className="travel-general-stop-notes">{stop.notes}</p>}
                {stop.estimatedCostMyr !== undefined && stop.estimatedCostMyr > 0 && (
                  <small className="travel-general-stop-cost">
                    Estimated local cost: {formatCurrency(stop.estimatedCostMyr)}
                  </small>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="travel-general-empty">
          <p className="ui-empty-state">
            Plan stops for any destination (Taiwan, Korea, Thailand, Europe, or Malaysia). Add your first city or highlight to map out days and nights.
          </p>
          <a
            className="ui-button ui-secondary"
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destinationName || 'travel')}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>Explore {destinationName || 'destination'} on Google Maps</span>
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        </div>
      )}

      <AppDrawer
        open={drawerOpen}
        title={draft.id ? 'Edit itinerary stop' : 'Add itinerary stop'}
        subtitle={destinationName || 'Trip itinerary'}
        onClose={() => setDrawerOpen(false)}
        onSubmit={handleSave}
        footer={<DrawerActions onCancel={() => setDrawerOpen(false)} label={draft.id ? 'Save stop' : 'Add stop'} />}
      >
        <div className="ui-fields">
          {formError && <p className="input-error" role="alert">{formError}</p>}
          <label htmlFor="gen-stop-name">
            City, district, or stop name
            <input
              id="gen-stop-name"
              type="text"
              required
              maxLength={120}
              placeholder="e.g. Taipei Ximending, Jiufen, Seoul Myeongdong, Penang George Town"
              value={draft.placeName}
              onChange={e => { const placeName = e.currentTarget.value; setDraft(c => ({ ...c, placeName })); }}
            />
          </label>
          <NumberInput
            id="gen-stop-nights"
            label="Nights staying (0 for day trip)"
            value={draft.nights}
            integer
            min={0}
            onChange={nights => setDraft(c => ({ ...c, nights: Math.min(60, Math.max(0, nights)) }))}
          />
          <label htmlFor="gen-stop-activities">
            Planned highlights and activities
            <textarea
              id="gen-stop-activities"
              rows={3}
              maxLength={400}
              placeholder="e.g. Night market, museum, coastal train, cafe hopping"
              value={draft.activities}
              onChange={e => { const activities = e.currentTarget.value; setDraft(c => ({ ...c, activities })); }}
            />
          </label>
          <label htmlFor="gen-stop-notes">
            Hotel or transit notes (optional)
            <textarea
              id="gen-stop-notes"
              rows={2}
              maxLength={500}
              placeholder="e.g. Near MRT station, check-in 3pm"
              value={draft.notes}
              onChange={e => { const notes = e.currentTarget.value; setDraft(c => ({ ...c, notes })); }}
            />
          </label>
          <NumberInput
            id="gen-stop-cost"
            label="Estimated stop cost (MYR, optional)"
            value={draft.estimatedCostMyr}
            prefix="RM"
            min={0}
            step={50}
            onChange={estimatedCostMyr => setDraft(c => ({ ...c, estimatedCostMyr }))}
          />
        </div>
      </AppDrawer>
    </section>
  );
}
