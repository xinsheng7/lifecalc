import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function QuickActions({ onNavigate, travelContext = false }: { onNavigate: (path: string) => void; travelContext?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const fit = (event?: Event) => {
      if (event?.type === 'scroll' && event.target instanceof Node && menu.current?.contains(event.target)) return;
      const rect = trigger.current?.getBoundingClientRect(), element = menu.current;
      if (!rect || !element) return;
      const below = window.innerHeight - rect.bottom - 16, above = rect.top - 16;
      const upwards = below < Math.min(360, element.scrollHeight) && above > below;
      element.style.top = upwards ? 'auto' : 'calc(100% + 8px)';
      element.style.bottom = upwards ? 'calc(100% + 8px)' : 'auto';
      element.style.maxHeight = `${Math.max(0, Math.min(360, upwards ? above : below))}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', fit, true);
    return () => { window.removeEventListener('resize', fit); window.removeEventListener('scroll', fit, true); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrap.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return <div ref={wrap} className="quick-actions-wrap quick-actions-toolbar" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => {
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
    if (!open || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }}>
    <button ref={trigger} className="quick-actions-trigger" type="button" aria-expanded={open} aria-haspopup="menu" aria-controls="global-quick-actions" onClick={() => setOpen(previous => !previous)} onKeyDown={(event) => {
      if (!open && event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); }
    }}><span aria-hidden="true">+</span><strong>{travelContext ? 'Travel actions' : 'Quick actions'}</strong></button>
    {open ? <div ref={menu} id="global-quick-actions" className="quick-actions-menu scrollbar-subtle" role="menu" aria-label="Quick actions">
      <p>Quick actions</p>
      {[
        ...(travelContext ? [['Open trip expenses', '/travel/budget'], ['Add itinerary stop', '/travel/itinerary?addStop=1']] : []),
        ['Open parking records', '/parking-saman'], ['Manage subscriptions', '/finance/subscriptions'],
        ['Open planned purchases & trips', '/finance/timeline'], ['Open goal planner', '/goals'], ['Open trip budget', '/travel/budget'],
      ].map(([label, path]) => <button key={label} type="button" role="menuitem" onClick={() => {
        setOpen(false); trigger.current?.focus(); onNavigate(path);
        if (path.includes('addStop=1')) window.dispatchEvent(new Event('lifecalc.travel.add-stop'));
      }}>{label}<span aria-hidden="true">→</span></button>)}
    </div> : null}
  </div>;
}
