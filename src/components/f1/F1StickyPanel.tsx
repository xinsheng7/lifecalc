import { useEffect, useRef, useState, type ReactNode } from 'react';

// Preserve the expanded panel's space while its compact version follows the
// viewport, so pinning never changes the user's position in the race list.
export function F1StickyPanel({ children }: { children: (pinned: boolean) => ReactNode }) {
  const anchor = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const expandedHeight = useRef(0);
  const [placement, setPlacement] = useState<{ top: number; left: number; width: number; height: number }>();
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      if (!anchor.current || !panel.current) return;
      const top = document.querySelector('.mobile-header')?.getBoundingClientRect().height ?? 0;
      const rect = anchor.current.getBoundingClientRect();
      document.documentElement.style.setProperty('--f1-scroll-offset', `${top + (rect.top < top ? panel.current.offsetHeight : 0) + 16}px`);
      if (rect.top >= top) {
        expandedHeight.current = panel.current.offsetHeight;
        setPlacement(undefined);
      } else {
        if (!expandedHeight.current) expandedHeight.current = panel.current.offsetHeight;
        const next = { top, left: rect.left, width: rect.width, height: expandedHeight.current };
        setPlacement(previous => previous && Object.keys(next).every(key => previous[key as keyof typeof next] === next[key as keyof typeof next]) ? previous : next);
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const observer = new ResizeObserver(schedule);
    if (anchor.current) observer.observe(anchor.current);
    if (panel.current) observer.observe(panel.current);
    const mobileHeader = document.querySelector('.mobile-header');
    if (mobileHeader) observer.observe(mobileHeader);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    update();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); document.documentElement.style.removeProperty('--f1-scroll-offset'); };
  }, []);
  return <div ref={anchor} className="f1-panel-anchor" style={placement ? { height: placement.height } : undefined}>
    <div ref={panel} className={`f1-sticky-panel${placement ? ' f1-panel-pinned' : ''}`} style={placement ? { top: placement.top, left: placement.left, width: placement.width } : undefined}>
      {children(Boolean(placement))}
    </div>
  </div>;
}
