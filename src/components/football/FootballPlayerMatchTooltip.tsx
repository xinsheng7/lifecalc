import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FootballPlayerMatch } from '../../types/footballPlayers';
import { footballDate } from '../../utils/football';
import { playerMatchSummary } from '../../state/footballPlayers';

/** Escape the rail's clipping without covering the player statistics. */
export function FootballPlayerMatchTooltip({ id, match, team, anchor, onClose }: {
  id: string; match: FootballPlayerMatch; team?: string; anchor: HTMLButtonElement; onClose: () => void;
}) {
  const tooltip = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number; side: 'below' | 'above' }>();
  useLayoutEffect(() => {
    const place = (event?: Event) => {
      const dot = anchor.getBoundingClientRect();
      const row = anchor.closest('.football-player-row')!.getBoundingClientRect();
      if (event && document.activeElement !== anchor && (dot.bottom < 0 || dot.top > innerHeight || dot.right < row.left || dot.left > row.right)) { onClose(); return; }
      const card = anchor.closest('article')!.getBoundingClientRect();
      const bounds = tooltip.current!.getBoundingClientRect();
      const side = innerHeight - card.bottom - 8 >= bounds.height || card.top - 8 < bounds.height ? 'below' : 'above';
      const left = Math.max(8, Math.min(dot.left + dot.width / 2 - bounds.width / 2, innerWidth - bounds.width - 8));
      const top = Math.max(8, Math.min(side === 'below' ? card.bottom + 8 : card.top - bounds.height - 8, innerHeight - bounds.height - 8));
      setPosition(previous => previous?.left === left && previous.top === top && previous.side === side ? previous : { left, top, side });
    };
    place();
    // Follow focus-induced scrolling; dismiss only when the dot leaves view.
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [anchor, match, onClose]);
  return createPortal(<div ref={tooltip} className="football-player-form-tooltip" role="tooltip" id={id} data-placement={position?.side}
    style={{ left: position?.left ?? 0, top: position?.top ?? 0, visibility: position ? 'visible' : 'hidden' }}>
    <strong>{team && match.score ? `${team} ${match.score} ${match.opponent}` : `vs ${match.opponent}`}</strong>
    {!team && match.score ? <span>{match.score}</span> : null}
    <time dateTime={match.date}>{footballDate(match.date)}</time><span>{playerMatchSummary(match)}</span>
  </div>, document.body);
}
