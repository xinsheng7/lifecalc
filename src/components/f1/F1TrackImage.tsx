import { LoadingImage } from '../common/LoadingIndicator';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { openModalWithScrollLock } from '@/src/utils/scrollLock';
import tracks from '@/src/data/f1Tracks.json';
import { trackFacts } from '@/src/data/f1TrackFacts';
import { F1Icon } from './F1Icon';
import { F1TrackWinners } from './F1TrackWinners';

// Compact, non-interactive outline for the linked upcoming-race summary.
export function F1TrackOutline({ id, name }: { id?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const src = (tracks as Record<string, string>)[id ?? '']?.replace('/tracks/', '/tracks_outline/');
  return src && !failed ? <LoadingImage className="f1-summary-track" src={src} alt={`${name} track layout`} width={128} height={80} loading="lazy" decoding="async" onError={() => setFailed(true)} /> : null;
}

export function F1TrackImage({ id, name, tooltipSide = 'left' }: { id?: string; name: string; tooltipSide?: 'left' | 'right' }) {
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const [preview, setPreview] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const titleId = useId();
  const tooltipId = useId();
  const src = (tracks as Record<string, string>)[id ?? ''];
  const facts = trackFacts[id ?? ''];
  const keepPreview = () => clearTimeout(leaveTimer.current);
  const leavePreview = () => { keepPreview(); leaveTimer.current = setTimeout(() => {
    if (!tooltipRef.current?.contains(document.activeElement)) setPreview(false);
  }, 160); };
  useEffect(() => () => clearTimeout(leaveTimer.current), []);

  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    const trigger = triggerRef.current;
    if (!preview || open || !tooltip || !trigger) return;
    tooltip.showPopover();
    const anchor = trigger.getBoundingClientRect();
    const box = tooltip.getBoundingClientRect();
    const fitsLeft = tooltipSide === 'left' && anchor.left >= box.width + 24;
    const fitsRight = anchor.right + box.width + 24 <= innerWidth;
    const fitsBelow = anchor.bottom + box.height + 24 <= innerHeight;
    const side = fitsLeft ? 'left' : fitsRight ? 'right' : fitsBelow ? 'bottom' : 'top';
    const left = Math.max(12, Math.min(fitsLeft ? anchor.left - box.width - 12 : fitsRight ? anchor.right + 12 : anchor.left, innerWidth - box.width - 12));
    const top = Math.max(12, Math.min(fitsLeft || fitsRight ? anchor.top + anchor.height / 2 - box.height / 2 : fitsBelow ? anchor.bottom + 12 : anchor.top - box.height - 12, innerHeight - box.height - 12));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    tooltip.style.setProperty('--f1-tooltip-arrow-x', `${Math.max(12, Math.min(anchor.left + anchor.width / 2 - left, box.width - 12))}px`);
    tooltip.style.setProperty('--f1-tooltip-arrow-y', `${Math.max(12, Math.min(anchor.top + anchor.height / 2 - top, box.height - 12))}px`);
    tooltip.dataset.side = side;
    const hide = (event?: Event) => { if (event?.type === 'scroll' && event.target instanceof Node && tooltip.contains(event.target)) return; setPreview(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('keydown', escape);
    return () => {
      tooltip.hidePopover();
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('keydown', escape);
    };
  }, [preview, open, tooltipSide]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    dialog.querySelector<HTMLButtonElement>('.f1-button')?.focus({ preventScroll: true });
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [open, enlarged]);

  useLayoutEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const unlock = openModalWithScrollLock(dialog);
    return () => { dialog?.close(); unlock(); };
  }, [open]);

  if (!src || failed) return <span className="f1-track-image"><span className="f1-track-unavailable"><F1Icon name="flag" /><small>Layout unavailable</small></span></span>;
  return <>
    <button ref={triggerRef} type="button" className="f1-track-image f1-track-button" aria-label={`Explore ${name} circuit`} aria-haspopup="dialog" aria-describedby={preview && !open ? tooltipId : undefined}
      onPointerEnter={event => { keepPreview(); if (event.pointerType === 'mouse' && matchMedia('(hover: hover)').matches) setPreview(true); }}
      onPointerLeave={leavePreview} onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setPreview(true); }} onBlur={event => { if (!tooltipRef.current?.contains(event.relatedTarget)) setPreview(false); }}
      onClick={() => { keepPreview(); setPreview(false); setEnlarged(false); setOpen(true); }}>
      <LoadingImage src={src} alt={`${name} track layout`} width={132} height={88} loading="lazy" decoding="async" onError={() => { setFailed(true); setOpen(false); setPreview(false); }} />
    </button>
    <div ref={tooltipRef} id={tooltipId} popover="manual" role="tooltip" className="f1-track-tooltip" onPointerEnter={keepPreview} onPointerLeave={leavePreview} onFocus={keepPreview} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== triggerRef.current) setPreview(false); }}>
      <div className="f1-track-tooltip-body scrollbar-hidden" tabIndex={0}>
      <strong>{name}</strong><p>{facts?.summary ?? 'Explore the circuit layout and available track information.'}</p>
      {facts ? <small>{facts.length} · First F1 GP {facts.debut}</small> : null}<span>Click for circuit details</span>
      </div>
    </div>
    <dialog ref={dialogRef} className={`f1-track-preview${enlarged ? ' f1-track-enlarged' : ' f1-track-details'}`} aria-labelledby={titleId} onClose={() => setOpen(false)} onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) event.currentTarget.close();
    }}>
      <div className="f1-track-preview-heading"><div><small>{enlarged ? 'Circuit layout' : 'Explore the circuit'}</small><h2 id={titleId}>{name}</h2></div><button type="button" aria-label="Close track preview" autoFocus onClick={() => dialogRef.current?.close()}><F1Icon name="close" /></button></div>
      <div ref={bodyRef} className="f1-track-modal-body scrollbar-subtle" role="region" aria-label={enlarged ? 'Enlarged circuit layout' : 'Circuit information'} tabIndex={0}>
        {open ? enlarged ? <>
          <LoadingImage className="f1-track-preview-image" src={src} alt={`${name} enlarged track layout`} />
          <button className="f1-button" type="button" onClick={() => setEnlarged(false)}>Back to circuit details</button>
        </> : <div className="f1-track-information">
          <div className="f1-track-story">
            <section className="f1-track-overview" aria-label="Circuit overview">
              <h3>Circuit overview</h3>
              <div className="f1-track-layout-card"><LoadingImage className="f1-track-preview-image" src={src} alt={`${name} circuit overview`} /><button className="f1-button f1-track-enlarge" type="button" onClick={() => setEnlarged(true)}>Enlarge track layout</button></div>
              {facts ? <><dl className="f1-track-metrics"><div><dt>Lap length</dt><dd>{facts.length}</dd></div><div><dt>First F1 Grand Prix</dt><dd>{facts.debut}</dd></div></dl><p className="f1-track-type">{facts.type}</p></> : null}
            </section>
            {facts ? <>
              <section aria-label="Unique characteristics"><h3>What makes it special</h3><p>{facts.summary}</p><ul>{facts.features.map(feature => <li key={feature}>{feature}</li>)}</ul></section>
              <section aria-label="Track history and design"><h3>History &amp; design</h3>{facts.designer ? <p><strong>Design: </strong>{facts.designer}</p> : null}<p>{facts.history}</p></section>
              <footer className="f1-track-sources"><span>Explore more</span>{facts.sources.map(source => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{source.label} ↗</a>)}<small className="f1-track-note">Current layout facts · historical seasons may use a different configuration.</small></footer>
            </> : <p>Detailed facts aren’t available for this circuit yet. You can still explore the track layout.</p>}
          </div>
          {id ? <F1TrackWinners key={id} circuitId={id} /> : null}
        </div> : null}
      </div>
    </dialog>
  </>;
}
