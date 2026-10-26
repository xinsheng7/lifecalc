import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, HTMLAttributes, PointerEvent, ReactNode } from 'react';
import type { CashHolding } from '@/src/types/finance';

interface Slot { id: string; top: number; height: number; anchor: number }
interface Preview { id: string; targetId: string; offsets: Record<string, number>; top: number; height: number }

function scrollOwner(element: HTMLElement) {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return document.scrollingElement as HTMLElement;
}

/** Preview only transforms existing rows; financial records change on drop only. */
export function useHoldingSort(holdings: CashHolding[], onReorder: (id: string, targetId: string) => void) {
  const root = useRef<HTMLDivElement>(null);
  const attachRoot = useCallback((element: HTMLDivElement | null) => { root.current = element; }, []);
  const helpId = useId();
  const frame = useRef<number | undefined>(undefined);
  const drag = useRef<{ id: string; targetId: string; pointerId: number; handle: HTMLButtonElement; startY: number; y: number; grabOffset: number; slots: Slot[]; gap: number; scroller: HTMLElement; moved: boolean } | undefined>(undefined);
  const [preview, setPreview] = useState<Preview>();
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => () => { if (frame.current !== undefined) cancelAnimationFrame(frame.current); }, []);
  const clear = () => {
    const current = drag.current;
    drag.current = undefined;
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
    setPreview(undefined);
    if (current?.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId);
  };
  const move = (id: string, targetId: string) => {
    const holding = holdings.find(item => item.id === id), index = holdings.findIndex(item => item.id === targetId);
    if (!holding || index < 0 || id === targetId) return;
    onReorder(id, targetId);
    setAnnouncement(`${holding.name || 'Unnamed account'} moved to position ${index + 1} of ${holdings.length}.`);
    requestAnimationFrame(() => {
      const row = [...root.current?.querySelectorAll<HTMLElement>('[data-holding-id]') ?? []].find(element => element.dataset.holdingId === id);
      const handle = row?.querySelector<HTMLButtonElement>('.holding-sort-handle');
      handle?.focus({ preventScroll: true });
      handle?.scrollIntoView({ block: 'nearest' });
    });
  };
  const update = () => {
    const current = drag.current, element = root.current;
    if (!current || !element) return;
    const owner = current.scroller;
    const bounds = owner === document.scrollingElement ? { top: 0, bottom: innerHeight } : owner.getBoundingClientRect();
    const region = element.getBoundingClientRect(), first = current.slots[0], last = current.slots[current.slots.length - 1];
    const topEdge = Math.max(0, bounds.top) + 80, bottomEdge = Math.min(innerHeight, bounds.bottom) - 64;
    // Reveal hidden accounts without scrolling past the ends of this list.
    if (current.y < topEdge && region.top + first.top < topEdge) owner.scrollTop -= Math.min(12, topEdge - region.top - first.top);
    else if (current.y > bottomEdge && region.top + last.top + last.height > bottomEdge) owner.scrollTop += Math.min(12, region.top + last.top + last.height - bottomEdge);
    const source = current.slots.find(slot => slot.id === current.id)!;
    const rawTop = current.y - current.grabOffset - element.getBoundingClientRect().top;
    const center = rawTop + source.anchor;
    // Stable, untransformed slots avoid oscillation, including expanded accounts.
    const target = current.slots.reduce((nearest, slot) => Math.abs(center - slot.top - slot.anchor) < Math.abs(center - nearest.top - nearest.anchor) ? slot : nearest, source);
    current.targetId = target.id;
    const from = current.slots.indexOf(source), to = current.slots.indexOf(target);
    const ordered = [...current.slots];
    ordered.splice(to, 0, ordered.splice(from, 1)[0]);
    let top = current.slots[0].top, destination = top;
    const offsets: Record<string, number> = {};
    for (const slot of ordered) {
      offsets[slot.id] = top - slot.top;
      if (slot.id === current.id) destination = top;
      top += slot.height + current.gap;
    }
    offsets[current.id] = Math.max(current.slots[0].top, Math.min(rawTop, last.top + last.height - source.height)) - source.top;
    setPreview(previous => previous?.id === current.id && previous.targetId === target.id && previous.offsets[current.id] === offsets[current.id] ? previous : { id: current.id, targetId: target.id, offsets, top: destination, height: source.height });
  };
  const tick = () => {
    update();
    if (drag.current?.moved && root.current) frame.current = requestAnimationFrame(tick);
  };
  const finish = (event: PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    clear();
    if (!cancelled && current.moved) move(current.id, current.targetId);
  };
  const handleProps = (id: string): ButtonHTMLAttributes<HTMLButtonElement> => {
    const index = holdings.findIndex(holding => holding.id === id), name = holdings[index]?.name || 'Unnamed account';
    return {
      type: 'button', className: 'compact-drag-handle holding-sort-handle', disabled: holdings.length < 2,
      'aria-label': `Reorder ${name}`, 'aria-describedby': helpId, 'aria-keyshortcuts': 'ArrowUp ArrowDown Home End', title: `Drag to reorder ${name}`,
      onPointerDown: event => {
        if (!event.isPrimary || event.button !== 0 || !root.current || holdings.length < 2) return;
        const top = root.current.getBoundingClientRect().top;
        const slots = [...root.current.querySelectorAll<HTMLElement>('[data-holding-id]')].map(row => { const rect = row.getBoundingClientRect(), grip = row.querySelector('.holding-sort-handle')!.getBoundingClientRect(); return { id: row.dataset.holdingId!, top: rect.top - top, height: rect.height, anchor: grip.top + grip.height / 2 - rect.top }; });
        const source = slots.find(slot => slot.id === id)!;
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id, targetId: id, pointerId: event.pointerId, handle: event.currentTarget, startY: event.clientY, y: event.clientY, grabOffset: event.clientY - top - source.top, slots, gap: slots.length > 1 ? Math.max(0, slots[1].top - slots[0].top - slots[0].height) : 0, scroller: scrollOwner(root.current), moved: false };
      },
      onPointerMove: event => {
        const current = drag.current;
        if (!current || current.pointerId !== event.pointerId) return;
        if (!current.moved && Math.abs(event.clientY - current.startY) < 5) return;
        current.moved = true; current.y = event.clientY;
        update();
        if (frame.current === undefined) frame.current = requestAnimationFrame(tick);
      },
      onPointerUp: event => finish(event), onPointerCancel: event => finish(event, true), onLostPointerCapture: event => finish(event, true),
      onKeyDown: event => {
        if (event.key === 'Escape' && drag.current) { event.preventDefault(); event.stopPropagation(); clear(); return; }
        const target = event.key === 'ArrowUp' ? index - 1 : event.key === 'ArrowDown' ? index + 1 : event.key === 'Home' ? 0 : event.key === 'End' ? holdings.length - 1 : undefined;
        if (target === undefined) return;
        event.preventDefault();
        if (holdings[target]) move(id, holdings[target].id);
      },
    };
  };
  const rowProps = (id: string) => ({ 'data-holding-id': id, 'data-sorting-row': 'true', 'data-dragging': preview?.id === id ? 'true' : undefined, style: { transform: `translate3d(0, ${preview?.offsets[id] ?? 0}px, 0)` } } satisfies HTMLAttributes<HTMLElement> & { 'data-holding-id': string; 'data-sorting-row': string; 'data-dragging': string | undefined });
  return [attachRoot, { helpId, preview, announcement, handleProps, rowProps }] as const;
}
export type HoldingSort = ReturnType<typeof useHoldingSort>[1];

export function HoldingDragHandle({ sort, id }: { sort: HoldingSort; id: string }) {
  return <button {...sort.handleProps(id)}><svg viewBox="0 0 16 20" width="16" height="20" aria-hidden="true"><g fill="currentColor">{[4, 10, 16].flatMap(y => [5, 11].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" />))}</g></svg></button>;
}
export function HoldingSortFeedback({ sort }: { sort: HoldingSort }) {
  return <>{sort.preview ? <span className="holding-sort-slot" aria-hidden="true" style={{ top: sort.preview.top, height: sort.preview.height }} /> : null}<span className="sr-only" id={sort.helpId}>Drag to change the account order, or use the up and down arrow keys. Press Escape to cancel a drag.</span><span className="sr-only" role="status">{sort.announcement}</span></>;
}
export function SortableHoldingList({ holdings, onReorder, children }: { holdings: CashHolding[]; onReorder: (id: string, targetId: string) => void; children: (sort: HoldingSort) => ReactNode }) {
  const [attachRoot, sort] = useHoldingSort(holdings, onReorder);
  return <div ref={attachRoot} className="holding-list holding-sort-root" data-sorting={sort.preview ? 'true' : undefined}>{children(sort)}<HoldingSortFeedback sort={sort} /></div>;
}
