import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

interface Props {
  values: number[];
  title: string;
  description: string;
  middleLabel: string;
  endLabel: string;
  caption?: ReactNode;
}

const tickLabel = (value: number) => `RM${new Intl.NumberFormat('en-MY', { notation: 'compact', maximumFractionDigits: 1 }).format(value)}`;

/** Same readable MYR and time axes for both projection modes. */
export function ProjectionChart({ values, title, description, middleLabel, endLabel, caption }: Props) {
  const [width, setWidth] = useState(600);
  const figure = useRef<HTMLElement>(null);
  const id = useId();
  useEffect(() => {
    if (!figure.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(220, entry.contentRect.width)));
    observer.observe(figure.current);
    return () => observer.disconnect();
  }, []);
  const minimum = Math.min(0, ...values), maximum = Math.max(1, ...values);
  const ticks = [minimum, (minimum + maximum) / 2, maximum];
  const left = Math.max(72, ...ticks.map(value => tickLabel(value).length * 7 + 12));
  const right = width - 12;
  const x = (fraction: number) => left + fraction * (right - left);
  const y = (value: number) => 190 - (value - minimum) / (maximum - minimum) * 156;
  const points = values.map((value, index) => `${x(index / Math.max(1, values.length - 1))},${y(value)}`).join(' ');
  return <figure className="growth-chart projection-chart" ref={figure}>
    <svg viewBox={`0 0 ${width} 230`} role="img" aria-labelledby={`${id}-title ${id}-description`}>
      <title id={`${id}-title`}>{title}</title><desc id={`${id}-description`}>{description}</desc>
      {ticks.map((value, index) => <g key={index}><line x1={left} x2={right} y1={y(value)} y2={y(value)} stroke="var(--line)" strokeDasharray="4 6" /><text data-axis="amount" x={left - 10} y={y(value) + 4} textAnchor="end">{tickLabel(value)}</text></g>)}
      <polyline points={points} fill="none" stroke="var(--forest)" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {[['Today', 0], [middleLabel, .5], [endLabel, 1]].map(([label, fraction], index) => <text key={index} data-axis="time" x={x(Number(fraction))} y="218" textAnchor={index === 0 ? 'start' : index === 2 ? 'end' : 'middle'}>{label}</text>)}
    </svg>
    {caption && <figcaption>{caption}</figcaption>}
  </figure>;
}
