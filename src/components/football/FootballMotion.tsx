import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { FootballMatch } from '../../types/football';
import { footballStartsIn } from '../../utils/football';

// Presentation accents for the clubs named in the design; other teams use the shared accent.
const clubAccents: Record<string, [string, string]> = {
  '86': ['#d4b15a', 'linear-gradient(to bottom, #efe5c8, #d4b15a)'],
  '83': ['#4c82f7', 'linear-gradient(to bottom, #3b76e6, #c83e62)'],
  '382': ['#6cb4ee', 'linear-gradient(to bottom, #8fd0ff, #4697db)'],
  '160': ['#3b82f6', 'linear-gradient(to bottom, #60a5fa, #1d58d8)'],
};
export function footballTeamStyle(id?: string): CSSProperties {
  const [accent, stripe] = clubAccents[id ?? ''] ?? ['var(--forest)', 'var(--forest)'];
  return { '--football-team-accent': accent, '--football-team-stripe': stripe } as CSSProperties;
}

/** Only the small visible countdown updates dynamically, never the dashboard's match lists. */
export function FootballCountdown({ match, now }: { match: FootballMatch; now: number }) {
  const [tick, setTick] = useState(Date.now);
  const effectiveNow = Math.max(now, tick);
  const remaining = Date.parse(match.date) - effectiveNow;
  const active = match.state === 'pre' && match.timeConfirmed && remaining > 0;
  const intervalMs = remaining <= 10 * 60_000 ? 1000 : 30_000;
  useEffect(() => {
    if (!active) return;
    const update = () => {
      if (document.hidden) return;
      const current = Date.now();
      setTick(current);
      if (current >= Date.parse(match.date)) window.clearInterval(timer);
    };
    const timer = window.setInterval(update, intervalMs);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [active, intervalMs, match.date]);
  const label = footballStartsIn(match, effectiveNow);
  return label ? <span className="football-start-label" role="timer" aria-live="off" title={`Starts in ${label}`} aria-label={`Starts in ${label}`}><span key={label} className="football-countdown-value">{label}</span></span> : null;
}

const celebratedWins = new Set<string>();
export function FootballResultBadge({ match, tag, favoriteName }: { match: FootballMatch; tag: string; favoriteName?: string }) {
  const celebrationKey = `${match.id}:${favoriteName}`;
  const [celebrate] = useState(() => tag === 'Won' && !celebratedWins.has(celebrationKey));
  useEffect(() => {
    if (tag !== 'Won') return;
    // Keep once-per-visit feedback bounded even with very large result lists.
    if (celebratedWins.size >= 1000) celebratedWins.delete(celebratedWins.values().next().value!);
    celebratedWins.add(celebrationKey);
  }, [celebrationKey, tag]);
  const description = `${tag}${favoriteName ? ` · ${favoriteName}` : ''}`;
  return <span className={`football-result${celebrate ? ' football-win-celebrate' : ''}`} data-result={tag} title={description} aria-label={description}>{tag}</span>;
}
