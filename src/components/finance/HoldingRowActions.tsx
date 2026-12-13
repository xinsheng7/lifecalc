import { MoreHorizontal, Trash2, ArrowUp, ArrowDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface HoldingRowActionsProps {
  name: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canRemove: boolean;
  onMove: (direction: 'up' | 'down') => void;
  onRemove: () => void;
  conversions?: Array<{ label: string; onSelect: () => void }>;
}

function menuPosition(rect: DOMRect, count = 3) {
  const height = count * 44 + 12;
  const below = window.innerHeight - rect.bottom - 12, above = rect.top - 12;
  const upwards = height > below && above > below;
  const maxHeight = Math.max(0, upwards ? above : below);
  return {
    left: Math.max(8, Math.min(rect.right - 184, document.documentElement.clientWidth - 192)),
    top: upwards ? Math.max(8, rect.top - Math.min(height, maxHeight) - 4) : rect.bottom + 4,
    maxHeight,
  };
}

export function HoldingRowActions({ name, canMoveUp, canMoveDown, canRemove, onMove, onRemove, conversions = [] }: HoldingRowActionsProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<ReturnType<typeof menuPosition> | null>(null);
  const isOpen = position !== null;

  const close = (restoreFocus = false) => {
    setPosition(null);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!isOpen) return;
    (menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? menu.current)?.focus({ preventScroll: true });
    const dismiss = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setPosition(null);
    };
    const reposition = (event: Event) => {
      if (event.type === 'scroll' && event.target instanceof Node && menu.current?.contains(event.target)) return;
      const rect = trigger.current?.getBoundingClientRect();
      setPosition(rect && rect.bottom >= 0 && rect.top <= window.innerHeight ? menuPosition(rect, 3 + conversions.length) : null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setPosition(null); trigger.current?.focus({ preventScroll: true }); }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [isOpen, conversions.length]);

  return (
    <>
      <button ref={trigger} type="button" className="compact-actions-trigger" aria-label={`Actions for ${name}`} aria-haspopup="menu" aria-expanded={position !== null}
        onClick={() => {
          if (position) return close();
          setPosition(menuPosition(trigger.current!.getBoundingClientRect(), 3 + conversions.length));
        }}>
        <MoreHorizontal size={18} aria-hidden="true"/>
      </button>
      {position && createPortal(
        <div ref={menu} className="holding-row-menu scrollbar-subtle" role="menu" tabIndex={-1} aria-label={`Actions for ${name}`} style={position}
          onKeyDown={event => {
            if (event.key === 'Escape') { event.preventDefault(); close(true); }
            if (event.key === 'Tab') { close(true); return; }
            const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
            const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
            const next = event.key === 'ArrowDown' ? (index + 1) % buttons.length : event.key === 'ArrowUp' ? (index + buttons.length - 1) % buttons.length : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : null;
            if (next !== null) { event.preventDefault(); buttons[next]?.focus(); }
          }}>
          <button type="button" role="menuitem" disabled={!canMoveUp} aria-label={`Move ${name} up`} onClick={() => { onMove('up'); close(true); }}>Move up <ArrowUp size={16} aria-hidden="true"/></button>
          <button type="button" role="menuitem" disabled={!canMoveDown} aria-label={`Move ${name} down`} onClick={() => { onMove('down'); close(true); }}>Move down <ArrowDown size={16} aria-hidden="true"/></button>
          {conversions.map(action => <button key={action.label} type="button" role="menuitem" onClick={() => { action.onSelect(); close(true); }}>{action.label}</button>)}
          <button type="button" role="menuitem" className="holding-menu-remove" disabled={!canRemove} aria-label={`Remove ${name}`} onClick={() => {
            const row = trigger.current?.closest('tr, .holding-account');
            const next = (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector<HTMLButtonElement>('.compact-actions-trigger')
              ?? row?.closest('.cash-holdings-card')?.querySelector<HTMLButtonElement>('.view-mode-btn');
            close(); onRemove(); next?.focus();
          }}>Delete account <Trash2 size={16} aria-hidden="true"/></button>
        </div>, document.body,
      )}
    </>
  );
}
