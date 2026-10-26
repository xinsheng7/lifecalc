import { useId, useLayoutEffect, useRef, useState } from 'react';
import './infoTooltip.css';

/** A top-layer tooltip positioned from its actual size, next to its trigger. */
export function InfoTooltip({ label, explanation, className = '' }: { label: string; explanation: string; className?: string }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const button = trigger.current, tip = popup.current;
    if (!visible || !button || !tip) return;
    tip.showPopover();
    const position = () => {
      const anchor = button.getBoundingClientRect(), box = tip.getBoundingClientRect();
      const left = Math.max(12, Math.min(anchor.left + anchor.width / 2 - box.width / 2, innerWidth - box.width - 12));
      const below = anchor.bottom + 8 + box.height <= innerHeight - 12;
      const top = Math.max(12, Math.min(below ? anchor.bottom + 8 : anchor.top - box.height - 8, innerHeight - box.height - 12));
      tip.style.left = `${left}px`; tip.style.top = `${top}px`;
      tip.dataset.side = below ? 'bottom' : 'top';
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(button); observer.observe(tip);
    window.addEventListener('scroll', position, true); window.addEventListener('resize', position);
    return () => { tip.hidePopover(); observer.disconnect(); window.removeEventListener('scroll', position, true); window.removeEventListener('resize', position); };
  }, [visible]);
  return <span className={`info-tooltip ${className}`} onMouseEnter={() => setVisible(true)} onMouseLeave={event => { if (!event.currentTarget.contains(document.activeElement)) setVisible(false); }}>
    <button ref={trigger} type="button" aria-label={label} aria-expanded={visible} aria-describedby={visible ? id : undefined} onFocus={() => setVisible(true)} onBlur={() => setVisible(false)} onClick={() => setVisible(true)} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setVisible(false); } }}>ⓘ</button>
    <span ref={popup} id={id} role="tooltip" popover="manual" className="info-tooltip-popover">{explanation}</span>
  </span>;
}
