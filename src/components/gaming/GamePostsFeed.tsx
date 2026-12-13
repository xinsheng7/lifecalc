'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, RefreshCw, Search, X } from 'lucide-react';
import { LoadingLabel } from '@/src/components/common/LoadingIndicator';
import type { GamingPostCategory, GamingPostGameId, GamingPostsSnapshot } from '@/src/types/gamingPosts';
import {
  formatGamingPostDate,
  formatGamingPostFullDateTime,
  GAMING_POSTS_GAME_BY_ID,
  GAMING_POSTS_GAMES,
  isValidGamingPostsSnapshot,
  readCachedGamingNewsSchedules,
  writeCachedGamingNewsSchedules,
  writeCachedGamingPosts,
} from '@/src/utils/gamingPosts';

type GameFilter = 'all' | GamingPostGameId;
type CategoryFilter = 'all' | GamingPostCategory;

const INITIAL_VISIBLE_COUNT = 20;

const CATEGORY_LABELS: Record<GamingPostCategory, string> = {
  notice: 'Notice',
  event: 'Event',
  info: 'Info',
};

function formatFetchedClock(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Singapore',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
}

function syncNewsSchedulesFromSnapshot(snapshot: GamingPostsSnapshot) {
  writeCachedGamingPosts(snapshot.posts);
  const incoming = snapshot.schedules ?? [];
  const failedGames = new Set(snapshot.sources.filter(s => !s.ok).map(s => s.gameId));
  if (failedGames.size === 0) {
    writeCachedGamingNewsSchedules(incoming);
    return;
  }
  const preserved = readCachedGamingNewsSchedules().filter(s => failedGames.has(s.gameId));
  writeCachedGamingNewsSchedules([...incoming, ...preserved]);
}

