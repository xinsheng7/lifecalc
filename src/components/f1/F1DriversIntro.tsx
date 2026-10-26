import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { F1Standing } from '../../types/f1';
import { useF1ReducedMotion } from './F1RacingMotion';

const ACCELERATION = 380;

export function useF1DriversIntro({ active, standings, table, visitedRef }: {
  active: boolean; standings?: F1Standing[]; table: RefObject<HTMLTableSectionElement | null>; visitedRef: RefObject<boolean>;
}) {
  const played = useRef(false);
  const reduced = useF1ReducedMotion();

  useLayoutEffect(() => {
    played.current = false;
    if (!active) { visitedRef.current = false; return; }
    if (visitedRef.current || reduced) { visitedRef.current = true; played.current = true; return; }
    // Retain the visit across season remounts, after Strict Mode's rehearsal.
    const remember = requestAnimationFrame(() => { visitedRef.current = true; });
    return () => { cancelAnimationFrame(remember); };
  }, [active, reduced, visitedRef]);

  useLayoutEffect(() => {
    const body = table.current;
    if (!active || reduced || played.current || !standings?.length || !body?.animate) return;
    played.current = true;
    const animations: Animation[] = [];
    const counters: { value: HTMLElement; final: HTMLElement; points: number; digits: number; begin: number }[] = [];
    const rows = body.querySelectorAll<HTMLTableRowElement>('tr');
    rows.forEach((row, index) => {
      // Cap staggering so even a full grid finishes within one second.
      const delay = Math.min(index, 7) * 60;
      animations.push(row.animate([
        { transform: 'translateX(-48px) scaleX(.98)', opacity: 0 },
        { transform: 'translateX(2px) scaleX(.98)', opacity: 1, offset: .72 },
        { transform: 'translateX(0) scaleX(1)', opacity: 1 },
      ], { duration: 300, delay, easing: 'cubic-bezier(.16,.8,.25,1)', fill: 'backwards' }));
      const edge = row.querySelector<HTMLElement>('.f1-rank');
      if (edge) animations.push(edge.animate([
        { transform: 'scaleX(4)', opacity: .5 },
        { transform: 'scaleX(1)', opacity: 0 },
      ], { pseudoElement: '::after', duration: 300, delay, easing: 'ease-out' }));
      const fill = row.querySelector<HTMLElement>('.f1-points-track > span');
      if (fill) animations.push(fill.animate([
        { transform: 'scaleX(0)' }, { transform: 'scaleX(1)' },
      ], { duration: ACCELERATION, delay, easing: 'cubic-bezier(.16,.8,.25,1)', fill: 'backwards' }));
      const value = row.querySelector<HTMLElement>('.f1-points-counter');
      const final = row.querySelector<HTMLElement>('.f1-points-final');
      const points = standings[index]?.points;
      if (value && final && Number.isFinite(points)) {
        value.textContent = '0'; value.hidden = false; final.style.opacity = '0';
        counters.push({ value, final, points, digits: String(points).split('.')[1]?.length ?? 0, begin: performance.now() + delay });
      }
    });
    let frame = 0;
    const update = (now: number) => {
      let running = false;
      for (const counter of counters) {
        const progress = Math.max(0, Math.min(1, (now - counter.begin) / ACCELERATION));
        if (progress < 1) running = true;
        if (now < counter.begin) continue;
        if (progress === 1) { counter.value.hidden = true; counter.final.style.opacity = ''; continue; }
        counter.value.hidden = false;
        counter.final.style.opacity = '0';
        counter.value.textContent = String(Number((counter.points * (1 - (1 - progress) ** 3)).toFixed(counter.digits)));
      }
      if (running) frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    const reveal = () => {
      cancelAnimationFrame(frame);
      animations.forEach(animation => animation.cancel());
      counters.forEach(counter => { counter.value.hidden = true; counter.final.style.opacity = ''; });
    };
    body.addEventListener('focusin', reveal);
    return () => { reveal(); body.removeEventListener('focusin', reveal); };
  }, [active, reduced, standings, table]);

}

export function F1StandingPoints({ points, scale, animated }: { points: number; scale: number; animated: boolean }) {
  const width = `${Math.max(0, Math.min(100, points / Math.max(1, scale) * 100))}%`;
  return <>
    <strong className={animated ? 'f1-count-up-points' : undefined}>
      <span className="f1-points-final">{points}</span>
      {animated ? <span className="f1-points-counter" aria-hidden="true" hidden /> : null}
    </strong>
    <span className="f1-points-track" aria-hidden="true"><span style={{ width }} /></span>
  </>;
}
