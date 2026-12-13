import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { MapPin, Minus, Pencil, Plus, Train } from 'lucide-react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { TextInput } from '@/src/components/common/TextInput';
import { TravelMoneyInput } from '@/src/components/travel/TravelMoneyInput';
import { japanPlaceName } from '@/src/data/japanPlaceNames';
import { formatCurrency } from '@/src/utils/formatters';
import { openModalWithScrollLock } from '@/src/utils/scrollLock';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';
import type { ItineraryStop } from '@/src/types/travel';
import { googlePlaceUrl } from '@/src/utils/travelPlaces';

export function JapanStopDetails({ stop, index, cityName, startDay, datesAllocated = true, nightlyCostMyr, arrival, onChange }: {
  stop: ItineraryStop; index: number; cityName: string; startDay: number; datesAllocated?: boolean; nightlyCostMyr: number;
  arrival: string; onChange: (fields: Partial<ItineraryStop>) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const unlock = useRef<(() => void) | undefined>(undefined);
  const [draft, setDraft] = useState(stop);
  const [editSession, setEditSession] = useState(0);
  const complete = datesAllocated && Boolean(stop.arrivalMode?.trim()) && Boolean(stop.highlights?.trim());
  const dirty = JSON.stringify(draft) !== JSON.stringify(stop);
  const updateDraft = (fields: Partial<ItineraryStop>) => setDraft(current => ({ ...current, ...fields }));
  useEffect(() => () => unlock.current?.(), []);
  const close = () => {
    dialog.current?.close();
    unlock.current?.(); unlock.current = undefined;
    (returnFocus.current?.isConnected ? returnFocus.current : trigger.current)?.focus({ preventScroll: true });
  };
  const cancel = () => { if (!dirty || window.confirm('Discard unsaved destination changes?')) close(); };
  const backdropDismiss = useDialogBackdropDismiss(cancel);
  const open = () => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : trigger.current;
    flushSync(() => { setDraft({ ...stop }); setEditSession(current => current + 1); });
    if (dialog.current && !dialog.current.open) {
      unlock.current = openModalWithScrollLock(dialog.current);
      dialog.current.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
    }
  };
  const hasPreviewDetails = Boolean(stop.highlights?.trim() || stop.arrivalMode?.trim() || stop.notes.trim());
  return <div className="japan-stop-content">
    <div className="japan-stop-summary-line">
      <div className="japan-night-stepper" onClick={event => event.stopPropagation()}>
        <button type="button" className="japan-night-step-btn" disabled={stop.nights <= 0} aria-label={`Decrease nights in ${cityName}`} onClick={() => onChange({ nights: Math.max(0, stop.nights - 1) })}><Minus size={12} aria-hidden="true" /></button>
        <span className="japan-night-count">{stop.nights} {stop.nights === 1 ? 'night' : 'nights'}</span>
        <button type="button" className="japan-night-step-btn" aria-label={`Increase nights in ${cityName}`} onClick={() => onChange({ nights: stop.nights + 1 })}><Plus size={12} aria-hidden="true" /></button>
      </div>
      {datesAllocated ? <span className="japan-stop-days">{stop.nights > 0 ? `Day ${startDay}–${startDay + stop.nights}` : `Day ${startDay}`}</span> : null}
      {complete ? <span className="japan-stop-ready-dot" title="Stop planned" aria-label="Ready" /> : null}
      {stop.places?.length ? <span className="japan-stop-places-badge">{stop.places.length} {stop.places.length === 1 ? 'pin' : 'pins'}</span> : null}
      <button ref={trigger} type="button" className="japan-stop-editor-trigger" aria-haspopup="dialog" aria-label={`Edit stop ${index + 1}, ${cityName}`} onClick={event => { event.stopPropagation(); open(); }}><Pencil size={12} aria-hidden="true" /><span>Edit</span></button>
    </div>
    {hasPreviewDetails ? <div className="japan-stop-preview-lines">
      {stop.highlights?.trim() ? <p className="japan-stop-highlights"><MapPin size={12} aria-hidden="true" /><span>{stop.highlights}</span></p> : null}
      {stop.arrivalMode?.trim() ? <p className="japan-stop-arrival-line"><Train size={12} aria-hidden="true" /><span>{stop.arrivalMode}</span></p> : null}
      {stop.notes.trim() ? <p className="japan-stop-notes-preview">{stop.notes}</p> : null}
    </div> : null}
    <dialog ref={dialog} className="japan-stop-editor japan-stop-drawer" aria-labelledby={`edit-title-${stop.id}`} onCancel={event => { event.preventDefault(); cancel(); }} {...backdropDismiss}>
      <form key={editSession} onSubmit={event => { event.preventDefault(); onChange({ nights: draft.nights, notes: draft.notes, arrivalMode: draft.arrivalMode, highlights: draft.highlights, estimatedNightlyStayMyr: draft.estimatedNightlyStayMyr, ...(draft.places === undefined ? {} : { places: draft.places }) }); close(); }}>
        <header className="japan-drawer-header"><div><p className="eyebrow">Edit destination</p><h2 id={`edit-title-${stop.id}`}>{japanPlaceName(stop.cityId)}</h2></div><button type="button" className="japan-button" aria-label="Close destination editor" onClick={cancel}>×</button></header>
        <div className="japan-drawer-body">
          <div className="japan-stop-fields" role="group" aria-label={`Stop ${index + 1}, ${cityName}, plan`}>
            <NumberInput id={`nights-${stop.id}`} label="Nights" value={draft.nights} integer min={0} suffix="nights" onChange={nights => updateDraft({ nights })} hint="0 = day visit." />
            <TextInput id={`arrival-${stop.id}`} label="Arrival method" value={draft.arrivalMode ?? ''} placeholder={arrival} onChange={arrivalMode => updateDraft({ arrivalMode })} />
            <TextInput id={`sights-${stop.id}`} label="Main sights" value={draft.highlights ?? ''} placeholder="e.g. Asakusa, Shibuya, museums…" onChange={highlights => updateDraft({ highlights })} />
            <div className="input-group"><label className="input-label" htmlFor={`notes-${stop.id}`}>Plans</label><textarea id={`notes-${stop.id}`} rows={3} value={draft.notes} onChange={event => updateDraft({ notes: event.currentTarget.value })} placeholder="Restaurants, hotel area, activities…" /></div>
          </div>
          {draft.places?.length ? <section className="japan-drawer-places" aria-label="Saved places"><h3>Saved places</h3>{draft.places.map((place, placeIndex) => <div className="japan-saved-place-row" key={place.id}><TextInput id={`place-label-${stop.id}-${place.id}`} label={`Your label for saved place ${placeIndex + 1}`} value={place.label} placeholder="Saved place" onChange={label => updateDraft({ places: draft.places?.map(item => item.id === place.id ? { ...item, label } : item) })} /><p className="travel-itinerary-note">{datesAllocated && place.dayOffset !== undefined && place.dayOffset <= draft.nights ? `Day ${startDay + place.dayOffset}` : 'Unscheduled'}</p><a href={googlePlaceUrl(place.placeId, place.query)} target="_blank" rel="noreferrer">Open in Google Maps ↗</a><button type="button" className="japan-button" onClick={() => { if (window.confirm('Remove this saved place from this destination?')) updateDraft({ places: draft.places?.filter(item => item.id !== place.id) }); }}>Remove saved place {placeIndex + 1}</button></div>)}</section> : null}
          <section className="japan-drawer-accommodation" aria-label="Accommodation estimate"><h3>Accommodation</h3><dl className="japan-stop-facts japan-stop-stay-row"><div><dt>Estimated stay · all rooms</dt><dd style={{ fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(12, formatCurrency((draft.estimatedNightlyStayMyr ?? nightlyCostMyr) * draft.nights).length)} * 1.7), 16px)` }}>{formatCurrency((draft.estimatedNightlyStayMyr ?? nightlyCostMyr) * draft.nights)}</dd></div></dl>
            <label className="japan-stay-override"><input type="checkbox" checked={draft.estimatedNightlyStayMyr !== undefined} onChange={event => updateDraft({ estimatedNightlyStayMyr: event.currentTarget.checked ? nightlyCostMyr : undefined })} />Use a different nightly stay estimate</label>
            {draft.estimatedNightlyStayMyr !== undefined ? <TravelMoneyInput id={`stay-${stop.id}`} label="Nightly stay estimate" value={draft.estimatedNightlyStayMyr} currency="MYR" hint="Per night · all rooms. Planning only; not added to the budget." onChange={estimatedNightlyStayMyr => updateDraft({ estimatedNightlyStayMyr })} /> : null}
          </section>
        </div>
        <footer className="japan-drawer-footer"><button type="button" className="japan-button" onClick={cancel}>Cancel</button><button type="submit" className="japan-button japan-button-primary">Save changes</button></footer>
      </form>
    </dialog>
  </div>;
}
