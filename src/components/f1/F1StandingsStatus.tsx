import { useEffect, useId, useRef, useState } from 'react';
import type { F1Race, F1Resource } from '@/src/types/f1';
import { F1Icon } from './F1Icon';

const dateFormat = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
const timeFormat = new Intl.DateTimeFormat('en-MY', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' });

export function F1StandingsStatus({ resource, races, loading, error, label }: { resource?: F1Resource; races: F1Race[]; loading: boolean; error?: string; label: string }) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const data = resource?.data;
  // Snapshot reconciliation can include a newer session than the archive round.
  // Match its race to the calendar rather than attaching the old provider round.
  const race = data?.raceName
    ? races.find(row => row.name.toLowerCase() === data.raceName!.replace(/\s*·\s*Sprint$/i, '').toLowerCase())
    : races.find(row => row.round === data?.round);
  const raceName = data?.raceName ?? race?.name;
  const round = data?.raceName ? race?.round : data?.round;
  const compact = raceName ? `Through ${raceName.replace(/Grand Prix/gi, 'GP')}${round ? ` · R${round}` : ''}` : round ? `Through R${round}` : 'Published standings';
  const cached = Boolean(resource?.saved || error);
  const status = loading ? 'Checking' : resource ? cached ? 'Cached' : 'Checked' : 'Unavailable';
  const raceDate = data?.resultDate ?? (race ? `${race.date}T${race.time ?? '12:00:00Z'}` : undefined);
  const keep = () => clearTimeout(leaveTimer.current);
  const hide = () => { keep(); popoverRef.current?.hidePopover(); };
  const show = () => {
    keep();
    const popover = popoverRef.current, trigger = triggerRef.current;
    if (!popover || !trigger) return;
    popover.showPopover();
    const anchor = trigger.getBoundingClientRect(), box = popover.getBoundingClientRect();
    popover.style.left = `${Math.max(12, Math.min(anchor.left, innerWidth - box.width - 12))}px`;
    popover.style.top = `${Math.max(12, Math.min(anchor.bottom + box.height + 8 <= innerHeight ? anchor.bottom + 8 : anchor.top - box.height - 8, innerHeight - box.height - 12))}px`;
  };
  const leave = () => {
    keep();
    leaveTimer.current = setTimeout(() => {
      if (!pinned.current && document.activeElement !== triggerRef.current && !popoverRef.current?.contains(document.activeElement)) hide();
    }, 160);
  };
  useEffect(() => () => clearTimeout(leaveTimer.current), []);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && popoverRef.current?.contains(event.target)) return;
      popoverRef.current?.hidePopover();
    };
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => { window.removeEventListener('scroll', dismiss, true); window.removeEventListener('resize', dismiss); };
  }, [open]);
  return <>
    <button ref={triggerRef} type="button" className="f1-standings-status" aria-label={`${label} data details: ${compact}. ${status}`} aria-expanded={open} aria-controls={id}
      onPointerEnter={event => { if (event.pointerType === 'mouse') show(); }} onPointerLeave={leave}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) show(); }} onBlur={event => { if (!popoverRef.current?.contains(event.relatedTarget)) hide(); }}
      onClick={() => { if (pinned.current) hide(); else { show(); pinned.current = true; } }}>
      <span className="f1-standings-cache" role="img" aria-label={status}><F1Icon name={loading ? 'refresh' : !resource ? 'warning' : cached ? 'clock' : 'check'} className={loading ? 'f1-spinning' : ''} /></span><span className="f1-standings-through">{compact}</span>
    </button>
    <div ref={popoverRef} id={id} popover="auto" className="f1-standings-details scrollbar-hidden" role="region" aria-label={`${label} data details`} tabIndex={0}
      onToggle={event => { const visible = event.newState === 'open'; setOpen(visible); if (!visible) pinned.current = false; }}
      onPointerEnter={keep} onPointerLeave={leave} onBlur={event => { if (event.relatedTarget !== triggerRef.current && !event.currentTarget.contains(event.relatedTarget)) hide(); }}>
      <dl>
        <div><dt>Data status</dt><dd>{status}{cached ? ' · saved snapshot' : ''}</dd></div>
        <div><dt>Latest included result</dt><dd>{raceName ?? 'Race not supplied'}{round ? ` · Round ${round}` : ''}</dd></div>
        {raceDate ? <div><dt>Race date</dt><dd>{dateFormat.format(new Date(raceDate))} MYT</dd></div> : null}
        {data?.circuit ? <div><dt>Circuit</dt><dd>{data.circuit}</dd></div> : null}
        {resource ? <div><dt>Data checked</dt><dd>{dateFormat.format(new Date(resource.fetchedAt))} · {timeFormat.format(new Date(resource.fetchedAt))} MYT{cached ? ' · cached snapshot' : ''}</dd></div> : null}
        <div><dt>Source</dt><dd>{data?.source ?? (resource ? 'Jolpica' : 'Unavailable')}{data?.round && data.round !== round ? ` · provider round ${data.round}` : ''}</dd></div>
      </dl>
      {error || data?.warning ? <p>{error ?? data?.warning}</p> : null}
    </div>
  </>;
}