export function GamePostsFeed() {
  const [snapshot, setSnapshot] = useState<GamingPostsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [selectedGame, setSelectedGame] = useState<GameFilter>('all');
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT);

  const abortRef = useRef<AbortController | null>(null);

  const loadSnapshot = useCallback(async (forceRefresh: boolean, signal: AbortSignal): Promise<GamingPostsSnapshot> => {
    const endpoint = forceRefresh ? '/api/gaming/posts?refresh=1' : '/api/gaming/posts';
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json' },
      signal,
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
        ? payload.error
        : 'Official game news feeds could not be loaded right now.';
      throw new Error(message);
    }
    if (!isValidGamingPostsSnapshot(payload)) {
      throw new Error('Official game news response had an unexpected format.');
    }
    return payload;
  }, []);

  const handleRefresh = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRefreshing(true);
    setError('');
    try {
      const next = await loadSnapshot(true, controller.signal);
      syncNewsSchedulesFromSnapshot(next);
      setSnapshot(next);
      setNowMs(Date.now());
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Official game news feeds could not be loaded right now.');
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [loadSnapshot]);

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;

    void loadSnapshot(false, controller.signal)
      .then(next => {
        if (controller.signal.aborted) return;
        syncNewsSchedulesFromSnapshot(next);
        setSnapshot(next);
        setNowMs(Date.now());
        setError('');
      })
      .catch(err => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Official game news feeds could not be loaded right now.');
      })
      .finally(() => {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [loadSnapshot]);

  const countsByGame = useMemo(() => {
    const counts: Record<GamingPostGameId, number> = {
      'genshin-impact': 0,
      'zenless-zone-zero': 0,
      'wuthering-waves': 0,
      'honkai-star-rail': 0,
    };
    for (const post of snapshot?.posts ?? []) {
      counts[post.gameId] += 1;
    }
    return counts;
  }, [snapshot]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredPosts = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.posts.filter(post => {
      if (selectedGame !== 'all' && post.gameId !== selectedGame) return false;
      if (selectedCategory !== 'all' && post.category !== selectedCategory) return false;
      if (normalizedQuery) {
        const haystack = `${post.title} ${post.gameTitle} ${post.gameShortTitle} ${post.category}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [snapshot, selectedGame, selectedCategory, normalizedQuery]);

  const visiblePosts = filteredPosts.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredPosts.length - visiblePosts.length);
  const hasActiveFilters = selectedGame !== 'all' || selectedCategory !== 'all' || normalizedQuery.length > 0;

  const resetFilters = () => {
    setSelectedGame('all');
    setSelectedCategory('all');
    setSearchQuery('');
    setVisibleCount(INITIAL_VISIBLE_COUNT);
  };

  const fetchedClock = snapshot ? formatFetchedClock(snapshot.fetchedAt) : '';

  return (
    <section className="gaming-posts-section" aria-labelledby="gaming-posts-title">
      <div className="gaming-posts-header">
        <div className="gaming-posts-heading">
          <p className="game-updates-eyebrow">Official news feed</p>
          <h2 id="gaming-posts-title">Latest posts across all 4 games</h2>
          <p className="gaming-posts-source-note">
            Live announcements, events, and previews from HoYoLAB (Genshin, ZZZ, HSR) plus Kuro Games and official YouTube (WuWa).
          </p>
        </div>

        <div className="gaming-posts-header-actions">
          {snapshot && (
            <span
              className="gaming-posts-freshness"
              title={`Last fetched ${formatGamingPostFullDateTime(snapshot.fetchedAt)}`}
            >
              <span className={`gaming-posts-freshness-dot ${snapshot.cached ? 'is-cached' : 'is-live'}`} aria-hidden="true" />
              <span>
                {snapshot.cached ? 'Cached' : 'Live'}
                {fetchedClock ? ` (${fetchedClock} MYT)` : ''}
              </span>
            </span>
          )}
          <button
            type="button"
            className="ui-button ui-secondary gaming-posts-refresh-btn"
            disabled={loading || refreshing}
            aria-busy={loading || refreshing}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw size={14} className={refreshing ? 'is-spinning' : undefined} aria-hidden="true" />
            <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      <div className="gaming-posts-controls">
        <div className="gaming-posts-game-filters" role="group" aria-label="Filter posts by game">
          <button
            type="button"
            className={`gaming-filter-chip ${selectedGame === 'all' ? 'is-active' : ''}`}
            aria-pressed={selectedGame === 'all'}
            onClick={() => {
              setSelectedGame('all');
              setVisibleCount(INITIAL_VISIBLE_COUNT);
            }}
          >
            <span>All</span>
            {snapshot && <span className="gaming-filter-count">{snapshot.posts.length}</span>}
          </button>
          {GAMING_POSTS_GAMES.map(game => (
            <button
              key={game.gameId}
              type="button"
              className={`gaming-filter-chip is-${game.accent} ${selectedGame === game.gameId ? 'is-active' : ''}`}
              aria-pressed={selectedGame === game.gameId}
              onClick={() => {
                setSelectedGame(game.gameId);
                setVisibleCount(INITIAL_VISIBLE_COUNT);
              }}
            >
              <span>{game.shortTitle}</span>
              {snapshot && <span className="gaming-filter-count">{countsByGame[game.gameId]}</span>}
            </button>
          ))}
        </div>

        <div className="gaming-posts-secondary-controls">
          <label className="gaming-posts-cat-label">
            <span className="sr-only">Filter by post type</span>
            <select
              aria-label="Filter by post type"
              className="gaming-posts-cat-select"
              value={selectedCategory}
              onChange={e => {
                const next = e.currentTarget.value as CategoryFilter;
                setSelectedCategory(next);
                setVisibleCount(INITIAL_VISIBLE_COUNT);
              }}
            >
              <option value="all">All types</option>
              <option value="notice">Notice</option>
              <option value="event">Event</option>
              <option value="info">Info</option>
            </select>
          </label>

          <div className="gaming-posts-search-wrap">
            <Search size={14} className="gaming-posts-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="gaming-posts-search"
              aria-label="Search game posts"
              placeholder="Filter titles…"
              value={searchQuery}
              onChange={e => {
                const next = e.currentTarget.value;
                setSearchQuery(next);
                setVisibleCount(INITIAL_VISIBLE_COUNT);
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="gaming-posts-search-clear"
                aria-label="Clear search"
                onClick={() => {
                  setSearchQuery('');
                  setVisibleCount(INITIAL_VISIBLE_COUNT);
                }}
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {snapshot?.warning && (
        <p className="gaming-posts-warning" role="status">
          {snapshot.warning}
        </p>
      )}

      {error && !snapshot ? (
        <div className="gaming-posts-error" role="alert">
          <p>{error}</p>
          <button type="button" className="ui-button ui-secondary" onClick={() => void handleRefresh()}>
            Try again
          </button>
        </div>
      ) : loading && !snapshot ? (
        <div className="gaming-posts-loading" role="status" aria-live="polite">
          <LoadingLabel>Loading official posts from HoYoLAB and Kuro Games…</LoadingLabel>
          <div className="gaming-posts-skeleton-list" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="gaming-post-skeleton-row" />
            ))}
          </div>
        </div>
      ) : visiblePosts.length > 0 ? (
        <>
          <ul className="gaming-posts-list" aria-label="Official game posts">
            {visiblePosts.map(post => {
              const accent = GAMING_POSTS_GAME_BY_ID[post.gameId].accent;
              const dateLabel = formatGamingPostDate(post.publishedAt, nowMs);
              const fullDateLabel = formatGamingPostFullDateTime(post.publishedAt);
              return (
                <li key={post.id} className="gaming-post-item">
                  <a
                    className="gaming-post-row"
                    href={post.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${post.gameTitle} ${CATEGORY_LABELS[post.category]}: ${post.title} (${dateLabel})`}
                  >
                    <span className={`gaming-post-game is-${accent}`}>
                      {post.gameShortTitle}
                    </span>
                    <span className={`gaming-post-cat is-${post.category}`}>
                      {CATEGORY_LABELS[post.category]}
                    </span>
                    <span className="gaming-post-title" title={post.title}>
                      {post.title}
                    </span>
                    <time
                      className="gaming-post-date"
                      dateTime={post.publishedAt}
                      title={fullDateLabel}
                    >
                      {dateLabel}
                    </time>
                    <ExternalLink size={14} className="gaming-post-ext" aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>

          {(remainingCount > 0 || visibleCount > INITIAL_VISIBLE_COUNT) && (
            <div className="gaming-posts-footer">
              {remainingCount > 0 && (
                <button
                  type="button"
                  className="ui-button ui-secondary"
                  onClick={() => setVisibleCount(count => count + 20)}
                >
                  Show more posts ({remainingCount} more)
                </button>
              )}
              {visibleCount > INITIAL_VISIBLE_COUNT && (
                <button
                  type="button"
                  className="ui-button ui-secondary"
                  onClick={() => setVisibleCount(INITIAL_VISIBLE_COUNT)}
                >
                  Show fewer
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="gaming-posts-empty">
          <p className="ui-empty-state">
            {hasActiveFilters
              ? 'No official posts match your current filters.'
              : 'No official posts are available right now.'}
          </p>
          {hasActiveFilters && (
            <button type="button" className="ui-button ui-secondary" onClick={resetFilters}>
              Clear filters
            </button>
          )}
        </div>
      )}
    </section>
  );
}
