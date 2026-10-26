import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { FootballMatch } from '../../types/football';
import { footballStartsIn } from '../../utils/football';

// Presentation accents for the clubs named in the design; other teams use the shared accent.
const clubAccents: Record<string, [string, string]> = {
  '86': ['#d4b15a', 'linear-gradient(to bottom, #ffffff, #d4b15a)'],
  '83': ['#7198ff', 'linear-gradient(#2463c8 50%, #bd3658 50%)'],
  '382': ['#6cb4ee', '#6cb4ee'],
};
export function footballTeamStyle(id?: string): CSSProperties {
  const [accent, stripe] = clubAccents[id ?? ''] ?? ['var(--forest)', 'var(--forest)'];
  return { '--football-team-accent': accent, '--football-team-stripe': stripe } as CSSProperties;
}

/** Only the small visible countdown updates each second, never the dashboard's match lists. */
export function FootballCountdown({ match, now }: { match: FootballMatch; now: number }) {
  const [tick, setTick] = useState(Date.now);
  const secondsNeeded = match.state === 'pre' && match.timeConfirmed && Date.parse(match.date) > now && Date.parse(match.date) - now <= 10 * 60_000;
  useEffect(() => {
    if (!secondsNeeded) return;
    const update = () => {
      if (document.hidden) return;
      const current = Date.now();
      setTick(current);
      if (current >= Date.parse(match.date)) window.clearInterval(timer);
    };
    const timer = window.setInterval(update, 1000);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [secondsNeeded, match.date]);
  const label = footballStartsIn(match, Math.max(now, tick));
  return label ? <span className="football-start-label"><span key={label} className="football-countdown-value">{label}</span></span> : null;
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
