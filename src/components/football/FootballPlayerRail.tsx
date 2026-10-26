import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent, ReactNode } from 'react';

/** A bounded carousel with whole cards, native touch scrolling and mouse dragging. */
export function FootballPlayerRail({ children, count }: { children: ReactNode; count: number }) {
  const shellRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; moved: boolean } | undefined>(undefined);
  const suppressClick = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [size, setSize] = useState({ card: 310, viewport: 318 });
  const [edges, setEdges] = useState({ previous: false, next: false, first: 0, visible: 1 });
  useLayoutEffect(() => {
    const shell = shellRef.current!, row = rowRef.current!;
    const edges = () => setEdges(previous => {
      const width = row.firstElementChild?.getBoundingClientRect().width ?? 310;
      const visible = Math.min(count, Math.max(1, Math.round((row.clientWidth + 8) / (width + 16))));
      const first = Math.min(count - visible, Math.max(0, Math.round(row.scrollLeft / (width + 16))));
      const next = { previous: row.scrollLeft > 1, next: row.scrollWidth - row.clientWidth - row.scrollLeft > 1, first, visible };
      return previous.previous === next.previous && previous.next === next.next && previous.first === first && previous.visible === visible ? previous : next;
    });
    const measure = () => {
      const available = Math.max(1, shell.clientWidth - 120);
      const visible = Math.min(count, 3, Math.max(1, Math.floor((available + 16) / 296)));
      const card = Math.min(310, (available - (visible - 1) * 16) / visible);
      const viewport = visible * card + (visible - 1) * 16 + 8;
      setSize(previous => previous.card === card && previous.viewport === viewport ? previous : { card, viewport });
      edges();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(shell); observer.observe(row);
    for (const child of row.children) observer.observe(child);
    row.addEventListener('scroll', edges, { passive: true });
    measure();
    return () => { observer.disconnect(); row.removeEventListener('scroll', edges); };
  }, [children, count]);
  const visible = Math.min(count, edges.visible);
  const lastPosition = Math.max(0, count - visible);
  const first = Math.min(edges.first, lastPosition);
  const range = (index: number) => `${index + 1}${visible > 1 ? `–${index + visible}` : ''} of ${count}`;
  const scrollToCard = (index: number) => {
    const row = rowRef.current!;
    const step = size.card + 16;
    const last = Math.max(0, Math.round((row.scrollWidth - row.clientWidth) / step));
    row.scrollTo({ left: Math.min(last, Math.max(0, index)) * step, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  const move = (direction: number) => scrollToCard(Math.round(rowRef.current!.scrollLeft / (size.card + 16)) + direction);
  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (current.moved) {
      suppressClick.current = true;
      setDragging(false);
      scrollToCard(Math.round(event.currentTarget.scrollLeft / (size.card + 16)));
    }
    drag.current = undefined;
  };
  return <div ref={shellRef} className="football-player-rail-shell"><div className="football-player-rail" style={{ '--player-card-width': `${size.card}px`, '--player-viewport-width': `${size.viewport}px`, width: `${size.viewport + 112}px` } as CSSProperties}>
    <button type="button" className="football-button football-player-arrow" aria-label="Previous player" disabled={!edges.previous} onClick={() => move(-1)}>‹</button>
    <div className="football-player-window"><div ref={rowRef} id="football-player-cards" className="football-player-row" role="region" aria-label="My player cards" tabIndex={0} data-dragging={dragging || undefined}
      onDragStart={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.target !== event.currentTarget) return;
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          if (event.key === 'Home') scrollToCard(0); else if (event.key === 'End') scrollToCard(Infinity); else move(event.key === 'ArrowRight' ? 1 : -1);
        }
      }}
      onPointerDownCapture={event => {
        suppressClick.current = false;
        if (event.pointerType !== 'mouse' || event.button !== 0 || (event.target as Element).closest('.football-star, .football-player-dot')) return;
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, moved: false };
      }}
      onPointerMove={event => {
        const current = drag.current;
        if (!current || current.id !== event.pointerId) return;
        const dx = event.clientX - current.x, dy = event.clientY - current.y;
        if (!current.moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
          current.moved = true; setDragging(true); event.currentTarget.setPointerCapture(event.pointerId);
        }
        if (current.moved) { event.preventDefault(); event.currentTarget.scrollLeft = current.left - dx; }
      }}
      onPointerUp={finishDrag} onPointerCancel={finishDrag}
      onClickCapture={event => { if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; } }}
    >{children}</div></div>
    <button type="button" className="football-button football-player-arrow" aria-label="Next player" disabled={!edges.next} onClick={() => move(1)}>›</button>
  </div><div className="football-player-navigation"><span className="football-player-range" role="status" aria-live="polite" aria-atomic="true">Showing {range(first)}</span>{lastPosition > 0 ? <div className="football-player-pagination" role="group" aria-label="Player positions">{Array.from({ length: lastPosition + 1 }, (_, index) => <button type="button" key={index} className="football-player-page-dot" aria-label={`Show ${visible === 1 ? 'player' : 'players'} ${range(index)}`} aria-controls="football-player-cards" aria-current={index === first ? 'true' : undefined} onClick={() => scrollToCard(index)}><span aria-hidden="true" /></button>)}</div> : null}</div></div>;
}
