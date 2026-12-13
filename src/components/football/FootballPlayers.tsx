import { FootballYellowCardDetails } from './FootballYellowCardDetails';
import { PlayerViewTransition } from '../common/PlayerViewTransition';
import { InfoTooltip } from '../common/InfoTooltip';
import type { FootballMatch } from '../../types/football';
import { footballCompetition } from '../../data/footballCompetitions';
import { nextFootballPlayerMatch } from '../../state/footballPlayers';
import { FootballPlayerList, FootballSavedStatsIcon } from './FootballPlayerList';
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ReactNode, CSSProperties, PointerEvent, Ref } from 'react';
import { useFootballPlayers } from '../../hooks/useFootballPlayers';
import { DEFAULT_FOOTBALL_PLAYERS, isFootballPlayerIdentity, playerContribution, playerMatchSummary, playerScoredRecently } from '../../state/footballPlayers';
import type { FootballPlayer, FootballPlayerIdentity, FootballPlayerMatch } from '../../types/footballPlayers';
import { footballCalendarDate, footballDate, footballFriendlyDate, footballTime, mytDay } from '../../utils/football';
import { FootballPlayerMatchTooltip } from './FootballPlayerMatchTooltip';
import { FootballDialog } from './FootballCommon';
import { FOOTBALL_PLAYER_PORTRAITS } from '../../data/footballPlayerPortraits';
import type { FootballPlayerPortrait } from '../../data/footballPlayerPortraits';
import './footballPlayers.css';

