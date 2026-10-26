import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

interface ScrollRegionProps {
  children: ReactNode;
  label: string;
  className?: string;
  shellClassName?: string;
  axis?: 'horizontal' | 'vertical';
  scrollbar?: 'subtle' | 'hidden' | 'native';
  role?: 'region' | 'navigation';
  cueLabels?: { back: string; forward: string };
}

/** Native scrolling with cues only for content that extends beyond the visible area. */
export function ScrollRegion({ children, label, className = '', shellClassName = '', axis = 'horizontal', scrollbar = 'subtle', role = 'region', cueLabels }: ScrollRegionProps) {
  const region = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  useLayoutEffect(() => {
    const element = region.current;
    if (!element) return;
    const measure = () => {
      const position = axis === 'horizontal' ? element.scrollLeft : element.scrollTop;
      const remaining = axis === 'horizontal' ? element.scrollWidth - element.clientWidth : element.scrollHeight - element.clientHeight;
      const start = position > 1, end = remaining - position > 1;
      setEdges(previous => previous.start === start && previous.end === end ? previous : { start, end });
    };
    measure();
    element.addEventListener('scroll', measure, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(element);
    for (const child of element.children) observer?.observe(child);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); element.removeEventListener('scroll', measure); window.removeEventListener('resize', measure); };
  }, [axis, children]);

  const move = (direction: number) => {
    const element = region.current;
    if (!element) return;
    // Keep the scroll region focused when a cue disappears at the end.
    element.focus({ preventScroll: true });
    const distance = (axis === 'horizontal' ? element.clientWidth : element.clientHeight) * .8 * direction;
    element.scrollBy({ [axis === 'horizontal' ? 'left' : 'top']: distance,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  const cue = (direction: number) => <button type="button" className="scroll-region-cue" aria-label={`${label}: scroll ${axis === 'horizontal' ? direction < 0 ? 'left' : 'right' : direction < 0 ? 'up' : 'down'}`}
    style={{ visibility: (direction < 0 ? edges.start : edges.end) ? 'visible' : 'hidden' }} onClick={() => move(direction)}>
    <span aria-hidden="true">{axis === 'horizontal' ? direction < 0 ? '←' : '→' : direction < 0 ? '↑' : '↓'}</span>
    <span className="scroll-region-cue-text">{direction < 0 ? cueLabels?.back ?? 'Scroll back' : cueLabels?.forward ?? (axis === 'horizontal' ? 'More columns' : 'More workspaces')}</span>
  </button>;
  const overflow = edges.start || edges.end;
  return <div className={`scroll-region-shell scroll-region-${axis} ${shellClassName}`} data-overflow={overflow || undefined}>
    {axis === 'vertical' && overflow ? cue(-1) : null}
    <div ref={region} className={`scroll-region scrollbar-${scrollbar} ${className}`} role={role} aria-label={label} tabIndex={0}>{children}</div>
    {overflow ? axis === 'horizontal' ? <div className="scroll-region-cues">{cue(-1)}{cue(1)}</div> : cue(1) : null}
  </div>;
}
