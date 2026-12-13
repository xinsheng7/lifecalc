import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

function menuPosition(rect: DOMRect) {
  const width = 184, height = 96;
  const bottomNav = document.querySelector<HTMLElement>('.mobile-bottom-nav');
  const navRect = bottomNav?.getBoundingClientRect();
  const bottom = navRect && navRect.height > 0 ? Math.min(window.innerHeight, navRect.top) : window.innerHeight;
  const below = bottom - rect.bottom - 8;
  const above = rect.top - 8;
  const upwards = height > below && above > below;
  const maxHeight = Math.max(0, upwards ? above : below);
  return { left: Math.max(8, Math.min(rect.right - width, document.documentElement.clientWidth - width - 8)), top: upwards ? Math.max(8, rect.top - Math.min(height, maxHeight) - 4) : rect.bottom + 4, maxHeight };
}

export function PurchaseHistoryActions({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<ReturnType<typeof menuPosition> | null>(null);
  const open = position !== null;
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const dismiss = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setPosition(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setPosition(null); trigger.current?.focus({ preventScroll: true }); } };
    const focusOutside = (event: FocusEvent) => { if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setPosition(null); };
    const reposition = () => { const rect = trigger.current?.getBoundingClientRect(); setPosition(rect && rect.bottom >= 0 && rect.top <= window.innerHeight ? menuPosition(rect) : null); };
    document.addEventListener('pointerdown', dismiss); document.addEventListener('keydown', escape); document.addEventListener('focusin', focusOutside); window.addEventListener('resize', reposition); window.addEventListener('scroll', reposition, true);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape); document.removeEventListener('focusin', focusOutside); window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true); };
  }, [open]);
  return <><button ref={trigger} type="button" className="purchase-history-more" aria-label={`Actions for purchase ${name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setPosition(open ? null : menuPosition(trigger.current!.getBoundingClientRect()))}><MoreHorizontal size={18} aria-hidden="true"/></button>
    {position && createPortal(<div ref={menu} className="holding-row-menu" role="menu" aria-label={`Actions for purchase ${name}`} style={position} onKeyDown={event => { const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')]; const index = buttons.indexOf(document.activeElement as HTMLButtonElement); const next = event.key === 'ArrowDown' ? (index + 1) % buttons.length : event.key === 'ArrowUp' ? (index + buttons.length - 1) % buttons.length : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : null; if (next !== null) { event.preventDefault(); buttons[next]?.focus(); } }}>
      <button type="button" role="menuitem" onClick={() => { setPosition(null); onEdit(); }}><Pencil size={16} aria-hidden="true"/> Edit purchase</button>
      <button type="button" role="menuitem" className="holding-menu-remove" onClick={() => { setPosition(null); onDelete(); trigger.current?.focus({ preventScroll: true }); }}><Trash2 size={16} aria-hidden="true"/> Delete purchase</button>
    </div>, document.body)}
  </>;
}
