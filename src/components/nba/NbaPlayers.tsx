import { PlayerViewTransition } from '../common/PlayerViewTransition';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { CollisionDetection, DragEndEvent } from '@dnd-kit/core';
import type { NbaPlayerSort } from '../../utils/nbaPlayerSort';
import { SortablePlayerCard } from './SortablePlayer';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import { useNbaRecentGames } from '../../hooks/useNbaRecentGames';
import { getStorageClient } from '../../state/storageClient';
import { FootballDialog } from '../football/FootballCommon';
import { NbaPlayerList } from './NbaPlayerList';
import type { NbaPlayer, NbaPlayerIdentity } from '../../types/nbaPlayers';
import './nbaPlayers.css';

const defaults: NbaPlayerIdentity[] = [
  { id: '1966', name: 'LeBron James' }, { id: '3975', name: 'Stephen Curry' },
  { id: '3945274', name: 'Luka Dončić' }, { id: '4278073', name: 'Shai Gilgeous-Alexander' },
  { id: '5104157', name: 'Victor Wembanyama' }, { id: '3202', name: 'Kevin Durant' },
];
const validIdentity = (value: unknown): value is NbaPlayerIdentity => !!value && typeof value === 'object' && typeof (value as NbaPlayerIdentity).id === 'string' && /^\d{1,12}$/.test((value as NbaPlayerIdentity).id) && typeof (value as NbaPlayerIdentity).name === 'string' && !!(value as NbaPlayerIdentity).name.trim();
const normalize = (value: unknown): NbaPlayerIdentity[] => Array.isArray(value) ? [...new Map(value.filter(validIdentity).map(p => [p.id, { id: p.id, name: p.name }])).values()].slice(0, 14) : defaults;
const dragFeedback = (duration: number) => {
  if (!window.matchMedia('(pointer: coarse)').matches || typeof navigator.vibrate !== 'function') return;
  try { navigator.vibrate(duration); } catch { /* Haptics are optional. */ }
};

