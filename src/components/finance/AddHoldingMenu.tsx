import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';

interface AddHoldingMenuProps {
  hasEpf: boolean;
  onAddEpf: () => void;
  onAddFd: () => void;
  onAddStock: () => void;
  onAddCash: () => void;
}

function menuPosition(rect: DOMRect, count: number) {
  const width = Math.min(200, Math.max(0, document.documentElement.clientWidth - 16));
  const height = count * 44 + 12;
  const below = window.innerHeight - rect.bottom - 8;
  const above = rect.top - 8;
  const upwards = height > below && above > below;
  const available = Math.max(0, upwards ? above : below);
  return {
    width,
    left: Math.max(8, Math.min(rect.right - width, document.documentElement.clientWidth - width - 8)),
    top: upwards ? Math.max(8, rect.top - Math.min(height, available) - 4) : rect.bottom + 4,
    maxHeight: available,
  };
}

export function AddHoldingMenu({ hasEpf, onAddEpf, onAddFd, onAddStock, onAddCash }: AddHoldingMenuProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [position, setPosition] = useState<ReturnType<typeof menuPosition> | null>(null);
  const menuId = useId();
  const open = hovered || pinned;
  const count = hasEpf ? 3 : 4;
  const cancelClose = () => { if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; } };
  const place = () => { if (trigger.current) setPosition(menuPosition(trigger.current.getBoundingClientRect(), count)); };
  const close = (focus = false) => { cancelClose(); setHovered(false); setPinned(false); if (focus) trigger.current?.focus({ preventScroll: true }); };
  const leave = () => { cancelClose(); closeTimer.current = setTimeout(() => setHovered(false), 150); };

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!trigger.current?.contains(event.target as Node) && !menu.current?.contains(event.target as Node)) { setPinned(false); setHovered(false); } };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setHovered(false); setPinned(false); trigger.current?.focus({ preventScroll: true }); } };
    const reposition = () => { const rect = trigger.current?.getBoundingClientRect(); if (rect && rect.bottom >= 0 && rect.top <= window.innerHeight) setPosition(menuPosition(rect, count)); else { setPinned(false); setHovered(false); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true); };
  }, [open, count]);
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

  const actions = [
    ...(!hasEpf ? [{ label: 'Add EPF', action: onAddEpf }] : []),
    { label: 'Add FD', action: onAddFd },
    { label: 'Add Stock/Share', action: onAddStock },
    { label: 'Add place', action: onAddCash },
  ];
  return <>
    <button ref={trigger} className="holding-add-trigger" type="button" aria-label="Add holding" title="Add holding" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
      onPointerEnter={event => { if (event.pointerType === 'mouse') { cancelClose(); place(); setHovered(true); } }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') leave(); }}
      onClick={() => { place(); if (pinned) close(); else setPinned(true); }}
      onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); place(); setPinned(true); requestAnimationFrame(() => menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()); } }}>
      <Plus size={15} aria-hidden="true" />
      <span aria-hidden="true" className="holding-add-text">Add</span>
    </button>
    {open && position && createPortal(<div id={menuId} ref={menu} className="holding-add-menu" role="menu" aria-label="Add holding" style={position}
      onPointerEnter={event => { if (event.pointerType === 'mouse') { cancelClose(); setHovered(true); } }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') leave(); }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node) && event.relatedTarget !== trigger.current) { setPinned(false); setHovered(false); } }}
      onKeyDown={event => { const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]; const index = buttons.indexOf(document.activeElement as HTMLButtonElement); const next = event.key === 'ArrowDown' ? (index + 1) % buttons.length : event.key === 'ArrowUp' ? (index + buttons.length - 1) % buttons.length : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : null; if (next !== null) { event.preventDefault(); buttons[next]?.focus(); } }}>
      {actions.map(({ label, action }) => <button key={label} type="button" role="menuitem" onClick={() => { action(); close(true); }}>{label}</button>)}
    </div>, document.body)}
  </>;
}
