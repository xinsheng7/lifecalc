import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { footballCompetition } from '../../data/footballCompetitions';
import type { FootballCompetitionData, FootballMatch } from '../../types/football';
import { footballFriendlyDate, footballDataDetails, footballFreshnessWarning, footballLateNight, footballMatchIsStale, footballMatchStatus, footballResult } from '../../utils/football';
import { FootballCountdown, FootballResultBadge, footballTeamStyle } from './FootballMotion';
import { openModalWithScrollLock } from '../../utils/scrollLock';
import { InfoTooltip } from '../common/InfoTooltip';
import { LoadingImage } from '../common/LoadingIndicator';
export function FootballLogo({ src, name }: { src?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return <span className="football-logo" aria-hidden="true">{src && !failed ? <LoadingImage src={src} alt="" loading="lazy" onError={() => setFailed(true)} /> : <span>{name.split(' ').map(word => word[0]).slice(0, 3).join('')}</span>}</span>;
}

export function FootballDialog({ title, onClose, children, header, className = '' }: { title: string; onClose: () => void; children: ReactNode; header?: ReactNode; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    const unlock = openModalWithScrollLock(element);
    return () => { element.close(); unlock(); };
  }, []);
  return <dialog ref={dialog} className={`football-dialog scrollbar-subtle ${className}`} aria-labelledby="football-dialog-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => {
    if (event.target === event.currentTarget) {
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    }
  }}>
    <div className="football-dialog-heading">{header ?? <h2 id="football-dialog-title">{title}</h2>}<button type="button" className="football-button" onClick={onClose} autoFocus aria-label="Close details">×</button></div>
    {children}
  </dialog>;
}

export function FootballLeagueInfo({ name, explanation }: { name: string; explanation: string }) {
  return <InfoTooltip label={`About ${name}`} explanation={explanation} className="football-league-info" />;
}

export function FootballMatchTeams({ match, favoriteTeamIds }: { match: FootballMatch; favoriteTeamIds?: ReadonlySet<string> }) {
  const result = footballResult(match);
  return <>{(['home', 'away'] as const).map(side => {
    const team = match[side];
    const favorite = match.state !== 'post' && favoriteTeamIds?.has(team.id ?? '');
    const style = (result && result.winner !== 'draw' ? result.winner === side ? ' football-team-winner' : ' football-team-loser' : '') + (favorite ? ' football-team-favorite' : '');
    return <span className={`football-team${style}`} key={side}><FootballLogo src={team.logo} name={team.name} />{result?.winner === side || favorite ? <strong className="football-team-name">{team.name}</strong> : <span className="football-team-name">{team.name}</span>}{match.state !== 'pre' && team.score !== undefined ? <strong className="football-score">{team.score}</strong> : null}</span>;
  })}</>;
}

export function FootballNight() {
  return <span className="football-night" role="img" aria-label="Late night" title="Late night: 12 am–6 am">🌙</span>;
}

export function MatchRow({ match, data, now, onOpen, favoriteTeamIds }: { match: FootballMatch; data?: FootballCompetitionData; now: number; onOpen: (match: FootballMatch) => void; favoriteTeamIds?: ReadonlySet<string> }) {
  const stale = footballMatchIsStale(data, now, match);
  const warning = footballFreshnessWarning(data, now, match);
  const result = footballResult(match, favoriteTeamIds);
  const leagueName = footballCompetition(match.competition)?.name;
  const favoriteId = [match.home.id, match.away.id].find(id => id && favoriteTeamIds?.has(id));
  const untilStart = Date.parse(match.date) - now;
  const soon = !!favoriteId && !stale && match.state === 'pre' && match.timeConfirmed && untilStart > 0 && untilStart <= 86400_000;
  const live = match.state === 'in' && !stale;
  const style = { ...footballTeamStyle(favoriteId), '--football-pulse-duration': untilStart <= 3600_000 ? '3s' : '4s' } as CSSProperties;
  return <button type="button" className={`football-match${favoriteId ? ' football-match-favorite' : ''}${soon ? ' football-match-soon' : ''}${live && favoriteId ? ' football-match-live' : ''}`} style={style} data-match-id={match.id} onClick={() => onOpen(match)} aria-label={`Open ${match.home.name} vs ${match.away.name}, ${footballMatchStatus(match, stale, now)}`}>
    <span className="football-match-meta"><span title={leagueName}>{leagueName}</span><span className="football-match-state">{result?.tag ? <FootballResultBadge match={match} tag={result.tag} favoriteName={result.favoriteName} /> : <span className={live ? 'football-status football-status-live' : 'football-status'}>{footballMatchStatus(match, stale, now)}</span>}</span></span>
    <FootballMatchTeams match={match} favoriteTeamIds={favoriteTeamIds} />
    {match.home.penalties !== undefined && match.away.penalties !== undefined ? <span className="football-preview-note">Penalties: {match.home.penalties}–{match.away.penalties}</span> : null}
    <FootballCountdown match={match} now={now} />
    <span className="football-match-footer"><span className="football-match-time"><time dateTime={match.date} title={footballFriendlyDate(match.date, now, match.timeConfirmed)} aria-label={footballFriendlyDate(match.date, now, match.timeConfirmed)}>{footballFriendlyDate(match.date, now, match.timeConfirmed)}</time>{!match.timeConfirmed ? ' · Time not set' : ''}{footballLateNight(match) ? <FootballNight /> : null}</span><span aria-hidden="true">→</span></span>
    {warning ? <span className="football-match-freshness" data-freshness={warning} title={footballDataDetails(data, now, match)}>{warning} · details →</span> : null}
  </button>;
}

export function MatchGroup({ title, matches, data, now, onOpen, initial = 6, onViewAll, emptyMessage, headingLevel = 3, actions, description, favoriteTeamIds, total = matches.length }: { title: string; matches: FootballMatch[]; data: Map<string, FootballCompetitionData>; now: number; onOpen: (match: FootballMatch) => void; initial?: number; onViewAll?: () => void; emptyMessage?: string; headingLevel?: 2 | 3; actions?: ReactNode; description?: string; favoriteTeamIds?: ReadonlySet<string>; total?: number }) {
  const [expanded, setExpanded] = useState(false);
  if (!matches.length && !emptyMessage) return null;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const visible = !onViewAll && expanded ? matches : matches.slice(0, initial);
  return <section className="football-match-group" aria-label={title}>
    <div className="football-section-heading"><Heading>{title}</Heading><div className="football-section-actions">{actions}{onViewAll && total ? <button type="button" className="football-button" aria-label={`View all ${title}`} onClick={onViewAll}>View all →</button> : !onViewAll ? <span>{matches.length} {matches.length === 1 ? 'match' : 'matches'}</span> : null}</div></div>
    {description && matches.length ? <p className="football-preview-note">{description}</p> : null}
    {matches.length ? <><div className="football-match-grid">{visible.map(match => <MatchRow key={match.id} match={match} data={data.get(match.competition)} now={now} onOpen={onOpen} favoriteTeamIds={favoriteTeamIds} />)}</div>{onViewAll && matches.length > initial ? <p className="football-preview-note">{matches.every(match => match.state === 'post') ? `Latest ${visible.length} results` : `Next ${visible.length} matches`}</p> : null}</> : <p className="football-empty">{emptyMessage}</p>}
    {!onViewAll && matches.length > initial ? <button className="football-button football-show-more" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Show fewer' : `Show all ${matches.length} matches`}</button> : null}
  </section>;
}

