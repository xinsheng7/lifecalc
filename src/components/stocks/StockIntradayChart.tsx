import { useMemo, useState } from 'react';
import type { PositionQuote, StockIntradayPoint, StockSession } from '@/src/state/stockPortfolio';

const SESSION_LABELS: Record<StockSession, string> = {
  'pre-market': 'Pre-market',
  regular: 'Regular',
  'after-hours': 'After-hours',
};

const timeMyt = (unixSec: number) =>
  new Intl.DateTimeFormat('en-MY', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kuala_Lumpur',
  }).format(new Date(unixSec * 1000));

const usd = (v: number) =>
  `US$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function StockIntradayChart({ quote }: { quote?: PositionQuote }) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const points = useMemo<StockIntradayPoint[]>(() => quote?.intraday ?? [], [quote?.intraday]);
  const previousClose = quote?.previousClose;

  const geometry = useMemo(() => {
    if (points.length < 2) return null;
    const width = 680;
    const height = 270;
    const padL = 8;
    const padR = 62;
    const padT = 16;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const prices = points.map(pt => pt.p);
    if (previousClose) prices.push(previousClose);
    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const span = Math.max(rawMax - rawMin, rawMax * 0.002, 0.01);
    const minP = rawMin - span * 0.08;
    const maxP = rawMax + span * 0.08;

    const xOf = (index: number) => padL + (index / (points.length - 1)) * plotW;
    const yOf = (price: number) => padT + ((maxP - price) / (maxP - minP)) * plotH;

    const coords = points.map((pt, index) => ({ ...pt, x: xOf(index), y: yOf(pt.p) }));
    const linePath = coords.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

    const zones: { session: StockSession; x1: number; x2: number }[] = [];
    for (let i = 0; i < coords.length; i++) {
      const current = coords[i];
      const prev = zones[zones.length - 1];
      if (prev && prev.session === current.s) prev.x2 = current.x;
      else zones.push({ session: current.s, x1: prev ? prev.x2 : current.x, x2: current.x });
    }

    const prevCloseY = previousClose !== undefined ? yOf(previousClose) : null;
    const yTicks = [maxP, (maxP + minP) / 2, minP].map(v => ({ value: v, y: yOf(v) }));
    const xTicks = [0, Math.floor(points.length / 2), points.length - 1].map(i => ({
      label: timeMyt(points[i].t),
      x: xOf(i),
    }));

    return { width, height, padL, padR, padT, padB, plotW, plotH, coords, linePath, areaPath, zones, prevCloseY, yTicks, xTicks };
  }, [points, previousClose]);

  if (!geometry) {
    return (
      <div className="stock-intraday-empty">
        <p>Live 1-minute Pre/Post intraday bars are loading or unavailable for this symbol right now.</p>
      </div>
    );
  }

  const refPrice = quote?.previousClose ?? points[0].p;
  const activePoint = hoverIndex !== null && geometry.coords[hoverIndex] ? geometry.coords[hoverIndex] : geometry.coords[geometry.coords.length - 1];
  const isUp = (geometry.coords[geometry.coords.length - 1].p - refPrice) >= 0;
  const activeDiff = activePoint.p - refPrice;
  const activePct = refPrice > 0 ? (activeDiff / refPrice) * 100 : 0;

  const handlePointer = (clientX: number, rect: DOMRect) => {
    const ratio = (clientX - rect.left) / rect.width;
    const svgX = ratio * geometry.width;
    const clamped = Math.max(geometry.padL, Math.min(geometry.padL + geometry.plotW, svgX));
    const idx = Math.round(((clamped - geometry.padL) / geometry.plotW) * (geometry.coords.length - 1));
    setHoverIndex(Math.max(0, Math.min(geometry.coords.length - 1, idx)));
  };

  return (
    <div className="stock-intraday-wrap">
      <div className="stock-intraday-readout" aria-live="polite">
        <span className={`stock-session-pill is-${activePoint.s}`}>{SESSION_LABELS[activePoint.s]}</span>
        <strong>{usd(activePoint.p)}</strong>
        <span className={activeDiff >= 0 ? 'stock-profit' : 'stock-loss'}>
          {activeDiff >= 0 ? '+' : '−'}{usd(Math.abs(activeDiff))} ({activeDiff >= 0 ? '+' : '−'}{Math.abs(activePct).toFixed(2)}%)
        </span>
        <span className="stock-intraday-time">{timeMyt(activePoint.t)} MYT</span>
      </div>
      <svg
        className={`stock-intraday-svg ${isUp ? 'is-up' : 'is-down'}`}
        viewBox={`0 0 ${geometry.width} ${geometry.height}`}
        role="img"
        aria-label={`${quote?.symbol ?? 'Stock'} intraday chart including pre-market and after-hours`}
        onPointerMove={event => handlePointer(event.clientX, event.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setHoverIndex(null)}
      >
        {geometry.zones.map((zone, idx) =>
          zone.session !== 'regular' ? (
            <rect
              key={`${zone.session}-${idx}`}
              x={zone.x1}
              y={geometry.padT}
              width={Math.max(0, zone.x2 - zone.x1)}
              height={geometry.plotH}
              className={`stock-zone-${zone.session}`}
            />
          ) : null,
        )}
        {geometry.yTicks.map((tick, idx) => (
          <g key={idx}>
            <line x1={geometry.padL} y1={tick.y} x2={geometry.padL + geometry.plotW} y2={tick.y} className="stock-grid-line" />
            <text x={geometry.padL + geometry.plotW + 6} y={tick.y + 4} className="stock-axis-text">
              {tick.value.toFixed(2)}
            </text>
          </g>
        ))}
        {geometry.prevCloseY !== null ? (
          <line
            x1={geometry.padL}
            y1={geometry.prevCloseY}
            x2={geometry.padL + geometry.plotW}
            y2={geometry.prevCloseY}
            className="stock-prev-close-line"
          />
        ) : null}
        <path d={geometry.areaPath} className="stock-intraday-area" />
        <path d={geometry.linePath} className="stock-intraday-line" />
        {hoverIndex !== null ? (
          <g>
            <line
              x1={activePoint.x}
              y1={geometry.padT}
              x2={activePoint.x}
              y2={geometry.padT + geometry.plotH}
              className="stock-crosshair-line"
            />
            <circle cx={activePoint.x} cy={activePoint.y} r="4.5" className="stock-crosshair-dot" />
          </g>
        ) : (
          <circle
            cx={geometry.coords[geometry.coords.length - 1].x}
            cy={geometry.coords[geometry.coords.length - 1].y}
            r="4"
            className="stock-crosshair-dot"
          />
        )}
        {geometry.xTicks.map((tick, idx) => (
          <text
            key={idx}
            x={tick.x}
            y={geometry.height - 6}
            textAnchor={idx === 0 ? 'start' : idx === geometry.xTicks.length - 1 ? 'end' : 'middle'}
            className="stock-axis-text"
          >
            {tick.label}
          </text>
        ))}
      </svg>
      <div className="stock-intraday-legend">
        <span><i className="stock-legend-swatch is-pre" /> Pre-market</span>
        <span><i className="stock-legend-swatch is-post" /> After-hours</span>
        {quote?.previousClose !== undefined ? <span><i className="stock-legend-dash" /> Prev close {usd(quote.previousClose)}</span> : null}
      </div>
    </div>
  );
}
