import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FootballPlayerMatch } from '../../types/footballPlayers';
import { footballDate } from '../../utils/football';
import { playerContribution, playerMatchSummary } from '../../state/footballPlayers';

/** Position the tooltip outside the player card. */
export function FootballPlayerMatchTooltip({ id, match, team, anchor, onClose }: {
  id: string; match: FootballPlayerMatch; team?: string; anchor: HTMLButtonElement; onClose: () => void;
}) {
  const tooltip = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number; side: 'below' | 'above' | 'docked' }>();
  useLayoutEffect(() => {
    const place = (event?: Event) => {
      const dot = anchor.getBoundingClientRect();
      if (event && document.activeElement !== anchor && (dot.bottom < 0 || dot.top > innerHeight || dot.right < 0 || dot.left > innerWidth)) { onClose(); return; }
      const cardElement = anchor.closest('article, tr');
      if (!cardElement || !tooltip.current) return;
      const card = cardElement.getBoundingClientRect();
      const cell = anchor.closest('td.football-player-list-recent');
      const cellBounds = cell?.getBoundingClientRect();
      const docked = !!cellBounds && (innerWidth < 600 || cellBounds.left < 8 || cellBounds.right > innerWidth - 8);
      tooltip.current.style.width = cellBounds ? (docked ? Math.min(320, innerWidth - 32) : cellBounds.width - 24) + 'px' : '';
      const bounds = { width: tooltip.current.offsetWidth, height: tooltip.current.offsetHeight };
      if (cellBounds) {
        // Keep list previews inside the recent-match column, away from numeric stats.
        const side = docked ? 'docked' : dot.top - 8 >= bounds.height ? 'above' : 'below';
        const left = Math.round(docked ? (innerWidth - bounds.width) / 2 : cellBounds.left + 12);
        const top = Math.round(docked ? Math.max(8, innerHeight - bounds.height - 88) : Math.max(8, Math.min(side === 'above' ? dot.top - bounds.height - 8 : dot.bottom + 8, innerHeight - bounds.height - 8)));
        setPosition(previous => previous?.left === left && previous.top === top && previous.side === side ? previous : { left, top, side });
        return;
      }
      const side = innerHeight - card.bottom - 8 >= bounds.height || card.top - 8 < bounds.height ? 'below' : 'above';
      const left = Math.round(Math.max(8, Math.min(dot.left + dot.width / 2 - bounds.width / 2, innerWidth - bounds.width - 8)));
      const top = Math.round(Math.max(8, Math.min(side === 'below' ? card.bottom + 8 : card.top - bounds.height - 8, innerHeight - bounds.height - 8)));
      setPosition(previous => previous?.left === left && previous.top === top && previous.side === side ? previous : { left, top, side });
    };
    place();
    // Follow focus-induced scrolling; dismiss only when the dot leaves view.
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [anchor, match, onClose]);
  const summary = playerMatchSummary(match);
  const contributed = playerContribution(match);
  return createPortal(<div ref={tooltip} className="football-player-form-tooltip" role="tooltip" id={id} data-placement={position?.side}
    style={{ left: position?.left ?? 0, top: position?.top ?? 0, visibility: position ? 'visible' : 'hidden' }}>
    <div className="football-tip-head">
      <strong className="football-tip-title">{team && match.score ? `${team} ${match.score} ${match.opponent}` : `vs ${match.opponent}`}</strong>
      {match.result ? <span className="football-tip-result" data-result={match.result}>{match.result}</span> : null}
    </div>
    {!team && match.score ? <span className="football-tip-score">{match.score}</span> : null}
    <div className="football-tip-meta">
      {match.competition ? <span className="football-tip-pill">{match.competition}</span> : null}
      <time className="football-tip-date" dateTime={match.date}>{footballDate(match.date)}</time>
    </div>
    {summary ? <div className="football-tip-contribution" data-contribution={contributed ? 'yes' : 'no'}><span>{summary}</span></div> : null}
  </div>, document.body);
}
