import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import './infoTooltip.css';

/** A top-layer tooltip positioned from its actual size, next to its trigger. */
export function InfoTooltip({ label, explanation, className = '', trigger, prefer = 'auto' }: { label: string; explanation: ReactNode; className?: string; trigger?: ReactNode; prefer?: 'auto' | 'below' | 'side' }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const button = triggerRef.current, tip = popup.current;
    if (!visible || !button || !tip) return;
    tip.showPopover?.();
    const position = () => {
      // Use layout dimensions: the entry animation may temporarily scale the visual bounds.
      const anchor = button.getBoundingClientRect(), box = { width: tip.offsetWidth, height: tip.offsetHeight };
      const fitsBelow = anchor.bottom + 8 + box.height <= innerHeight - 12;
      const fitsLeft = anchor.left - 8 - box.width >= 12;
      const fitsRight = anchor.right + 8 + box.width <= innerWidth - 12;
      const side = prefer === 'side' ? fitsRight ? 'right' : fitsLeft ? 'left' : fitsBelow ? 'bottom' : 'top' : prefer === 'below' ? fitsBelow ? 'bottom' : fitsLeft ? 'left' : 'top' : fitsBelow ? 'bottom' : 'top';
      const preferredLeft = side === 'left' ? anchor.left - box.width - 8 : side === 'right' ? anchor.right + 8 : anchor.left + anchor.width / 2 - box.width / 2;
      const left = Math.max(12, Math.min(preferredLeft, innerWidth - box.width - 12));
      const top = side === 'left' || side === 'right' ? Math.max(12, Math.min(anchor.top + anchor.height / 2 - box.height / 2, innerHeight - box.height - 12)) : Math.max(12, Math.min(side === 'bottom' ? anchor.bottom + 8 : anchor.top - box.height - 8, innerHeight - box.height - 12));
      tip.style.left = `${Math.round(left)}px`; tip.style.top = `${Math.round(top)}px`;
      tip.dataset.side = side;
    };
    position();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    observer?.observe(button); observer?.observe(tip);
    window.addEventListener('scroll', position, true); window.addEventListener('resize', position);
    return () => { tip.hidePopover?.(); observer?.disconnect(); window.removeEventListener('scroll', position, true); window.removeEventListener('resize', position); };
  }, [visible, prefer]);
  return <span className={`info-tooltip ${className}`} onMouseEnter={() => setVisible(true)} onMouseLeave={event => { if (!event.currentTarget.contains(document.activeElement)) setVisible(false); }}>
    <button ref={triggerRef} type="button" aria-label={label} aria-expanded={visible} aria-describedby={visible ? id : undefined} onFocus={() => setVisible(true)} onBlur={() => setVisible(false)} onClick={() => setVisible(true)} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setVisible(false); } }}>{trigger ?? 'ⓘ'}</button>
    <span ref={popup} id={id} role="tooltip" popover="manual" className="info-tooltip-popover">{explanation}</span>
  </span>;
}
