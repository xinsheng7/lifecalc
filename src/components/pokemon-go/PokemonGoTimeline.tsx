import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Layers,
  List,
} from 'lucide-react';
import { LoadingLabel } from '@/src/components/common/LoadingIndicator';
import { usePokemonGoRotations } from '@/src/hooks/usePokemonGoRotations';
import type { RotationCategory, TimelineRange } from '@/src/types/pokemonGoRotations';
import {
  findOverlappingRotations,
  formatLocalTimeZoneLabel,
  formatOverlapWindow,
  formatRelativeCountdown,
  formatRotationRange,
  formatRotationSubType,
  formatShortDuration,
  getNextUpcomingRotations,
  getOverlapSpanPct,
  getPeakUpcomingOverlap,
  getRotationStatus,
  getTimelineWindow,
  packTimelineRows,
  parseRotationTime,
  POKEMON_GO_LEEKDUCK_EVENTS_URL,
  POKEMON_GO_LEEKDUCK_RAIDS_URL,
  POKEMON_GO_ROTATIONS_REFRESH_MS,
  ROTATION_CATEGORIES,
} from '@/src/utils/pokemonGoRotations';
import { getPokemonWeaknesses } from '@/src/utils/pokemonGoTypeChart';

type DisplayMode = 'timeline' | 'agenda';

const RANGES: { id: TimelineRange; label: string }[] = [
  { id: '2w', label: '2 weeks' },
  { id: '30d', label: '30 days' },
  { id: 'all', label: 'All scheduled' },
];

const BAR_ROW_HEIGHT = 48;
const BAR_ROW_GAP = 8;
const LANE_PADDING_Y = 10;

function CategoryIcon({ category, size = 15 }: { category: RotationCategory; size?: number }) {
  return (
    <span
      className={`pokemon-cat-icon pokemon-cat-icon-${category}`}
      style={{ width: `${size}px`, height: `${size}px` }}
      aria-hidden="true"
    />
  );
}

function ShinyIcon({ size = 14, title }: { size?: number; title?: string }) {
  return (
    <span
      className="pokemon-shiny-icon"
      style={{ width: `${size}px`, height: `${size}px` }}
      title={title}
      aria-hidden="true"
    />
  );
}

function getInitialDisplayMode(): DisplayMode {
  if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches) {
    return 'agenda';
  }
  return 'timeline';
}