function PlayerImage({ src, name, photo = false, portrait }: { src?: string; name: string; photo?: boolean; portrait?: FootballPlayerPortrait }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  const image = <img className={photo ? 'football-player-photo' : 'football-player-team-logo'} src={src} alt={photo ? name : ''} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
  return photo ? <span className="football-player-avatar" data-portrait={portrait ? 'true' : undefined} style={portrait ? { '--portrait-scale': portrait.scale ?? 2.4, '--portrait-origin': portrait.origin ?? 'center 6%' } as CSSProperties : undefined} title={portrait ? `Photo: ${portrait.source}` : name}>{image}</span> : image;
}
function PlayerStar({ player, selected, disabled, onToggle }: { player: FootballPlayerIdentity; selected: boolean; disabled?: boolean; onToggle: (player: FootballPlayerIdentity) => void }) {
  return <button type="button" className="football-star" aria-label={`${selected ? 'Unfollow' : 'Follow'} ${player.name}`} aria-pressed={selected} title={`${selected ? 'Unfollow' : 'Follow'} ${player.name}`} disabled={disabled} onClick={() => onToggle(player)}><span aria-hidden="true">{selected ? '★' : '☆'}</span></button>;
}
function PlayerOrder({ players, onToggle, onReorder }: { players: FootballPlayerIdentity[]; onToggle: (player: FootballPlayerIdentity) => void; onReorder: (id: string, targetId: string) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointerId: number; id: string; targetId: string; startY: number; y: number; grabOffset: number; moved: boolean } | undefined>(undefined);
  const scrollFrame = useRef<number | undefined>(undefined);
  const [active, setActive] = useState<{ id: string; targetId: string; offset: number; height: number; placeholderTop: number }>();
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => () => { if (scrollFrame.current !== undefined) cancelAnimationFrame(scrollFrame.current); }, []);
  const clearDrag = () => {
    drag.current = undefined;
    if (scrollFrame.current !== undefined) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = undefined;
    setActive(undefined);
  };
  const updateTarget = () => {
    const current = drag.current, element = list.current;
    if (!current || !element) return;
    const dialog = element.closest('dialog');
    if (dialog) {
      const bounds = dialog.getBoundingClientRect();
      if (current.y < bounds.top + 100) dialog.scrollTop -= 12;
      else if (current.y > bounds.bottom - 48) dialog.scrollTop += 12;
    }
    const rows = [...element.querySelectorAll<HTMLElement>('[data-saved-player-id]')];
    const source = rows.find(row => row.dataset.savedPlayerId === current.id);
    if (!source) return;
    const top = element.getBoundingClientRect().top, height = source.offsetHeight;
    const rowTop = Math.min(Math.max(0, current.y - current.grabOffset - top), element.clientHeight - height);
    // Compare layout slots, not animated rectangles, so moving neighbours cannot
    // change the target under a stationary pointer. Offsets also track scrolling.
    const nearest = rows.reduce((closest, row) => Math.abs(rowTop + height / 2 - (row.offsetTop + row.offsetHeight / 2)) < Math.abs(rowTop + height / 2 - (closest.offsetTop + closest.offsetHeight / 2)) ? row : closest, source);
    current.targetId = nearest.dataset.savedPlayerId!;
    const next = { id: current.id, targetId: current.targetId, offset: rowTop - source.offsetTop, height, placeholderTop: nearest.offsetTop };
    setActive(previous => previous?.id === next.id && previous.targetId === next.targetId && previous.offset === next.offset && previous.height === next.height && previous.placeholderTop === next.placeholderTop ? previous : next);
  };
  const autoScroll = () => {
    updateTarget();
    if (drag.current?.moved) scrollFrame.current = requestAnimationFrame(autoScroll);
  };
  const move = (id: string, targetId: string) => {
    const player = players.find(p => p.id === id), index = players.findIndex(p => p.id === targetId);
    if (!player || index < 0 || id === targetId) return;
    onReorder(id, targetId);
    setAnnouncement(`${player.name} moved to position ${index + 1} of ${players.length}.`);
    requestAnimationFrame(() => {
      const handle = list.current?.querySelector<HTMLButtonElement>(`[data-saved-player-id="${id}"] .football-player-drag-handle`);
      handle?.focus({ preventScroll: true });
      handle?.scrollIntoView({ block: 'nearest' });
    });
  };
  const finish = (event: PointerEvent<HTMLButtonElement>, cancel = false) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    clearDrag();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!cancel && current.moved) move(current.id, current.targetId);
  };
  const rowOffset = (id: string, index: number) => {
    if (!active) return 0;
    if (id === active.id) return active.offset;
    const from = players.findIndex(player => player.id === active.id), to = players.findIndex(player => player.id === active.targetId);
    return from < to && index > from && index <= to ? -active.height : from > to && index >= to && index < from ? active.height : 0;
  };
  return <><p className="football-context football-player-order-help" id="football-player-order-help">Drag the handle to change the order. With a keyboard, focus the handle and use the up or down arrow keys.</p>
    <div ref={list} className="football-player-saved-list" role="list" aria-label="Saved players" data-sorting={active ? 'true' : undefined}>{players.map((player, index) => <div className="football-player-managed" role="listitem" key={player.id} data-saved-player-id={player.id} data-dragging={active?.id === player.id || undefined} style={{ transform: `translate3d(0, ${rowOffset(player.id, index)}px, 0)` }}>
      <button type="button" className="football-button football-player-drag-handle" aria-label={`Reorder ${player.name}`} aria-describedby="football-player-order-help" aria-keyshortcuts="ArrowUp ArrowDown Home End" title={`Drag to reorder ${player.name}`} disabled={players.length < 2}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0 || players.length < 2) return;
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          const bounds = event.currentTarget.closest('[data-saved-player-id]')!.getBoundingClientRect();
          drag.current = { pointerId: event.pointerId, id: player.id, targetId: player.id, startY: event.clientY, y: event.clientY, grabOffset: event.clientY - bounds.top, moved: false };
        }}
        onPointerMove={event => {
          const current = drag.current;
          if (!current || current.pointerId !== event.pointerId || !list.current) return;
          if (!current.moved && Math.abs(event.clientY - current.startY) < 5) return;
          current.moved = true;
          current.y = event.clientY;
          updateTarget();
          if (scrollFrame.current === undefined) scrollFrame.current = requestAnimationFrame(autoScroll);
        }}
        onPointerUp={event => finish(event)} onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)}
        onKeyDown={event => {
          if (event.key === 'Escape' && drag.current) {
            event.preventDefault(); event.stopPropagation();
            const pointerId = drag.current.pointerId;
            clearDrag();
            if (event.currentTarget.hasPointerCapture(pointerId)) event.currentTarget.releasePointerCapture(pointerId);
            return;
          }
          const target = event.key === 'ArrowUp' ? index - 1 : event.key === 'ArrowDown' ? index + 1 : event.key === 'Home' ? 0 : event.key === 'End' ? players.length - 1 : undefined;
          if (target === undefined) return;
          event.preventDefault();
          if (players[target]) move(player.id, players[target].id);
        }}><svg viewBox="0 0 16 20" width="16" height="20" aria-hidden="true"><g fill="currentColor">{[4, 10, 16].flatMap(y => [5, 11].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" />))}</g></svg></button>
      <strong title={player.name}>{player.name}</strong><PlayerStar player={player} selected onToggle={onToggle} />
    </div>)}{active ? <span className="football-player-drop-slot" aria-hidden="true" style={{ top: active.placeholderTop, height: active.height }} /> : null}</div><p className="football-player-order-status" role="status" aria-live="polite">{announcement}</p></>;
}
function PlayerIdentity({ player, now, heading = false, compact=false, info, onOpen }: { player: FootballPlayer; now?: number; heading?: boolean; compact?:boolean; info?:ReactNode; onOpen?:()=>void }) {
  const selectedPortrait = FOOTBALL_PLAYER_PORTRAITS[player.id];
  const portrait = selectedPortrait;
  if(compact)return <div className="football-player-identity">
    <button type="button" className="football-player-avatar-open" aria-label={`View ${player.name} profile`} onClick={onOpen}><PlayerImage key={portrait?.url??player.photo} src={portrait?.url??player.photo} name={player.name} photo portrait={portrait}/></button>
    <div className="football-player-name football-player-name-row" title={player.name}><button type="button" className="football-player-name-button" title={player.name} aria-label={`Open ${player.name} stats`} onClick={onOpen}>{player.name}</button>{info}{player.availability&&<span className="football-player-availability">{player.availability}</span>}{now!==undefined&&playerScoredRecently(player,now)&&<span className="football-player-scored" role="img" aria-label="Scored in a match that started within the last 24 hours" title="Scored in a match that started within the last 24 hours">⚽</span>}</div>
    <button type="button" className="football-player-details football-player-club-button" aria-label={`View ${player.name} club and player details`} onClick={onOpen}>{player.team&&<span className="football-player-team" title={player.team.name}><PlayerImage src={player.team.logo} name={player.team.name}/><span>{player.team.name}</span></span>}{player.position&&<span className="football-player-position">{player.position}</span>}</button>
  </div>;
  return <div className="football-player-identity"><PlayerImage key={portrait?.url ?? player.photo} src={portrait?.url ?? player.photo} name={player.name} photo portrait={portrait} />{heading ? <h2 id="football-dialog-title">{player.name}</h2> : <strong className="football-player-name" title={player.name}><span className="football-player-name-text">{player.name}</span>{compact&&player.availability?<span className="football-player-availability">{player.availability}</span>:null}{compact&&now!==undefined&&playerScoredRecently(player,now)?<span className="football-player-scored" role="img" aria-label="Scored in a match that started within the last 24 hours" title="Scored in a match that started within the last 24 hours"> ⚽</span>:null}</strong>}
    {player.team || player.position || now !== undefined && playerScoredRecently(player, now) ? <span className="football-player-details">{player.team ? <span className="football-player-team" title={player.team.name}><PlayerImage src={player.team.logo} name={player.team.name} /><span>{player.team.name}</span></span> : null}{player.position ? <span className="football-player-position">{player.position}</span> : null}{!compact && now !== undefined && playerScoredRecently(player, now) ? <span className="football-player-scored" role="img" aria-label="Scored in a match that started within the last 24 hours" title="Scored in a match that started within the last 24 hours">⚽</span> : null}</span> : null}
    {!compact&&player.availability ? <span className="football-player-meta"><span className="football-player-availability">{player.availability}</span></span> : null}</div>;
}
function PlayerForm({ player }: { player: FootballPlayer }) {
  const [active, setActive] = useState<{ match: FootballPlayerMatch; anchor: HTMLButtonElement }>();
  const close = useCallback(() => setActive(undefined), []);
  const matches = [...player.matches!].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const tooltipId = `football-player-form-${player.id}`;
  return <div className="football-player-recent" onMouseLeave={event => { if (!event.currentTarget.contains(document.activeElement)) close(); }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
    <span className="football-player-label">Last 5 matches</span>
    <div className="football-player-form" aria-label="Last 5 club matches, newest on the left">{matches.map(match => <button type="button" className="football-player-dot" key={match.id} data-contribution={playerContribution(match) ? 'yes' : 'no'} aria-label={`${playerMatchSummary(match)} vs ${match.opponent} · ${footballDate(match.date)}`} aria-describedby={active?.match.id === match.id ? tooltipId : undefined} onMouseEnter={event => setActive({ match, anchor: event.currentTarget })} onFocus={event => setActive({ match, anchor: event.currentTarget })} onClick={event => setActive({ match, anchor: event.currentTarget })} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }} />)}</div>
    {active ? <FootballPlayerMatchTooltip id={tooltipId} match={active.match} team={player.team?.name} anchor={active.anchor} onClose={close} /> : null}
  </div>;
}
function PlayerCard({ player, now, onOpen, onToggle, animate }: { player: FootballPlayer; now: number; onOpen: () => void; onToggle: (player: FootballPlayerIdentity) => void; animate: boolean }) {
  const last = player.matches?.[0];
  const showForm = player.matches?.length === 5 && player.matches.every(match => playerContribution(match) !== undefined);
  return <article className="football-player-card" data-player-id={player.id} data-enter={animate || undefined} onClick={event => { if (!(event.target as Element).closest('button')) onOpen(); }}>
    <button type="button" className="football-player-open" aria-label={`Open ${player.name} stats`} onClick={onOpen} />
    <div className="football-player-content"><PlayerIdentity player={player} now={now} />
      {player.goals !== undefined || player.assists !== undefined ? <span className="football-player-season"><span className="football-player-label" title={[player.season, player.league].filter(Boolean).join(' · ')}>This season{player.league ? ` · ${player.league}` : ''}</span><span className="football-player-totals">{player.goals !== undefined ? <span><strong>{player.goals}</strong><small>Goals</small></span> : null}{player.assists !== undefined ? <span><strong>{player.assists}</strong><small>Assists</small></span> : null}</span></span> : null}
      {showForm ? <PlayerForm player={player} /> : null}
      {last ? <span className="football-player-last" title={`${playerMatchSummary(last, true)} vs ${last.opponent} · ${footballDate(last.date, false)}`}>{playerMatchSummary(last, true) ? `${playerMatchSummary(last, true)} ` : ''}vs {last.opponent} · {footballCalendarDate(last.date, now)}</span> : null}
      {player.error ? <span className="football-player-warning">{player.cached ? 'Saved stats' : 'Some stats unavailable'}</span> : null}
    </div><PlayerStar player={player} selected onToggle={onToggle} />
  </article>;
}
function PlayerManager({ favorites, onToggle, onReorder }: { favorites: FootballPlayerIdentity[]; onToggle: (player: FootballPlayerIdentity) => void; onReorder: (id: string, targetId: string) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FootballPlayerIdentity[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setError(''); setResults([]);
      if (query.trim().length < 2) { setLoading(false); return; }
      setLoading(true);
      void fetch(`/api/football/players?q=${encodeURIComponent(query.trim())}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]) })
        .then(async response => { const value = await response.json() as { players?: unknown }; if (!response.ok || !Array.isArray(value.players) || !value.players.every(isFootballPlayerIdentity)) throw new Error('Unavailable'); return value.players as FootballPlayerIdentity[]; })
        .then(players => { if (!controller.signal.aborted) setResults(players); })
        .catch(() => { if (!controller.signal.aborted) setError('Player search is unavailable. Please try again.'); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 350);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query, revision]);
  const selected = new Set(favorites.map(p => p.id));
  const clean = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const options = query.trim().length < 2 ? DEFAULT_FOOTBALL_PLAYERS : [...new Map([...results, ...DEFAULT_FOOTBALL_PLAYERS.filter(p => clean(p.name).includes(clean(query.trim())))].map(p => [p.id, p])).values()];
  const row = (player: FootballPlayerIdentity) => <div className="football-player-managed" key={player.id}><strong title={player.name}>{player.name}</strong><PlayerStar player={player} selected={selected.has(player.id)} disabled={!selected.has(player.id) && favorites.length >= 8} onToggle={onToggle} /></div>;
  return <div className="football-player-manager"><h3>Your players</h3><p className="football-context" role="status">{favorites.length} of 8 players followed{favorites.length >= 8 ? '. Remove a player to add another.' : '.'}</p>{favorites.length ? <PlayerOrder players={favorites} onToggle={onToggle} onReorder={onReorder} /> : null}
    {!favorites.length ? <p className="football-empty">Add a player to follow</p> : null}
    <label className="football-team-search-label" htmlFor="football-player-search">Find a player</label><input id="football-player-search" className="football-team-search" type="search" value={query} maxLength={80} onChange={event => { setQuery(event.target.value); setResults([]); setError(''); setLoading(event.target.value.trim().length >= 2); }} placeholder="Search by name" />
    <p className="football-context" role="status">{query.trim().length < 2 ? 'Suggestions below. Enter at least 2 letters to search ESPN.' : loading ? 'Searching ESPN…' : !options.length && !error ? 'No players found.' : 'Search results'}</p>
    {error ? <p className="football-notice" role="alert">{error} <button type="button" className="football-button" onClick={() => setRevision(v => v + 1)}>Retry search</button></p> : null}
    {options.map(row)}
  </div>;
}
export function FootballPlayers({ now, ref, matches=[], schedulesAvailable=false }: { now: number; matches?:FootballMatch[]; schedulesAvailable?:boolean; ref?: Ref<{ refresh: () => void }> }) {
  const { favorites, players, ready, loading, error, toggle, reorder, refresh } = useFootballPlayers();
  useImperativeHandle(ref, () => ({ refresh }), [refresh]);
  const [view,setView]=useState<'grid'|'list'>('list');
  const [selection, setSelection] = useState<FootballPlayer | 'edit'>();
  const [initialLoad, setInitialLoad] = useState(true);
  useEffect(() => { if (!loading && ready) { const timer = window.setTimeout(() => setInitialLoad(false), 400); return () => window.clearTimeout(timer); } }, [loading, ready]);
  const seasons=[...new Set(players.map(player=>player.season).filter(Boolean))];
  const updated = players.map(p => p.fetchedAt).sort()[0];
  const missing = favorites.filter(f => !players.some(p => p.id === f.id));
  return <section data-view={view} className="football-my-players" aria-labelledby="football-my-players-title" aria-busy={loading || !ready}>
    <div className="football-section-heading"><div className="football-player-heading-title"><h2 id="football-my-players-title">My Players</h2>{ready ? <span className="football-player-saved-count">{favorites.length} saved</span> : null}</div><div className="football-player-view-actions"><div className="football-player-view-switch sports-player-view-switch" role="group" aria-label="Player view"><button type="button" aria-pressed={view==='grid'} onClick={()=>setView('grid')}>Grid</button><button type="button" aria-pressed={view==='list'} onClick={()=>setView('list')}>List</button></div><button type="button" className="football-button" disabled={!ready} onClick={() => setSelection('edit')}>Edit my players</button></div></div>
    {(favorites.length || players.some(p => p.matches?.length === 5 && p.matches.every(m => playerContribution(m) !== undefined))) ? <div className="football-player-subbar">
      {favorites.length ? <p className="football-context football-player-scope">{seasons.length===1?<><strong>Season {seasons[0]?.replace('-', '–')}</strong> · </>:seasons.length>1?<><strong>Seasons {seasons.join(' / ')}</strong> · </>:null}Season totals are for each player’s league; recent form includes league and European club matches.</p> : null}
      {players.some(p => p.matches?.length === 5 && p.matches.every(m => playerContribution(m) !== undefined)) ? <p className="football-player-legend"><span><i data-contribution="yes" aria-hidden="true" />Goal or assist</span><span><i data-contribution="no" aria-hidden="true" />No goals or assists</span>{view==='grid'?<span>Newest on the left</span>:null}</p> : null}
    </div> : null}
    {(error || players.some(p => p.error)) && ready ? <p className="football-notice" role="alert">{error || 'Some player stats could not be updated. Saved stats keep their original update time.'} <button type="button" className="football-button" disabled={loading} onClick={refresh}>Retry player stats</button></p> : null}
    <PlayerViewTransition view={view}>{favorites.length ? view==='list'?<FootballPlayerList renderNext={player=>{
      const next=nextFootballPlayerMatch(player,matches,now);
      if(!next)return <span className="football-player-next-empty">{!schedulesAvailable||!player.team?.id?'Next match unavailable':'No upcoming club match in available schedules'}</span>;
      const opponent=next.home.id===player.team?.id?next.away.name:next.home.name;
      return <InfoTooltip className="football-player-next-preview" label={`Next match details for ${player.name}`} prefer="below" trigger={<span className="football-player-next-copy"><strong>vs {opponent}</strong><span>{footballFriendlyDate(next.date,now,next.timeConfirmed)}{next.timeConfirmed?'':' · Time TBC'}</span></span>} explanation={<span className="football-player-next-details">
        <strong className="football-tip-title">{next.home.name} vs {next.away.name}</strong>
        <span className="football-tip-tags">
          <span className="football-tip-pill">{footballCompetition(next.competition)?.name??next.competition}</span>
          <span className="football-tip-status">{next.status}</span>
        </span>
        <span className="football-tip-meta-list">
          <time className="football-tip-date" dateTime={next.date}>{footballDate(next.date,next.timeConfirmed)}{next.timeConfirmed?'':' · Time TBC'}</time>
          {next.venue&&<span className="football-tip-sub">{next.venue}</span>}
          {next.stage&&<span className="football-tip-sub">{next.stage}</span>}
          {next.note&&<span className="football-tip-sub">{next.note}</span>}
        </span>
        <small className="football-tip-disclaimer">Club’s next listed fixture; player appearance is not confirmed.</small>
      </span>}/>;
    }} favorites={favorites} players={players} loading={loading} ready={ready} onReorder={reorder} onRetry={refresh} renderIdentity={(player,info)=><PlayerIdentity player={player} now={now} compact info={info} onOpen={()=>setSelection(player)}/>} onRemove={toggle} renderRecent={player=>player.matches?.length===5&&player.matches.every(match=>playerContribution(match)!==undefined)?<PlayerForm player={player}/>:<span className="football-context">{player.matches?.length?`${player.matches.length} matches available in details`:'Recent matches unavailable'}</span>}/>:<div id="football-player-cards" className="football-player-grid" aria-label="My player cards">{favorites.map(favorite => {
      const player = players.find(p => p.id === favorite.id);
      return player ? <PlayerCard key={player.id} player={player} now={now} animate={initialLoad && !loading} onOpen={() => setSelection(player)} onToggle={toggle} /> : loading || !ready ? <div key={favorite.id} className="football-player-card football-player-skeleton" aria-label={`Loading ${favorite.name}`}><span /><span /><span /></div> : <article key={favorite.id} className="football-player-card football-player-unavailable"><strong title={favorite.name}>{favorite.name}</strong><p>Player stats could not be loaded.</p><button type="button" className="football-button" onClick={refresh}>Try again</button><PlayerStar player={favorite} selected onToggle={toggle} /></article>;
    })}</div> : ready ? <p className="football-empty"><button className="football-button" type="button" onClick={() => setSelection('edit')}>Add a player to follow</button></p> : null}
    </PlayerViewTransition>
    {updated ? <p className="football-table-updated">Last updated {mytDay(updated) === mytDay(now) ? footballTime(updated) : footballFriendlyDate(updated, now)} · ESPN{players.some(p => p.cached) || error ? <FootballSavedStatsIcon/> : null}{missing.length && !loading ? ' · Some players unavailable' : ''}</p> : null}
    {selection === 'edit' ? <FootballDialog title="Edit my players" onClose={() => setSelection(undefined)}><PlayerManager favorites={favorites} onToggle={toggle} onReorder={reorder} /></FootballDialog> : selection ? <FootballDialog title={selection.name} className="football-player-dialog" header={<PlayerIdentity player={selection} heading />} onClose={() => setSelection(undefined)}><div className="football-player-overview"><div className="football-player-dialog-section-head"><h3>Season stats</h3>{selection.league || selection.season ? <span>{[selection.league, selection.season].filter(Boolean).join(' · ')}</span> : selection.team?.name ? <span>{selection.team.name}</span> : null}</div><dl className="football-player-full-stats">
        <div className="football-player-stats-primary">{([['goals','Goals'],['assists','Assists'],['appearances','Apps']] as const).map(([key,label])=><div className="football-player-stat-tile" data-stat={key} key={key}><dt>{label}</dt><dd>{selection[key]??'—'}</dd></div>)}</div>
        <div className="football-player-stats-secondary">{([['totalShots','Shots'],['shotsOnTarget','SOT'],['yellowCards','YC']] as const).map(([key,label])=><div className="football-player-stat-tile" data-stat={key} key={key}><dt><span>{label}</span>{key==='shotsOnTarget'&&selection.totalShots!==undefined&&selection.totalShots>0&&selection.shotsOnTarget!==undefined?<span className="football-stat-sub">· {((selection.shotsOnTarget/selection.totalShots)*100).toFixed(1)}%</span>:null}</dt><dd>{selection[key]??'—'}</dd></div>)}</div>
      </dl>
      {selection.matches?.length ? (() => {
        const matchCompetitions = [...new Set(selection.matches.map(m => m.competition).filter((c): c is string => !!c))];
        const matchScope = matchCompetitions.length > 1 ? 'League & Europe' : (matchCompetitions[0] ?? selection.league);
        return <><div className="football-player-dialog-section-head"><h3>Last {selection.matches.length} {selection.matches.length === 1 ? 'match' : 'matches'}</h3>{matchScope ? <span>{matchScope}</span> : null}</div><ol className="football-player-match-list">{selection.matches.map(match => <li key={match.id}><div className="football-player-match-copy"><strong title={match.opponent}>vs {match.opponent}</strong><span className="football-player-match-detail"><time dateTime={match.date}>{footballCalendarDate(match.date, now)}</time>{match.competition ? <span> · {match.competition}</span> : null}{playerMatchSummary(match) ? <span> · {playerMatchSummary(match)}</span> : null}</span></div>{match.result || match.score ? <span className="football-player-match-result">{match.result ? <span className="football-player-result-badge" data-result={match.result}>{match.result}</span> : null}{match.result && match.score ? ' ' : null}{match.score ? <strong className="football-player-match-score">{match.score}</strong> : null}</span> : null}</li>)}</ol></>;
      })() : null}
      {selection.yellowCards!==undefined&&selection.yellowCards>0?<section className="football-player-yellow-section" aria-label="Yellow-card history"><h3>Yellow-card history</h3><FootballYellowCardDetails player={selection} compact={false} now={now}/></section>:null}
      {selection.error ? <p className="football-notice">{selection.error}</p> : null}<div className="football-player-footer">{selection.link ? <a href={selection.link} target="_blank" rel="noreferrer">See full stats on ESPN ↗</a> : null}<p className="football-context">Last updated {mytDay(selection.fetchedAt) === mytDay(now) ? footballTime(selection.fetchedAt) : footballFriendlyDate(selection.fetchedAt, now)} · ESPN{selection.cached ? ' · Saved stats' : ''}</p>{FOOTBALL_PLAYER_PORTRAITS[selection.id]?.sourceUrl ? <a className="football-player-photo-credit" href={FOOTBALL_PLAYER_PORTRAITS[selection.id].sourceUrl} target="_blank" rel="noreferrer">Photo: {FOOTBALL_PLAYER_PORTRAITS[selection.id].source} ↗</a> : !FOOTBALL_PLAYER_PORTRAITS[selection.id] && selection.photo?.startsWith('https://r2.thesportsdb.com/') ? <a className="football-player-photo-credit" href="https://www.thesportsdb.com/" target="_blank" rel="noreferrer">Photo: TheSportsDB ↗</a> : null}</div>
    </div></FootballDialog> : null}
  </section>;
}