export function NbaPlayers({ revision }: { revision: number }) {
  const [favorites, save] = useLocalStorage('lifecalc.nba.favoritePlayers.v2', defaults, normalize);
  const [ready, setReady] = useState(false);
  const [players, setPlayers] = useState<Record<string, NbaPlayer>>(() => {
    try {
      const cached: unknown = JSON.parse(localStorage.getItem('lifecalc.nba.players.v1') ?? '{}');
      if (!cached || typeof cached !== 'object' || Array.isArray(cached)) return {};
      return Object.fromEntries(Object.entries(cached).filter(([, value]) => validIdentity(value) && typeof (value as NbaPlayer).season === 'string' && Number.isFinite(Date.parse((value as NbaPlayer).fetchedAt))).map(([id, value]) => [id, { ...(value as NbaPlayer), cached: true }]));
    } catch { return {}; }
  });
  const [failed, setFailed] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [view, setView] = useState<'grid' | 'list'>('list');
  const changeView = (next:'grid'|'list') => setView(next);
  const recentGames = useNbaRecentGames(favorites, ready && view === 'list', revision);
  const [sort, setSort] = useState<NbaPlayerSort>();
  const [activeId, setActiveId] = useState<string>();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const collisionDetection: CollisionDetection = args => args.pointerCoordinates ? pointerWithin(args) : closestCenter(args);
  const finishDrag = ({ active, over }: DragEndEvent) => {
    setActiveId(undefined);
    if (!over || active.id === over.id) return;
    dragFeedback(10);
    void save(current => {
      const from = current.findIndex(player => player.id === active.id), to = current.findIndex(player => player.id === over.id);
      return from < 0 || to < 0 ? current : arrayMove(current, from, to);
    });
  };
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<NbaPlayerIdentity[]>([]);
  const [searchState, setSearchState] = useState('');
  const [retry, setRetry] = useState(0);
  const ids = favorites.map(p => p.id).sort().join(',');
  useEffect(() => {
    let mounted = true;
    const client = getStorageClient();
    void (async () => {
      await Promise.all([client.synchronize('lifecalc.nba.favoritePlayers'), client.synchronize('lifecalc.nba.favoritePlayers.v2')]);
      if (!mounted) return;
      if (client.read('lifecalc.nba.favoritePlayers.v2') === null) {
        let previous: NbaPlayerIdentity[] = [];
        try { previous = normalize(JSON.parse(client.read('lifecalc.nba.favoritePlayers') ?? '[]')); } catch { /* Preserve defaults when there is no valid old list. */ }
        await client.write({ 'lifecalc.nba.favoritePlayers.v2': JSON.stringify(normalize([...previous, ...defaults])) });
      }
      if (mounted) setReady(true);
    })();
    return () => { mounted = false; };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    if (!ready || !ids) return () => controller.abort();
    queueMicrotask(() => { setLoading(true); setFailed([]); });
    void Promise.all(ids.split(',').map(async id => {
      try {
        const response = await fetch(`/api/nba/players?id=${id}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(65000)]) });
        const value = await response.json() as { player?: NbaPlayer; cached?: boolean; warning?: string };
        if (!response.ok || !value.player || value.player.id !== id) throw new Error('Unavailable');
        if (!controller.signal.aborted) setPlayers(previous => { const next = { ...previous, [id]: { ...value.player!, cached: value.cached, warning: value.warning } }; try { localStorage.setItem('lifecalc.nba.players.v1', JSON.stringify(next)); } catch { /* Optional cache. */ } return next; });
      } catch { if (!controller.signal.aborted) setFailed(previous => [...previous, id]); }
    })).then(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [ids, ready, revision, retry]);
  useEffect(() => {
    const controller = new AbortController();
    if (!editing || query.trim().length < 2) return () => controller.abort();
    const timer = window.setTimeout(() => {
      setSearchState('Searching ESPN…');
      void fetch(`/api/nba/players?q=${encodeURIComponent(query.trim())}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]) }).then(async response => {
        const value = await response.json() as { players?: unknown }; if (!response.ok || !Array.isArray(value.players)) throw new Error('Unavailable');
        if (!controller.signal.aborted) { setResults(value.players.filter(validIdentity)); setSearchState(value.players.length ? 'Search results' : 'No players found.'); }
      }).catch(() => { if (!controller.signal.aborted) setSearchState('Player search is unavailable. Try again.'); });
    }, 350);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query, editing]);
  const toggle = (player: NbaPlayerIdentity) => void save(current => current.some(p => p.id === player.id) ? current.filter(p => p.id !== player.id) : current.length < 14 ? [...current, player] : current);
  const visiblePlayers = favorites.flatMap(favorite => players[favorite.id] ? [players[favorite.id]] : []);
  const allCached = visiblePlayers.length > 0 && visiblePlayers.length === favorites.length && visiblePlayers.every(player => player.cached || failed.includes(player.id));
  const seasons = [...new Set(visiblePlayers.map(player => player.season))];
  const formatUpdate = (date: string) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(date));
  const formatFooterUpdate = (date: string) => {
    const day = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' });
    const sameDay = day.format(new Date(date)) === day.format(new Date());
    return new Intl.DateTimeFormat('en-GB', { ...(sameDay ? {} : { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(date));
  };
  return <section className="nba-section nba-players" aria-labelledby="nba-players-title">
    <header className="nba-players-header">
      <div className="nba-players-heading">
        <div className="nba-players-title">
          <h2 id="nba-players-title">My Players</h2>
          {ready ? (
            <span className="nba-players-count" aria-label={`${favorites.length} of 14 players followed`} title={`${favorites.length} of 14 players followed`}>
              {favorites.length} / 14 followed
            </span>
          ) : null}
          {allCached && view === 'grid' ? (
            <span className="nba-players-cache-badge" title="Showing saved ESPN data; each card shows when it was updated.">
              Cached
            </span>
          ) : null}
        </div>
        <div className="nba-players-meta" aria-label="Player statistics scope">
          <span className="nba-players-meta-season">
            {seasons.length === 1 ? `${seasons[0]} ` : seasons.length > 1 ? 'Multiple seasons · ' : ''}Regular Season
          </span>
          <span className="nba-players-meta-chip">Per-game averages</span>
          <span className="nba-players-meta-chip">ESPN</span>
        </div>
      </div>
      <div className="nba-players-actions"><div className="nba-player-view-switch sports-player-view-switch" role="group" aria-label="Player view"><button type="button" aria-pressed={view === 'grid'} onClick={() => changeView('grid')}>Grid</button><button type="button" aria-pressed={view === 'list'} onClick={() => changeView('list')}>List</button></div><button type="button" className="football-button" disabled={!ready} onClick={() => setEditing(true)}>Edit my players</button></div>
    </header>
    <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragStart={({ active }) => { setActiveId(String(active.id)); dragFeedback(8); }} onDragEnd={finishDrag} onDragCancel={() => setActiveId(undefined)}>
    <SortableContext items={favorites.map(player => player.id)} strategy={view === 'grid' ? rectSortingStrategy : verticalListSortingStrategy}>
    <PlayerViewTransition view={view}>{favorites.length ? view === 'list' ? <NbaPlayerList favorites={favorites} players={players} failed={failed} loading={loading} allCached={allCached} mixedSeasons={seasons.length > 1} sort={sort} setSort={setSort} onRetry={() => setRetry(value => value + 1)} recentGames={recentGames.states} onRetryRecent={recentGames.retry} /> : <div className="nba-player-grid">{favorites.map(favorite => {
      const player = players[favorite.id], error = failed.includes(favorite.id);
      return <SortablePlayerCard id={favorite.id} name={favorite.name} key={favorite.id}>
        <div className="nba-player-identity"><span className="nba-player-avatar" style={{ viewTransitionName: `nba-player-${favorite.id}` }} aria-hidden="true">{player?.photo ? <img src={player.photo} alt="" loading="lazy" /> : <span>{favorite.name.split(/\s+/).map(part => part[0]).slice(0, 2).join('')}</span>}</span><div><h3 title={favorite.name}>{favorite.name}</h3><span title={player ? [player.jersey !== undefined ? `#${player.jersey}` : undefined, player.team, player.position].filter(Boolean).join(' · ') : undefined}>{player?.teamLogo ? <img className="nba-player-team-logo" src={player.teamLogo} alt="" aria-hidden="true" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} /> : null}{player ? [player.jersey !== undefined ? `#${player.jersey}` : undefined, player.teamShortName || player.teamAbbreviation || player.team, player.position].filter(Boolean).join(' · ') : loading && !error ? 'Loading ESPN stats…' : 'Stats unavailable'}</span></div></div>
        {player ? <><p className="nba-player-season">{seasons.length > 1 ? `${player.season} · ` : ''}{player.games ? <abbr title={player.teamGames !== undefined ? 'Player games played / current team games completed' : 'Games played'}>{player.games}{player.teamGames !== undefined ? ` / ${player.teamGames}` : ''} GP</abbr> : 'Games played not reported'}{!allCached && (player.cached || error) ? ' · Cached' : ''}</p><div className="nba-player-stats">{([['PPG', 'Points per game', player.points], ['RPG', 'Rebounds per game', player.rebounds], ['APG', 'Assists per game', player.assists]] as const).map(([label, description, value]) => <div key={label}><strong>{value ?? '—'}</strong><span title={description}><abbr title={description}>{label}</abbr></span></div>)}</div><div className="nba-player-footer"><time className="nba-player-source" dateTime={player.fetchedAt} title={`Updated ${formatUpdate(player.fetchedAt)} MYT`} aria-label={`Updated ${formatUpdate(player.fetchedAt)} MYT`}>Updated {formatFooterUpdate(player.fetchedAt)} MYT</time><a href={`https://www.espn.com/nba/player/stats/_/id/${player.id}`} target="_blank" rel="noreferrer">ESPN Stats ↗</a></div></> : null}
        {error || player?.warning ? <p className="football-notice" role="status">{player ? 'Could not refresh. Showing saved stats.' : 'Player stats could not be loaded.'} <button type="button" className="football-button" onClick={() => setRetry(v => v + 1)}>Retry</button></p> : null}
      </SortablePlayerCard>;
    })}</div> : ready ? <p className="nba-empty"><button type="button" className="football-button" onClick={() => setEditing(true)}>Add a player to follow</button></p> : <p className="nba-empty">Loading saved players…</p>}
    </PlayerViewTransition></SortableContext>
    <DragOverlay dropAnimation={window.matchMedia('(prefers-reduced-motion: reduce)').matches ? null : { duration: 240, easing: 'cubic-bezier(.2, 1.2, .3, 1)' }}>{activeId ? (() => { const favorite = favorites.find(item => item.id === activeId); const player = players[activeId]; return favorite ? <div className={`nba-player-drag-overlay ${view === 'grid' ? 'nba-player-card' : 'nba-player-drag-row-overlay'}`}><div className="nba-player-drag-preview">{player?.photo ? <img src={player.photo} alt="" /> : <span aria-hidden="true">{favorite.name.split(/\s+/).map(part => part[0]).slice(0, 2).join('')}</span>}<div><strong>{favorite.name}</strong><small>{[player?.team, player?.position].filter(Boolean).join(' · ')}</small></div></div>{view === 'grid' && player ? <div className="nba-player-stats">{([['PPG', player.points], ['RPG', player.rebounds], ['APG', player.assists]] as const).map(([label, value]) => <div key={label}><strong>{value ?? '—'}</strong><span>{label}</span></div>)}</div> : null}</div> : null; })() : null}</DragOverlay>
    </DndContext>
    {editing ? <FootballDialog title="Edit my NBA players" className="nba-dialog" onClose={() => setEditing(false)}>
      <div className="nba-player-manager">
        <section className="nba-player-manager-search" aria-label="Find a player">
          <label htmlFor="nba-player-search">Find a player</label>
          <div className="nba-player-search-field">
            <Search size={16} className="nba-player-search-icon" aria-hidden="true" />
            <input id="nba-player-search" className="football-team-search" type="search" value={query} maxLength={80} placeholder="Search by name" onChange={event => { setQuery(event.target.value); setResults([]); setSearchState(''); }} />
          </div>
          <p className="nba-player-search-status" role="status">{query.trim().length < 2 ? 'Enter at least 2 letters to search ESPN.' : searchState || 'Searching ESPN…'}</p>
          {results.length ? <div className="nba-player-manager-list nba-player-search-results">{results.map(player => {
            const followed = favorites.some(p => p.id === player.id);
            const loaded = players[player.id];
            const initials = player.name.split(/\s+/).map(part => part[0]).slice(0, 2).join('');
            return <div className="nba-player-option" key={player.id}>
              <div className="nba-player-option-identity">
                <span className="nba-player-option-avatar" aria-hidden="true">{loaded?.photo ? <img src={loaded.photo} alt="" loading="lazy" /> : <span>{initials}</span>}</span>
                <div className="nba-player-option-meta">
                  <strong>{player.name}</strong>
                  {loaded ? <span>{loaded.teamLogo ? <img className="nba-player-team-logo" src={loaded.teamLogo} alt="" aria-hidden="true" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} /> : null}{[loaded.jersey !== undefined ? `#${loaded.jersey}` : undefined, loaded.teamShortName || loaded.teamAbbreviation || loaded.team, loaded.position].filter(Boolean).join(' · ')}</span> : null}
                </div>
              </div>
              <button type="button" className={`football-button nba-player-action ${followed ? 'nba-player-action-remove' : 'nba-player-action-follow'}`} aria-pressed={followed} disabled={!followed && favorites.length >= 14} onClick={() => toggle(player)}>{followed ? 'Remove' : 'Follow'}</button>
            </div>;
          })}</div> : null}
        </section>

        <section className="nba-player-manager-followed" aria-labelledby="nba-player-manager-heading">
          <div className="nba-player-manager-head">
            <h3 id="nba-player-manager-heading">Your players</h3>
            <span className={`nba-player-manager-count${favorites.length >= 14 ? ' is-full' : ''}`} aria-label={`${favorites.length} of 14 players followed`}>{favorites.length} / 14 followed</span>
          </div>
          <div className="nba-player-manager-meter" aria-hidden="true"><span style={{ width: `${Math.min(100, (favorites.length / 14) * 100)}%` }} /></div>
          {favorites.length ? <div className="nba-player-manager-list">{favorites.map(player => {
            const loaded = players[player.id];
            const initials = player.name.split(/\s+/).map(part => part[0]).slice(0, 2).join('');
            const subtitle = loaded ? [loaded.jersey !== undefined ? `#${loaded.jersey}` : undefined, loaded.teamShortName || loaded.teamAbbreviation || loaded.team, loaded.position].filter(Boolean).join(' · ') : '';
            return <div className="nba-player-option" key={player.id}>
              <div className="nba-player-option-identity">
                <span className="nba-player-option-avatar" aria-hidden="true">{loaded?.photo ? <img src={loaded.photo} alt="" loading="lazy" /> : <span>{initials}</span>}</span>
                <div className="nba-player-option-meta">
                  <strong>{player.name}</strong>
                  {subtitle ? <span>{loaded?.teamLogo ? <img className="nba-player-team-logo" src={loaded.teamLogo} alt="" aria-hidden="true" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} /> : null}{subtitle}</span> : null}
                </div>
              </div>
              <button type="button" className="football-button nba-player-action nba-player-action-remove" onClick={() => toggle(player)}>Remove</button>
            </div>;
          })}</div> : <p className="nba-player-manager-empty">No players followed yet. Search above to add up to 14 players.</p>}
        </section>
      </div>
    </FootballDialog> : null}
  </section>;
}