export function PokemonGoTimeline() {
  const { snapshot, loading, error, now, refresh, retryAt } = usePokemonGoRotations();
  const [range, setRange] = useState<TimelineRange>('2w');
  const [displayMode, setDisplayMode] = useState<DisplayMode>(getInitialDisplayMode);
  const [enabledCategories, setEnabledCategories] = useState<Record<RotationCategory, boolean>>({
    'five-star': true,
    mega: true,
    'max-spots': true,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scrollState, setScrollState] = useState({ canLeft: false, canRight: false });
  const scrollRef = useRef<HTMLDivElement>(null);

  const rotations = useMemo(() => snapshot?.rotations ?? [], [snapshot]);

  const visibleRotations = useMemo(
    () => rotations.filter(item => enabledCategories[item.category]),
    [rotations, enabledCategories],
  );

  const timelineWindow = useMemo(
    () => getTimelineWindow(now, range, visibleRotations),
    [now, range, visibleRotations],
  );

  const inWindowCounts = useMemo(() => {
    const counts: Record<RotationCategory, number> = { 'five-star': 0, mega: 0, 'max-spots': 0 };
    for (const rot of rotations) {
      const startMs = parseRotationTime(rot.start);
      const endMs = parseRotationTime(rot.end);
      if (endMs > timelineWindow.startMs && startMs < timelineWindow.endMs) {
        counts[rot.category]++;
      }
    }
    return counts;
  }, [rotations, timelineWindow]);

  const lanes = useMemo(() => {
    return ROTATION_CATEGORIES.filter(cat => enabledCategories[cat.id]).map(cat => {
      const catRotations = visibleRotations.filter(r => r.category === cat.id);
      const packed = packTimelineRows(catRotations, timelineWindow.startMs, timelineWindow.endMs);
      const activeCount = catRotations.filter(r => getRotationStatus(r, now) === 'active').length;
      return { ...cat, ...packed, totalCount: catRotations.length, activeCount };
    });
  }, [enabledCategories, visibleRotations, timelineWindow, now]);

  const liveRotations = useMemo(() => {
    const order: Record<RotationCategory, number> = { 'five-star': 0, mega: 1, 'max-spots': 2 };
    return rotations
      .filter(r => getRotationStatus(r, now) === 'active')
      .sort((a, b) => order[a.category] - order[b.category] || parseRotationTime(a.end) - parseRotationTime(b.end));
  }, [rotations, now]);

  const upcomingNextList = useMemo(
    () => getNextUpcomingRotations(rotations, now, 2),
    [rotations, now],
  );

  const peakOverlap = useMemo(
    () => getPeakUpcomingOverlap(timelineWindow.days),
    [timelineWindow.days],
  );

  const selectedRotation = useMemo(() => {
    if (selectedId) {
      const match = visibleRotations.find(r => r.id === selectedId) ?? rotations.find(r => r.id === selectedId);
      if (match) return match;
    }
    return visibleRotations.find(r => getRotationStatus(r, now) === 'active')
      ?? visibleRotations.find(r => getRotationStatus(r, now) === 'upcoming')
      ?? visibleRotations[0]
      ?? null;
  }, [selectedId, visibleRotations, rotations, now]);

  const overlappingSelected = useMemo(
    () => (selectedRotation ? findOverlappingRotations(selectedRotation, rotations, now) : []),
    [selectedRotation, rotations, now],
  );

  const agendaDays = useMemo(() => {
    return timelineWindow.days
      .filter(day => !day.isPast)
      .map(day => {
        const items = visibleRotations
          .filter(rot => {
            const rStart = parseRotationTime(rot.start);
            const rEnd = parseRotationTime(rot.end);
            return rStart < day.endMs && rEnd > day.startMs;
          })
          .sort((a, b) => {
            const aShort = parseRotationTime(a.end) - parseRotationTime(a.start) < 24 * 60 * 60 * 1000 ? 0 : 1;
            const bShort = parseRotationTime(b.end) - parseRotationTime(b.start) < 24 * 60 * 60 * 1000 ? 0 : 1;
            return aShort - bShort || parseRotationTime(a.start) - parseRotationTime(b.start);
          });
        return { day, items };
      })
      .filter(entry => entry.items.length > 0);
  }, [timelineWindow.days, visibleRotations]);

  const nowPct = useMemo(() => {
    const span = timelineWindow.endMs - timelineWindow.startMs;
    if (span <= 0) return null;
    const pct = ((now - timelineWindow.startMs) / span) * 100;
    return pct >= 0 && pct <= 100 ? pct : null;
  }, [now, timelineWindow]);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const canLeft = el.scrollLeft > 4;
    const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setScrollState(prev => (prev.canLeft === canLeft && prev.canRight === canRight ? prev : { canLeft, canRight }));
  }, []);

  useEffect(() => {
    if (displayMode !== 'timeline') return;
    const el = scrollRef.current;
    if (!el) return;
    updateScrollState();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollState) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateScrollState);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, [displayMode, range, lanes.length, updateScrollState]);

  const scrollTimelineBy = (deltaPx: number) => {
    scrollRef.current?.scrollBy({ left: deltaPx, behavior: 'smooth' });
  };

  const tzLabel = useMemo(() => formatLocalTimeZoneLabel(now), [now]);
  const updatedTimeLabel = snapshot
    ? new Intl.DateTimeFormat('en-MY', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(new Date(snapshot.fetchedAt))
    : '';
  const isStaleCache = !!snapshot && (!!error || !!snapshot.warning || now - Date.parse(snapshot.fetchedAt) >= POKEMON_GO_ROTATIONS_REFRESH_MS);

  const toggleCategory = (category: RotationCategory) => {
    setEnabledCategories(current => {
      const enabledCount = Object.values(current).filter(Boolean).length;
      if (current[category] && enabledCount === 1) return current;
      return { ...current, [category]: !current[category] };
    });
  };

  const dayColumnPx = range === '2w' ? 72 : 56;
  const trackMinWidthPx = timelineWindow.days.length * dayColumnPx;
  const hasVisibleBars = lanes.some(lane => lane.bars.length > 0);

  return (
    <div className="pokemon-timeline-root">
      <div className="pokemon-timeline-freshness" role="status">
        <div className="pokemon-timeline-freshness-meta">
          <span>
            {snapshot
              ? `${isStaleCache ? 'Cached data from' : 'Data updated'} ${updatedTimeLabel}`
              : loading
                ? 'Loading live Pokémon GO rotations…'
                : 'Schedule unavailable'}
          </span>
          <span className="pokemon-meta-sep" aria-hidden="true">·</span>
          <span>Times in {tzLabel}</span>
          <span className="pokemon-meta-sep" aria-hidden="true">·</span>
          <span>
            Source:{' '}
            <a className="pokemon-inline-link" href={POKEMON_GO_LEEKDUCK_EVENTS_URL} target="_blank" rel="noopener noreferrer">
              LeekDuck ↗
            </a>
          </span>
        </div>
        <button
          type="button"
          className="backup-button pokemon-timeline-refresh"
          disabled={loading || retryAt > now}
          aria-busy={loading}
          onClick={refresh}
        >
          {loading ? <LoadingLabel>Refreshing…</LoadingLabel> : '↻ Refresh'}
        </button>
      </div>

      {error ? (
        <p className="pokemon-timeline-notice" role="status">
          <Info size={16} aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}

      <section className="pokemon-overview-panel" aria-label="Live and upcoming rotations">
        <div className="pokemon-overview-live">
          <div className="pokemon-overview-head">
            <span className="pokemon-overview-live-title">
              <span className="pokemon-live-dot" aria-hidden="true" />
              <strong>Live now</strong>
              <span className="pokemon-overview-count">{liveRotations.length}</span>
            </span>
            {peakOverlap ? (
              <span className="pokemon-now-peak-inline">
                <Layers size={12} aria-hidden="true" />
                <span>
                  Peak upcoming: <strong>{peakOverlap.count} events</strong> · {peakOverlap.day.weekday}, {peakOverlap.day.dayNum} {peakOverlap.day.monthShort}
                </span>
              </span>
            ) : null}
          </div>

          {liveRotations.length > 0 ? (
            <div className="pokemon-live-grid">
              {liveRotations.map(item => {
                const sprites = item.bosses.filter(b => b.image).slice(0, 2);
                const isSelected = selectedRotation?.id === item.id;
                const catLabel = ROTATION_CATEGORIES.find(c => c.id === item.category)?.shortLabel ?? item.category;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`pokemon-live-tile pokemon-cat-${item.category}${isSelected ? ' is-selected' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <span className="pokemon-live-tile-media" aria-hidden="true">
                      {sprites.length > 0 ? (
                        <span className="pokemon-live-tile-sprites">
                          {sprites.map(boss => (
                            <img
                              key={boss.name}
                              src={boss.image}
                              alt=""
                              width={34}
                              height={34}
                              loading="lazy"
                              decoding="async"
                              onError={e => { e.currentTarget.style.display = 'none'; }}
                            />
                          ))}
                        </span>
                      ) : (
                        <span className="pokemon-live-tile-icon">
                          <CategoryIcon category={item.category} size={18} />
                        </span>
                      )}
                    </span>
                    <span className="pokemon-live-tile-body">
                      <span className="pokemon-live-tile-cat">
                        <CategoryIcon category={item.category} size={12} />
                        <span>{catLabel}</span>
                      </span>
                      <strong className="pokemon-live-tile-name">{item.shortName}</strong>
                      <span className="pokemon-live-tile-time">{formatRelativeCountdown(item, now)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="pokemon-overview-empty">No 5-Star, Mega, or Max Spot rotations are active right now.</p>
          )}
        </div>

        {upcomingNextList.length > 0 ? (
          <div className="pokemon-overview-next">
            <span className="pokemon-next-strip-label">
              <Clock size={13} aria-hidden="true" />
              <span>Next up</span>
            </span>
            <div className="pokemon-next-strip-items">
              {upcomingNextList.slice(0, 3).map(item => {
                const isSelected = selectedRotation?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`pokemon-next-pill pokemon-cat-${item.category}${isSelected ? ' is-selected' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <CategoryIcon category={item.category} size={13} />
                    <strong>{item.shortName}</strong>
                    <span className="pokemon-next-pill-time">
                      {formatRelativeCountdown(item, now).replace(/^Starts in /i, 'in ')}
                    </span>
                  </button>
                );
              })}
              {upcomingNextList.length > 3 ? (
                <span className="pokemon-next-more">+{upcomingNextList.length - 3} more</span>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>

      <div className="pokemon-timeline-controls">
        <div className="pokemon-timeline-controls-left">
          <div className="pokemon-timeline-segmented" role="group" aria-label="Timeline window">
            {RANGES.map(item => (
              <button
                key={item.id}
                type="button"
                aria-pressed={range === item.id}
                onClick={() => setRange(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="pokemon-timeline-segmented" role="group" aria-label="Display layout">
            <button
              type="button"
              aria-pressed={displayMode === 'timeline'}
              onClick={() => setDisplayMode('timeline')}
            >
              <CalendarRange size={14} aria-hidden="true" />
              <span>Timeline</span>
            </button>
            <button
              type="button"
              aria-pressed={displayMode === 'agenda'}
              onClick={() => setDisplayMode('agenda')}
            >
              <List size={14} aria-hidden="true" />
              <span>By day</span>
            </button>
          </div>
        </div>

        <div className="pokemon-timeline-filters" role="group" aria-label="Show or hide rotation tracks">
          <span className="pokemon-filters-label">Tracks:</span>
          {ROTATION_CATEGORIES.map(cat => {
            const active = enabledCategories[cat.id];
            const countInView = inWindowCounts[cat.id];
            return (
              <button
                key={cat.id}
                type="button"
                className={`pokemon-filter-chip pokemon-cat-${cat.id}`}
                aria-pressed={active}
                title={`${active ? 'Hide' : 'Show'} ${cat.label} (${countInView} in selected window)`}
                onClick={() => toggleCategory(cat.id)}
              >
                <span className="pokemon-filter-check" aria-hidden="true">
                  {active ? <Check size={11} strokeWidth={3} /> : null}
                </span>
                <CategoryIcon category={cat.id} size={13} />
                <span>{cat.shortLabel}</span>
                <span className="pokemon-filter-count" aria-label={`${countInView} in view`}>
                  {countInView}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {!snapshot && loading ? (
        <div className="pokemon-timeline-empty" role="status">
          <CalendarClock size={26} aria-hidden="true" />
          <h3>Loading rotation timeline…</h3>
          <p>Fetching current 5-Star Raids, Mega Raids, and Max Spots from LeekDuck.</p>
        </div>
      ) : !hasVisibleBars ? (
        <div className="pokemon-timeline-empty">
          <CalendarClock size={26} aria-hidden="true" />
          <h3>No rotations in this window</h3>
          <p>Try switching to “30 days” or “All scheduled”, or enable more tracks above.</p>
          <div className="pokemon-timeline-empty-actions">
            {range !== 'all' ? (
              <button type="button" className="backup-button" onClick={() => setRange('all')}>
                Show all scheduled
              </button>
            ) : null}
            <a className="pokemon-external-link" href={POKEMON_GO_LEEKDUCK_EVENTS_URL} target="_blank" rel="noopener noreferrer">
              View LeekDuck events <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>
        </div>
      ) : displayMode === 'agenda' ? (
        <section className="pokemon-agenda-shell" aria-label="Rotations grouped by day">
          {agendaDays.map(({ day, items }) => (
            <div key={day.key} className={`pokemon-agenda-day${day.isToday ? ' is-today' : ''}`}>
              <div className="pokemon-agenda-day-head">
                <div className="pokemon-agenda-date">
                  <strong>
                    {day.isToday ? 'Today · ' : ''}
                    {day.weekday}, {day.dayNum} {day.monthShort}
                  </strong>
                </div>
                <span className={`pokemon-day-overlap${items.length >= 4 ? ' is-very-busy' : items.length >= 3 ? ' is-busy' : items.length >= 2 ? ' is-overlap' : ''}`}>
                  {items.length} {items.length === 1 ? 'event' : 'events'}
                </span>
              </div>
              <div className="pokemon-agenda-items">
                {items.map(rot => {
                  const status = getRotationStatus(rot, now);
                  const isSelected = selectedRotation?.id === rot.id;
                  const sprite = rot.bosses.find(b => b.image)?.image;
                  return (
                    <button
                      key={rot.id}
                      type="button"
                      className={`pokemon-agenda-row pokemon-cat-${rot.category}${isSelected ? ' is-selected' : ''}${status === 'ended' ? ' is-ended' : ''}`}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedId(rot.id)}
                    >
                      <span className="pokemon-agenda-thumb" aria-hidden="true">
                        {sprite ? (
                          <img src={sprite} alt="" width={32} height={32} loading="lazy" decoding="async" />
                        ) : (
                          <CategoryIcon category={rot.category} size={16} />
                        )}
                      </span>
                      <span className="pokemon-agenda-main">
                        <span className="pokemon-agenda-title">
                          <strong>{rot.shortName}</strong>
                          {rot.canBeShiny ? <ShinyIcon size={15} title="Shiny available" /> : null}
                        </span>
                        <span className="pokemon-agenda-meta">
                          {formatRotationSubType(rot.subType)} · {formatRotationRange(rot.start, rot.end)}
                        </span>
                      </span>
                      <span className={`pokemon-status-pill pokemon-status-${status}`}>
                        {status === 'active' ? 'Live' : status === 'upcoming' ? 'Upcoming' : 'Ended'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      ) : (
        <section className="pokemon-gantt-shell" aria-label="Pokémon GO rotation timeline">
          <div className="pokemon-gantt-split">
            <div className="pokemon-gantt-sidebar">
              <div className="pokemon-gantt-corner">
                <div className="pokemon-corner-top">
                  <span>Track</span>
                  <div className="pokemon-corner-nav" aria-label="Scroll timeline">
                    <button
                      type="button"
                      className="pokemon-scroll-btn"
                      disabled={!scrollState.canLeft}
                      aria-label="Scroll timeline earlier"
                      onClick={() => scrollTimelineBy(-260)}
                    >
                      <ChevronLeft size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="pokemon-scroll-btn"
                      disabled={!scrollState.canRight}
                      aria-label="Scroll timeline later"
                      onClick={() => scrollTimelineBy(260)}
                    >
                      <ChevronRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <small>Events / day</small>
              </div>
              {lanes.map(lane => {
                const laneHeight = LANE_PADDING_Y * 2 + lane.rowCount * BAR_ROW_HEIGHT + Math.max(0, lane.rowCount - 1) * BAR_ROW_GAP;
                return (
                  <div
                    key={lane.id}
                    className={`pokemon-lane-label pokemon-cat-${lane.id}`}
                    style={{ height: `${laneHeight}px` }}
                  >
                    <div className="pokemon-lane-title">
                      <span className="pokemon-lane-icon">
                        <CategoryIcon category={lane.id} size={15} />
                      </span>
                      <strong>{lane.label}</strong>
                    </div>
                    <span className="pokemon-lane-meta">
                      {lane.activeCount > 0 ? `${lane.activeCount} live now` : `${lane.bars.length} in view`}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className={`pokemon-gantt-viewport${scrollState.canLeft ? ' can-scroll-left' : ''}${scrollState.canRight ? ' can-scroll-right' : ''}`}>
              <div
                ref={scrollRef}
                className="pokemon-gantt-scroll scrollbar-subtle"
                tabIndex={0}
                role="region"
                aria-label="Scrollable rotation timeline"
                onScroll={updateScrollState}
              >
                <div className="pokemon-gantt-canvas" style={{ minWidth: `${trackMinWidthPx}px` }}>
                  <div
                    className="pokemon-gantt-days"
                    style={{ gridTemplateColumns: `repeat(${timelineWindow.days.length}, minmax(${dayColumnPx}px, 1fr))` }}
                  >
                    {nowPct !== null ? (
                      <>
                        <div className="pokemon-past-shade" style={{ width: `${nowPct}%` }} aria-hidden="true" />
                        <div className="pokemon-now-header-pin" style={{ left: `${nowPct}%` }} aria-hidden="true">
                          <span>Now</span>
                        </div>
                      </>
                    ) : null}
                    {timelineWindow.days.map((day, idx) => {
                      const showMonth = idx === 0 || day.dayNum === '1';
                      const heatClass = day.overlapCount >= 4
                        ? ' is-very-busy'
                        : day.overlapCount >= 3
                          ? ' is-busy'
                          : day.overlapCount >= 2
                            ? ' is-overlap'
                            : '';
                      return (
                        <div
                          key={day.key}
                          className={`pokemon-gantt-day${day.isToday ? ' is-today' : ''}${day.isPast ? ' is-past' : ''}${day.isWeekend ? ' is-weekend' : ''}`}
                        >
                          <span className="pokemon-day-month">{showMonth ? day.monthShort : '\u00A0'}</span>
                          <span className="pokemon-day-weekday">{day.weekday}</span>
                          <strong className="pokemon-day-num">{day.dayNum}</strong>
                          <span
                            className={`pokemon-day-overlap${heatClass}`}
                            title={`${day.overlapCount} event${day.overlapCount === 1 ? '' : 's'} active on ${day.weekday}, ${day.dayNum} ${day.monthShort}`}
                          >
                            {day.overlapCount > 0 ? day.overlapCount : '\u00A0'}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pokemon-gantt-body">
                    {lanes.map(lane => {
                      const laneHeight = LANE_PADDING_Y * 2 + lane.rowCount * BAR_ROW_HEIGHT + Math.max(0, lane.rowCount - 1) * BAR_ROW_GAP;
                      return (
                        <div key={lane.id} className={`pokemon-lane-track pokemon-cat-${lane.id}`} style={{ height: `${laneHeight}px` }}>
                          <div
                            className="pokemon-lane-grid"
                            style={{ gridTemplateColumns: `repeat(${timelineWindow.days.length}, minmax(${dayColumnPx}px, 1fr))` }}
                            aria-hidden="true"
                          >
                            {timelineWindow.days.map(day => (
                              <span
                                key={day.key}
                                className={`pokemon-lane-cell${day.isToday ? ' is-today' : ''}${day.isPast ? ' is-past' : ''}${day.isWeekend ? ' is-weekend' : ''}`}
                              />
                            ))}
                          </div>

                          {nowPct !== null ? (
                            <>
                              <div className="pokemon-past-shade" style={{ width: `${nowPct}%` }} aria-hidden="true" />
                              <div className="pokemon-now-line" style={{ left: `${nowPct}%` }} aria-hidden="true" />
                            </>
                          ) : null}

                          {lane.bars.length === 0 ? (
                            <span className="pokemon-lane-empty">No {lane.label.toLowerCase()} in this window</span>
                          ) : (
                            lane.bars.map(bar => {
                              const status = getRotationStatus(bar.rotation, now);
                              const isSelected = selectedRotation?.id === bar.rotation.id;
                              const topPx = LANE_PADDING_Y + bar.row * (BAR_ROW_HEIGHT + BAR_ROW_GAP);
                              const durationLabel = formatShortDuration(bar.startMs, bar.endMs);
                              const fullRange = formatRotationRange(bar.rotation.start, bar.rotation.end);

                              if (bar.isShort) {
                                return (
                                  <button
                                    key={bar.rotation.id}
                                    type="button"
                                    className={[
                                      'pokemon-marker',
                                      `pokemon-bar-${bar.rotation.category}`,
                                      `pokemon-bar-${status}`,
                                      isSelected ? 'is-selected' : '',
                                    ].filter(Boolean).join(' ')}
                                    style={{
                                      left: `${bar.markerPct}%`,
                                      top: `${topPx + (BAR_ROW_HEIGHT - 36) / 2}px`,
                                    }}
                                    aria-pressed={isSelected}
                                    aria-label={`${bar.rotation.name} (${formatRotationSubType(bar.rotation.subType)}, ${status}, ${fullRange})`}
                                    onClick={() => setSelectedId(bar.rotation.id)}
                                  >
                                    <span className="pokemon-marker-diamond" aria-hidden="true">
                                      <CategoryIcon category={bar.rotation.category} size={13} />
                                    </span>
                                    <span className="pokemon-marker-duration">{durationLabel}</span>
                                    <span className="pokemon-marker-tooltip" role="tooltip">
                                      <strong>{bar.rotation.shortName}</strong>
                                      <span>{fullRange}</span>
                                    </span>
                                  </button>
                                );
                              }

                              const previewBosses = bar.rotation.bosses.filter(b => b.image).slice(0, 2);
                              return (
                                <button
                                  key={bar.rotation.id}
                                  type="button"
                                  className={[
                                    'pokemon-bar',
                                    `pokemon-bar-${bar.rotation.category}`,
                                    `pokemon-bar-${status}`,
                                    isSelected ? 'is-selected' : '',
                                    bar.clippedLeft ? 'is-clipped-left' : '',
                                    bar.clippedRight ? 'is-clipped-right' : '',
                                  ].filter(Boolean).join(' ')}
                                  style={{
                                    left: `${bar.leftPct}%`,
                                    width: `${bar.widthPct}%`,
                                    top: `${topPx}px`,
                                    height: `${BAR_ROW_HEIGHT}px`,
                                  }}
                                  aria-pressed={isSelected}
                                  aria-label={`${bar.rotation.name} (${formatRotationSubType(bar.rotation.subType)}, ${status}, ${fullRange})`}
                                  title={`${bar.rotation.name} · ${fullRange}`}
                                  onClick={() => setSelectedId(bar.rotation.id)}
                                >
                                  {bar.clippedLeft ? (
                                    <span className="pokemon-bar-clip" title="Started before visible window" aria-hidden="true">‹</span>
                                  ) : null}
                                  {previewBosses.length > 0 ? (
                                    <span className="pokemon-bar-icons" aria-hidden="true">
                                      {previewBosses.map(boss => (
                                        <img
                                          key={boss.name}
                                          src={boss.image}
                                          alt=""
                                          width={28}
                                          height={28}
                                          loading="lazy"
                                          decoding="async"
                                          onError={e => { e.currentTarget.style.display = 'none'; }}
                                        />
                                      ))}
                                    </span>
                                  ) : null}
                                  <span className="pokemon-bar-text">
                                    <span className="pokemon-bar-name">{bar.rotation.shortName}</span>
                                    <span className="pokemon-bar-meta">
                                      {status === 'active' ? 'Live · ' : status === 'ended' ? 'Ended · ' : ''}
                                      {durationLabel}
                                      {bar.rotation.canBeShiny ? (
                                        <>
                                          {' · '}
                                          <ShinyIcon size={13} title="Shiny available" />
                                        </>
                                      ) : null}
                                    </span>
                                  </span>
                                  {bar.clippedRight ? (
                                    <span className="pokemon-bar-clip pokemon-bar-clip-right" title="Continues past visible window" aria-hidden="true">›</span>
                                  ) : null}
                                </button>
                              );
                            })
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="pokemon-gantt-legend">
            <span>Select any bar or marker for bosses &amp; weaknesses</span>
            <div className="pokemon-legend-items">
              <span className="pokemon-legend-shiny"><ShinyIcon size={14} /> Shiny available</span>
              <span><strong>◆</strong> Short event (&lt;24h)</span>
              <span className="pokemon-legend-heat">
                <span>Events/day:</span>
                <em className="pokemon-day-overlap is-overlap">2</em>
                <em className="pokemon-day-overlap is-busy">3</em>
                <em className="pokemon-day-overlap is-very-busy">4+</em>
              </span>
            </div>
          </div>
        </section>
      )}

      {selectedRotation ? (
        <section className={`pokemon-detail-card pokemon-cat-${selectedRotation.category}`} aria-label="Selected rotation details">
          <div className="pokemon-detail-head">
            <div className="pokemon-detail-badges">
              <span className="pokemon-cat-pill">
                <CategoryIcon category={selectedRotation.category} size={13} />
                <span>{formatRotationSubType(selectedRotation.subType)}</span>
              </span>
              <span className={`pokemon-status-pill pokemon-status-${getRotationStatus(selectedRotation, now)}`}>
                {getRotationStatus(selectedRotation, now) === 'active'
                  ? 'Live now'
                  : getRotationStatus(selectedRotation, now) === 'upcoming'
                    ? 'Upcoming'
                    : 'Ended'}
              </span>
              {selectedRotation.canBeShiny ? (
                <span className="pokemon-shiny-pill">
                  <ShinyIcon size={14} />
                  <span>Shiny available</span>
                </span>
              ) : null}
            </div>
            <a
              className="pokemon-external-link"
              href={selectedRotation.link}
              target="_blank"
              rel="noopener noreferrer"
            >
              Event details <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>

          <h3 className="pokemon-detail-title">{selectedRotation.name}</h3>
          <p className="pokemon-detail-time">
            <CalendarClock size={15} aria-hidden="true" />
            <span>{formatRotationRange(selectedRotation.start, selectedRotation.end)}</span>
            <span className="pokemon-detail-sep" aria-hidden="true">·</span>
            <strong>{formatRelativeCountdown(selectedRotation, now)}</strong>
            <span className="pokemon-detail-sep" aria-hidden="true">·</span>
            <span>Duration {formatShortDuration(parseRotationTime(selectedRotation.start), parseRotationTime(selectedRotation.end))}</span>
          </p>

          {selectedRotation.bosses.length > 0 ? (
            <div className="pokemon-detail-section">
              <h4>Featured Pokémon</h4>
              <div className="pokemon-boss-grid">
                {selectedRotation.bosses.map(boss => {
                  const weaknesses = getPokemonWeaknesses(boss.types);
                  return (
                    <div key={boss.name} className="pokemon-boss-card">
                      {boss.image ? (
                        <img
                          className="pokemon-boss-sprite"
                          src={boss.image}
                          alt=""
                          width={68}
                          height={68}
                          loading="lazy"
                          decoding="async"
                          onError={e => { e.currentTarget.style.display = 'none'; }}
                        />
                      ) : null}
                      <div className="pokemon-boss-info">
                        <div className="pokemon-boss-name-row">
                          <strong>{boss.name}</strong>
                          {boss.canBeShiny ? <ShinyIcon size={16} title="Shiny available" /> : null}
                        </div>
                        {boss.types.length > 0 ? (
                          <div className="pokemon-type-row">
                            {boss.types.map(t => (
                              <span key={t} className={`pokemon-type-badge pokemon-type-${t}`}>{t}</span>
                            ))}
                          </div>
                        ) : null}
                        {boss.combatPower ? (
                          <span className="pokemon-boss-cp">
                            CP {boss.combatPower.normal.min}–{boss.combatPower.normal.max}
                            {' · '}
                            Boosted {boss.combatPower.boosted.min}–{boss.combatPower.boosted.max}
                          </span>
                        ) : null}
                        {weaknesses.length > 0 ? (
                          <div className="pokemon-weakness-row">
                            <span className="pokemon-weakness-label">Weak to:</span>
                            {weaknesses.map(w => (
                              <span
                                key={w.type}
                                className={`pokemon-type-badge pokemon-type-${w.type}${w.isDouble ? ' is-double' : ''}`}
                                title={w.isDouble ? `Double weakness (${w.multiplier}×)` : `Super effective (${w.multiplier}×)`}
                              >
                                {w.type}{w.isDouble ? ' 2×' : ''}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="pokemon-detail-section">
            <h4>
              Other events during this window · {overlappingSelected.length}
            </h4>
            {overlappingSelected.length > 0 ? (
              <div className="pokemon-overlap-list">
                {overlappingSelected.map(other => {
                  const otherStatus = getRotationStatus(other, now);
                  const overlapRange = formatOverlapWindow(selectedRotation, other);
                  const span = getOverlapSpanPct(selectedRotation, other);
                  return (
                    <button
                      key={other.id}
                      type="button"
                      className={`pokemon-overlap-chip pokemon-cat-${other.category}${otherStatus === 'ended' ? ' is-ended' : ''}`}
                      title={overlapRange ? `Overlaps: ${overlapRange}` : undefined}
                      aria-label={`${other.shortName} (${otherStatus === 'active' ? 'Live' : otherStatus === 'upcoming' ? 'Upcoming' : 'Ended'}${overlapRange ? `, overlaps ${overlapRange}` : ''})`}
                      onClick={() => setSelectedId(other.id)}
                    >
                      <CategoryIcon category={other.category} size={13} />
                      <span>{other.shortName}</span>
                      {otherStatus === 'active' ? (
                        <span className="pokemon-live-dot" title="Currently live" aria-hidden="true" />
                      ) : (
                        <span className={`pokemon-chip-status pokemon-status-${otherStatus}`}>
                          {otherStatus === 'upcoming' ? 'Upcoming' : 'Ended'}
                        </span>
                      )}
                      <span className="pokemon-overlap-meter" aria-hidden="true">
                        <span
                          className="pokemon-overlap-meter-fill"
                          style={{ left: `${span.leftPct}%`, width: `${span.widthPct}%` }}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="pokemon-overlap-none">No other 5-Star, Mega, or Max Spot rotations run during this window.</p>
            )}
          </div>
        </section>
      ) : null}

      <details className="pokemon-bag-counting-rules pokemon-timeline-about">
        <summary>Methodology &amp; schedule notes</summary>
        <p>
          Schedules and active raid boss CP ranges come from{' '}
          <a href={POKEMON_GO_LEEKDUCK_EVENTS_URL} target="_blank" rel="noopener noreferrer">LeekDuck Events ↗</a> and{' '}
          <a href={POKEMON_GO_LEEKDUCK_RAIDS_URL} target="_blank" rel="noopener noreferrer">Current Raid Bosses ↗</a>{' '}
          via the ScrapedDuck public feed.
        </p>
        <p>
          Times reflect your local time zone ({tzLabel}) unless an event uses a global UTC window. Data refreshes automatically every 15 minutes while open.
        </p>
      </details>
    </div>
  );
}
