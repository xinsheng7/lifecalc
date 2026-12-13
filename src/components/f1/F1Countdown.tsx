import { useEffect, useState } from 'react';
import type { F1Race } from '@/src/types/f1';
import { compactCountdownIntervalMs, formatCompactCountdown } from '@/src/utils/countdown';
import { F1Icon } from './F1Icon';

export function F1Countdown({ race, onStartReached, compact = false }: { race: F1Race; onStartReached: (now: number) => void; compact?: boolean }) {
  const [now, setNow] = useState(Date.now);
  const target = race.time ? Date.parse(`${race.date}T${race.time}`) : undefined;
  const remainingMs = target === undefined ? 0 : Math.max(0, target - now);
  const intervalMs = compact ? compactCountdownIntervalMs(remainingMs) : 1000;
  useEffect(() => {
    if (target === undefined) return;
    const update = () => {
      if (document.visibilityState !== 'visible') return;
      const current = Date.now();
      setNow(current);
      if (current >= target) onStartReached(current);
    };
    update();
    const timer = window.setInterval(update, intervalMs);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, [target, onStartReached, intervalMs]);

  if (target === undefined) return <small className="f1-countdown-pending">Countdown available when the start time is confirmed.</small>;
  const remaining = Math.max(0, Math.ceil((target - now) / 1000));
  if (compact) {
    const parts = formatCompactCountdown(remaining);
    return <div className="f1-countdown-wrap f1-countdown-compact">
      <span className="f1-countdown-caption"><F1Icon name="clock" />Starts in</span>
      <div className="f1-countdown" role="timer" aria-label={`Countdown to ${race.name} scheduled start`} aria-live="off">
        {parts.map(({ label, unit, value }) => (
          <div className="f1-countdown-unit" key={label} data-unit={label.toLowerCase()}>
            <strong>{value}</strong>
            <span aria-label={label}>{unit}</span>
          </div>
        ))}
      </div>
    </div>;
  }
  const stage = remaining <= 60 ? 'minute' : remaining <= 300 ? 'five-minutes' : remaining <= 3600 ? 'hour' : remaining <= 86400 ? 'day' : 'normal';
  const stageLabel = { normal: '', day: 'Within 24 hours', hour: 'Final hour', 'five-minutes': 'Get ready', minute: 'Final minute' }[stage];
  const urgent = stage === 'minute' || stage === 'five-minutes';
  const units = [
    { label: 'Days', value: Math.floor(remaining / 86400) },
    { label: 'Hours', value: Math.floor(remaining / 3600) % 24 },
    { label: 'Minutes', value: Math.floor(remaining / 60) % 60 },
    { label: 'Seconds', value: remaining % 60 },
  ];
  return <div className="f1-countdown-wrap" data-stage={stage}>
    <div className="f1-countdown-caption"><span><F1Icon name="clock" />Starts in</span>{stageLabel ? <span className="f1-countdown-stage">{stageLabel}</span> : null}</div>
    <div className="f1-countdown" role="timer" aria-label={`Countdown to ${race.name} scheduled start`} aria-live="off">
      {units.map(({ label, value }) => <div className="f1-countdown-unit" key={label} data-unit={label.toLowerCase()}><strong key={value}>{String(value).padStart(2, '0')}</strong><span>{label}</span></div>)}
    </div>
    <div className={`f1-countdown-approach${urgent ? ' f1-countdown-lights' : ''}`} aria-hidden="true">
      {urgent ? Array.from({ length: 5 }, (_, index) => <i key={index} className={remaining <= (5 - index) * 60 ? 'is-lit' : undefined} />) : <i className="f1-countdown-progress" style={{ width: `${Math.max(0, Math.min(100, (1 - remaining / 3600) * 100))}%` }} />}
    </div>
  </div>;
}
