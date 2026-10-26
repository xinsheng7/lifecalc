import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { TravelStatus } from '@/src/components/travel/TravelStatus';
import { NumberInput } from '@/src/components/common/NumberInput';
import { TextInput } from '@/src/components/common/TextInput';
import { TravelMoneyInput } from '@/src/components/travel/TravelMoneyInput';
import { japanPlaceName } from '@/src/data/japanPlaceNames';
import { formatCurrency } from '@/src/utils/formatters';
import { openModalWithScrollLock } from '@/src/utils/scrollLock';
import type { ItineraryStop } from '@/src/types/travel';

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
  const rate = stop.estimatedNightlyStayMyr ?? nightlyCostMyr;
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
  const open = () => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : trigger.current;
    flushSync(() => { setDraft({ ...stop }); setEditSession(current => current + 1); });
    if (dialog.current && !dialog.current.open) {
      unlock.current = openModalWithScrollLock(dialog.current);
      dialog.current.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
    }
  };
  return <div className="japan-stop-content">
    <div className="japan-stop-summary-line">
      <span className="japan-night-count">{stop.nights} {stop.nights === 1 ? 'night' : 'nights'}</span>
      <TravelStatus icon={complete ? 'check' : 'pending'} pending={!complete}>{complete ? 'Ready' : 'Needs planning'}</TravelStatus>
      {datesAllocated ? <span className="japan-stop-days">{stop.nights > 0 ? `Day ${startDay} – Day ${startDay + stop.nights}` : `Day ${startDay} · day visit`}</span> : null}
    </div>
    {stop.highlights?.trim() ? <p className="japan-stop-highlights">{stop.highlights}</p> : null}
    {stop.nights > 0 ? <dl className="japan-stop-facts japan-stop-stay-row"><div><dt>Stay estimate <InfoTooltip label={`About stop ${index + 1}, ${cityName}, stay estimate`} explanation={`${stop.estimatedNightlyStayMyr === undefined ? 'Uses the budget’s nightly accommodation amount' : 'Uses your planned nightly amount'} for all rooms: ${String(rate)} × ${stop.nights} nights, in ringgit. This estimate never changes the budget.`} /></dt><dd style={{ whiteSpace: 'nowrap', fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(12, formatCurrency(rate * stop.nights).length)} * 1.7), 14px)` }}>{formatCurrency(rate * stop.nights)}</dd></div></dl> : null}
    <button ref={trigger} type="button" className="japan-stop-editor-trigger" aria-haspopup="dialog" aria-label={`Edit stop ${index + 1}, ${cityName}`} onClick={open}>Edit destination <span aria-hidden="true">›</span></button>
    <dialog ref={dialog} className="japan-stop-editor japan-stop-drawer" aria-labelledby={`edit-title-${stop.id}`} onCancel={event => { event.preventDefault(); cancel(); }} onClick={event => { if (event.target === event.currentTarget) { const r = event.currentTarget.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) cancel(); } }}>
      <form key={editSession} onSubmit={event => { event.preventDefault(); onChange({ nights: draft.nights, notes: draft.notes, arrivalMode: draft.arrivalMode, highlights: draft.highlights, estimatedNightlyStayMyr: draft.estimatedNightlyStayMyr }); close(); }}>
        <header className="japan-drawer-header"><div><p className="eyebrow">Edit destination</p><h2 id={`edit-title-${stop.id}`}>{japanPlaceName(stop.cityId)}</h2></div><button type="button" className="japan-button" aria-label="Close destination editor" onClick={cancel}>×</button></header>
        <div className="japan-drawer-body">
          <div className="japan-stop-fields" role="group" aria-label={`Stop ${index + 1}, ${cityName}, plan`}>
            <NumberInput id={`nights-${stop.id}`} label="Nights" value={draft.nights} integer min={0} suffix="nights" onChange={nights => updateDraft({ nights })} hint="0 = day visit. Dates remain unallocated when every stop has zero nights." />
            <TextInput id={`arrival-${stop.id}`} label="Arrival method" value={draft.arrivalMode ?? ''} placeholder={arrival} onChange={arrivalMode => updateDraft({ arrivalMode })} />
            <p className="travel-itinerary-note">{arrival}. Suggestions are not confirmed bookings.</p>
            <TextInput id={`sights-${stop.id}`} label="Main sights" value={draft.highlights ?? ''} placeholder="e.g. Asakusa, Shibuya, museums…" onChange={highlights => updateDraft({ highlights })} />
            <div className="input-group"><label className="input-label" htmlFor={`notes-${stop.id}`}>Plans</label><textarea id={`notes-${stop.id}`} rows={3} value={draft.notes} onChange={event => updateDraft({ notes: event.currentTarget.value })} placeholder="Restaurants, hotel area, activities…" /></div>
          </div>
          <section className="japan-drawer-accommodation" aria-label="Accommodation estimate"><h3>Accommodation</h3><dl className="japan-stop-facts japan-stop-stay-row"><div><dt>Estimated stay · all rooms</dt><dd style={{ fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(12, formatCurrency((draft.estimatedNightlyStayMyr ?? nightlyCostMyr) * draft.nights).length)} * 1.7), 16px)` }}>{formatCurrency((draft.estimatedNightlyStayMyr ?? nightlyCostMyr) * draft.nights)}</dd></div></dl>
            <label className="japan-stay-override"><input type="checkbox" checked={draft.estimatedNightlyStayMyr !== undefined} onChange={event => updateDraft({ estimatedNightlyStayMyr: event.currentTarget.checked ? nightlyCostMyr : undefined })} />Use a different nightly stay estimate</label>
            {draft.estimatedNightlyStayMyr !== undefined ? <TravelMoneyInput id={`stay-${stop.id}`} label="Nightly stay estimate" value={draft.estimatedNightlyStayMyr} currency="MYR" hint="Per night · all rooms. Planning only; not added to the budget." onChange={estimatedNightlyStayMyr => updateDraft({ estimatedNightlyStayMyr })} /> : null}
            <p className="travel-itinerary-note">Uses your budget’s nightly accommodation amount unless you set a custom estimate. Saving this plan never changes your budget.</p>
          </section>
        </div>
        <footer className="japan-drawer-footer"><button type="button" className="japan-button" onClick={cancel}>Cancel</button><button type="submit" className="japan-button japan-button-primary">Save changes</button></footer>
      </form>
    </dialog>
  </div>;
}
