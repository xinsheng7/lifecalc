import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';

const motionQuery = '(prefers-reduced-motion: reduce)';
function subscribeMotion(callback: () => void) {
  const query = window.matchMedia(motionQuery);
  query.addEventListener?.('change', callback);
  return () => query.removeEventListener?.('change', callback);
}
export function useF1ReducedMotion() {
  return useSyncExternalStore(subscribeMotion, () => window.matchMedia(motionQuery).matches, () => true);
}

export function F1RacingCar({ className = '' }: { className?: string }) {
  return <svg className={`f1-racing-car ${className}`} viewBox="0 0 40 20" fill="none" aria-hidden="true">
    <path d="M7 5h23M7 15h23" stroke="currentColor" strokeWidth="2" />
    <rect x="5" y="1" width="8" height="5" rx="1.5" fill="var(--deep)" stroke="var(--ink)" strokeWidth=".8" />
    <rect x="5" y="14" width="8" height="5" rx="1.5" fill="var(--deep)" stroke="var(--ink)" strokeWidth=".8" />
    <rect x="27" y="1" width="6" height="5" rx="1.5" fill="var(--deep)" stroke="var(--ink)" strokeWidth=".8" />
    <rect x="27" y="14" width="6" height="5" rx="1.5" fill="var(--deep)" stroke="var(--ink)" strokeWidth=".8" />
    <path d="M5 6h13l8 2 10 1v2l-10 1-8 2H5Z" fill="currentColor" />
    <path d="M3 3h3v14H3ZM34 3h3v14h-3Z" fill="currentColor" />
    <ellipse cx="19" cy="10" rx="4" ry="2.6" fill="var(--deep)" />
    <circle cx="20" cy="10" r="1.4" fill="var(--ink)" />
    <path d="M9 8h5M9 12h5" stroke="var(--ink)" strokeWidth="1" />
  </svg>;
}


export function F1PitRefresh({ busy, requestId, failed }: { busy: boolean; requestId: number; failed: boolean }) {
  const lane = useRef<HTMLSpanElement>(null);
  const reduced = useF1ReducedMotion();
  useEffect(() => {
    const element = lane.current;
    if (!element || !requestId) return;
    element.hidden = false;
    element.dataset.phase = busy ? 'servicing' : failed ? 'failed' : 'leaving';
    const car = element.querySelector<HTMLElement>('.f1-pit-car')!;
    const stop = Math.max(0, (element.clientWidth - 24) / 2);
    car.style.transform = `translateX(${stop}px)`;
    if (reduced || !car.animate) { element.hidden = !busy; return; }
    const animation = car.animate(busy ? [
      { transform: 'translateX(-24px)', opacity: 0 }, { transform: `translateX(${stop}px)`, opacity: 1 },
    ] : failed ? [
      { transform: `translateX(${stop}px)`, opacity: 1 }, { transform: `translateX(${stop}px)`, opacity: 0 },
    ] : [
      { transform: `translateX(${stop}px)`, opacity: 1 }, { transform: `translateX(${element.clientWidth}px)`, opacity: 0 },
    ], { duration: 300, easing: busy ? 'ease-out' : 'ease-in', fill: 'forwards' });
    if (!busy) animation.finished.then(() => { element.hidden = true; }).catch(() => {});
    return () => animation.cancel();
  }, [busy, requestId, failed, reduced]);
  return <span ref={lane} className="f1-pit-refresh" aria-hidden="true" hidden><span className="f1-pit-box" /><span className="f1-pit-car"><F1RacingCar /></span></span>;
}

export function F1PointsRange({ earned, available = 0, scale, label, compact = false, delay = 0 }: {
  earned: number; available?: number; scale: number; label: string; compact?: boolean; delay?: number;
}) {
  const range = useRef<HTMLDivElement>(null);
  const previous = useRef<{ earned: number; available: number } | undefined>(undefined);
  const entered = useRef(false);
  const reduced = useF1ReducedMotion();
  const earnedRatio = Math.max(0, Math.min(1, earned / Math.max(1, scale)));
  const availableRatio = Math.max(0, Math.min(1 - earnedRatio, available / Math.max(1, scale)));
  useLayoutEffect(() => {
    const element = range.current;
    if (!element) return;
    const fill = element.querySelector<HTMLElement>('.f1-range-earned')!;
    const tail = element.querySelector<HTMLElement>('.f1-range-tail')!;
    const pending = element.querySelector<HTMLElement>('.f1-range-available')!;
    const animations: Animation[] = [];
    const move = (first: boolean) => {
      const from = first ? { earned: 0, available: availableRatio } : previous.current;
      if (!reduced && from && fill.animate) {
        const options = { duration: 380, delay: first ? delay : 0, easing: 'cubic-bezier(.2,.75,.3,1)', fill: 'backwards' as const };
        animations.push(fill.animate([{ transform: `scaleX(${from.earned})` }, { transform: `scaleX(${earnedRatio})` }], options));
        animations.push(tail.animate([{ transform: `translateX(${from.earned * 100}%)` }, { transform: `translateX(${earnedRatio * 100}%)` }], options));
        animations.push(pending.animate([{ transform: `scaleX(${from.available})` }, { transform: `scaleX(${availableRatio})` }], options));
      }
      previous.current = { earned: earnedRatio, available: availableRatio };
    };
    if (entered.current || reduced || typeof IntersectionObserver === 'undefined') {
      move(!entered.current); entered.current = true;
    } else {
      // Observe the bar itself so below-the-fold cards animate only when seen.
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        move(true); entered.current = true; observer.disconnect();
      }, { threshold: .5 });
      observer.observe(element);
      return () => { observer.disconnect(); animations.forEach(animation => animation.cancel()); };
    }
    return () => animations.forEach(animation => animation.cancel());
  }, [earnedRatio, availableRatio, reduced, delay]);
  return <div ref={range} className={`f1-title-range f1-motion-range${compact ? ' f1-score-range' : ''}`} role="img" aria-label={label}>
    <span className="f1-range-earned" style={{ transform: `scaleX(${earnedRatio})` }} />
    <span className="f1-range-tail" style={{ transform: `translateX(${earnedRatio * 100}%)` }}><i className="f1-range-available" style={{ transform: `scaleX(${availableRatio})` }} /></span>
  </div>;
}

export function useF1RankMotion(container: RefObject<HTMLElement | null>, signature: string) {
  const previous = useRef(new Map<string, number>());
  const reduced = useF1ReducedMotion();
  useLayoutEffect(() => {
    if (!container.current?.closest('details')?.open) { previous.current.clear(); return; }
    const rows = container.current?.querySelectorAll<HTMLTableRowElement>('[data-driver-id]') ?? [];
    const animations: Animation[] = [];
    const next = new Map<string, number>();
    rows.forEach(row => {
      const id = row.dataset.driverId!;
      const top = row.offsetTop;
      const before = previous.current.get(id);
      next.set(id, top);
      if (reduced || before === undefined || before === top || !row.animate) return;
      animations.push(row.animate([
        { transform: `translateY(${before - top}px)`, opacity: .65 },
        { transform: 'translateY(0)', opacity: 1 },
      ], { duration: 300, easing: 'cubic-bezier(.2,.75,.3,1)' }));
    });
    previous.current = next;
    return () => animations.forEach(animation => animation.cancel());
  }, [container, signature, reduced]);
}
