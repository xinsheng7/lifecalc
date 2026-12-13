import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  Globe,
  MoreHorizontal,
  Pencil,
  Radio,
  Trash2,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
} from 'react';
import { type GameUpdateConfig } from '@/src/data/gameUpdates';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_GAMING_HUB_STATE,
  GAMING_HUB_KEY,
  normalizeGamingHubState,
} from '@/src/state/gamingHub';
import type { GamingNewsScheduleOverride, GamingPostItem } from '@/src/types/gamingPosts';
import { compactCountdownIntervalMs } from '@/src/utils/countdown';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';
import {
  buildConsolidatedUpcomingMilestones,
  formatBannerRemainingCompact,
  formatCompactMilestoneDate,
  formatEventCountdownText,
  formatMilestoneSchedule,
  formatPatchPhaseDates,
  formatShortMonthDay,
  getLocalTimezoneLabel,
  isLocalTimezoneUtc8,
  resolveGameUpdate,
  type GameTimezoneMode,
  type PatchPhaseStatus,
  type PatchProgress,
  type ResolvedGameUpdate,
  type ResolvedMilestone,
} from '@/src/utils/gameUpdates';
import {
  formatGamingPostDate,
  GAMING_POSTS_GAME_BY_ID,
  GAMING_POSTS_UPDATED_EVENT,
  GAMING_SCHEDULES_UPDATED_EVENT,
  isValidGamingPostsSnapshot,
  readCachedGamingNewsSchedules,
  readCachedGamingPosts,
  writeCachedGamingNewsSchedules,
  writeCachedGamingPosts,
} from '@/src/utils/gamingPosts';
import { openModalWithScrollLock } from '@/src/utils/scrollLock';
import './gameUpdates.css';

const TZ_STORAGE_KEY = 'lifecalc.gameUpdates.timezone';

interface GameUpdatesSectionProps {
  games?: readonly GameUpdateConfig[];
  initialNowMs?: number;
  /** Optional official news schedules merged automatically when not manually overridden. */
  newsSchedules?: readonly GamingNewsScheduleOverride[];
  /** Optional official announcement posts displayed with artwork inside Full timeline popups. */
  posts?: readonly GamingPostItem[];
  /** Optional override for testing smart timezone detection when local timezone matches or differs from UTC+8. */
  localIsUtc8Override?: boolean;
  onOpenGamingHub?: () => void;
  onEditGame?: (game: GameUpdateConfig) => void;
  onDeleteGame?: (game: GameUpdateConfig) => void;
}

function getInitialTimezoneMode(): GameTimezoneMode {
  try {
    const saved = window.localStorage.getItem(TZ_STORAGE_KEY);
    if (saved === 'utc+8' || saved === 'local') return saved;
  } catch {
    // Fallback to local timezone when storage is unavailable.
  }
  return 'local';
}

function getMilestoneStatusLabel(milestone: ResolvedMilestone): string {
  if (milestone.status === 'completed') return 'Completed';
  if (milestone.status === 'live-window') {
    if (milestone.kind === 'next-update') return 'In progress';
    if (milestone.isDateRange) return 'Expected window';
    return 'Live now';
  }
  if (milestone.status === 'upcoming') return 'Upcoming';
  return milestone.estimated ? 'Projected' : 'Scheduled';
}

function getNodeRoleLabel(kind: ResolvedMilestone['kind']): string {
  if (kind === 'current-start') return 'Current start';
  if (kind === 'livestream') return 'Special Program';
  return 'Next update';
}

function MilestoneNode({
  milestone,
  timezoneMode,
}: {
  milestone: ResolvedMilestone;
  timezoneMode: GameTimezoneMode;
}) {
  const { dateText, timeText } = formatMilestoneSchedule(milestone, timezoneMode);
  const statusLabel = getMilestoneStatusLabel(milestone);

  return (
    <li className={`game-milestone game-milestone-${milestone.status}`}>
      <span className="game-milestone-marker" aria-hidden="true">
        {milestone.status === 'completed' ? (
          <Check size={12} strokeWidth={2.5} />
        ) : milestone.status === 'live-window' ? (
          <Radio size={12} strokeWidth={2.2} />
        ) : milestone.status === 'upcoming' ? (
          <Clock size={12} strokeWidth={2.2} />
        ) : (
          <span className="game-milestone-dot" />
        )}
      </span>

      <div className="game-milestone-content">
        <div className="game-milestone-top">
          <span className="game-milestone-role">{getNodeRoleLabel(milestone.kind)}</span>
          <span className={`game-status-pill game-status-${milestone.status}`}>
            {statusLabel}
          </span>
        </div>

        <div className="game-milestone-title-row">
          <strong className="game-milestone-title">{milestone.label}</strong>
          {milestone.estimated ? (
            <span
              className="game-est-tag"
              title="Projected date based on patch cycle"
            >
              Est.
            </span>
          ) : null}
        </div>

        <time className="game-milestone-time" dateTime={new Date(milestone.startMs).toISOString()}>
          {dateText}
          {timeText ? ` · ${timeText}` : ''}
        </time>
      </div>
    </li>
  );
}

function getNextBannerLabel(milestone: ResolvedMilestone): string {
  if (milestone.kind === 'livestream') return `v${milestone.version} Livestream`;
  if (milestone.kind === 'next-update') return `v${milestone.version} Update`;
  return milestone.label;
}

function getPhaseStatusLabel(status: PatchPhaseStatus): string {
  if (status === 'completed') return 'Completed';
  if (status === 'current') return 'Current';
  return 'Upcoming';
}

function PatchPhaseProgressBar({
  gameTitle,
  currentVersion,
  accent,
  patchProgress,
  timezoneMode,
}: {
  gameTitle: string;
  currentVersion: string;
  accent: ResolvedGameUpdate['accent'];
  patchProgress: PatchProgress;
  timezoneMode: GameTimezoneMode;
}) {
  const { phase, currentDay, totalDays, percent, phases } = patchProgress;
  const visiblePhases = phases.filter((item) => item.days > 0);
  const tooltipId = useId();
  const trackGroupRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const segmentRefs = useRef<Partial<Record<1 | 2, HTMLButtonElement | null>>>({});
  const pointerInteractingRef = useRef(false);
  const lastPointerTypeRef = useRef('');
  const touchTimestampRef = useRef(0);

  const [hoveredPhase, setHoveredPhase] = useState<1 | 2 | null>(null);
  const [focusedPhase, setFocusedPhase] = useState<1 | 2 | null>(null);
  const [pinnedPhase, setPinnedPhase] = useState<1 | 2 | null>(null);

  const activePhase = hoveredPhase ?? pinnedPhase ?? focusedPhase;
  const activePhaseWindow = activePhase
    ? visiblePhases.find((item) => item.phase === activePhase) ?? null
    : null;
  const activePhaseDates = activePhaseWindow
    ? formatPatchPhaseDates(activePhaseWindow, timezoneMode)
    : null;
  const openPhase = activePhaseWindow?.phase ?? null;
  const openStartDateText = activePhaseDates?.startDateText ?? '';
  const openEndDateText = activePhaseDates?.endDateText ?? '';

  const dismissTooltip = useCallback(() => {
    setHoveredPhase(null);
    setFocusedPhase(null);
    setPinnedPhase(null);
  }, []);

  useEffect(() => {
    if (pinnedPhase === null) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (!trackGroupRef.current?.contains(event.target as Node)) {
        dismissTooltip();
      }
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
    };
  }, [pinnedPhase, dismissTooltip]);

  useEffect(() => {
    if (activePhase === null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        dismissTooltip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activePhase, dismissTooltip]);

  useLayoutEffect(() => {
    const tip = tooltipRef.current;
    const trigger = openPhase !== null ? segmentRefs.current[openPhase] : null;
    if (openPhase === null || !tip || !trigger) return;

    try {
      if (typeof tip.showPopover === 'function' && !tip.matches(':popover-open')) {
        tip.showPopover();
      }
    } catch {
      // Top-layer popover API unavailable or already open.
    }

    const position = () => {
      const visualBar = trigger.querySelector('.game-patch-segment-track') ?? trigger;
      const anchor = visualBar.getBoundingClientRect();
      if (anchor.width > 0 && (anchor.bottom < 0 || anchor.top > window.innerHeight)) {
        dismissTooltip();
        return;
      }

      const boxWidth = tip.offsetWidth || 200;
      const boxHeight = tip.offsetHeight || 92;
      const fitsBelow = anchor.bottom + 8 + boxHeight <= window.innerHeight - 12;
      const side = fitsBelow ? 'bottom' : 'top';
      const preferredLeft = anchor.left + anchor.width / 2 - boxWidth / 2;
      const left = Math.max(12, Math.min(preferredLeft, window.innerWidth - boxWidth - 12));
      const top = side === 'bottom'
        ? Math.min(anchor.bottom + 8, window.innerHeight - boxHeight - 12)
        : Math.max(12, anchor.top - boxHeight - 8);

      tip.style.left = `${Math.round(left)}px`;
      tip.style.top = `${Math.round(top)}px`;
      tip.style.setProperty(
        '--phase-tooltip-arrow-x',
        `${Math.round(Math.max(14, Math.min(anchor.left + anchor.width / 2 - left, boxWidth - 14)))}px`,
      );
      tip.dataset.side = side;
    };

    position();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    observer?.observe(trigger);
    observer?.observe(tip);
    const card = trigger.closest('.game-update-card');
    card?.addEventListener('transitionend', position);
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);

    return () => {
      try {
        tip.hidePopover?.();
      } catch {
        // Ignore if already hidden.
      }
      observer?.disconnect();
      card?.removeEventListener('transitionend', position);
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [openPhase, openStartDateText, openEndDateText, dismissTooltip]);

  const handleTrackMouseLeave = () => {
    setHoveredPhase(null);
    if (lastPointerTypeRef.current === 'mouse') {
      setPinnedPhase(null);
    }
  };

  const handleTrackBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setFocusedPhase(null);
    }
  };

  return (
    <div className="game-patch-progress">
      <div className="game-patch-progress-meta">
        <span className="game-patch-phase">Phase {phase}</span>
        <span className="game-patch-days">Day {currentDay} of {totalDays}</span>
      </div>

      <div
        ref={trackGroupRef}
        className="game-patch-track-group"
        onMouseLeave={handleTrackMouseLeave}
        onBlur={handleTrackBlur}
      >
        <div
          className="game-patch-segments"
          role="group"
          aria-label={`${gameTitle} v${currentVersion} patch phases`}
        >
          {visiblePhases.map((phaseWindow) => {
            const { startDateText, endDateText } = formatPatchPhaseDates(phaseWindow, timezoneMode);
            const isTooltipOpen = activePhaseWindow?.phase === phaseWindow.phase;
            const statusLabel = getPhaseStatusLabel(phaseWindow.status);

            return (
              <button
                key={phaseWindow.phase}
                ref={(node) => {
                  segmentRefs.current[phaseWindow.phase] = node;
                }}
                type="button"
                className={`game-patch-segment game-patch-segment-${phaseWindow.status}${isTooltipOpen ? ' is-tooltip-open' : ''}`}
                style={{ flexGrow: phaseWindow.days }}
                aria-label={`Phase ${phaseWindow.phase} (${statusLabel}): ${startDateText} to ${endDateText}`}
                aria-expanded={isTooltipOpen}
                aria-describedby={isTooltipOpen ? tooltipId : undefined}
                onTouchStart={() => {
                  touchTimestampRef.current = Date.now();
                }}
                onPointerDown={(event) => {
                  lastPointerTypeRef.current = event.pointerType;
                  pointerInteractingRef.current = true;
                }}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'touch') return;
                  touchTimestampRef.current = 0;
                  setHoveredPhase(phaseWindow.phase);
                }}
                onMouseEnter={() => {
                  if (Date.now() - touchTimestampRef.current < 800) return;
                  setHoveredPhase(phaseWindow.phase);
                }}
                onFocus={() => {
                  const wasPointer = pointerInteractingRef.current;
                  pointerInteractingRef.current = false;
                  if (!wasPointer) {
                    setFocusedPhase(phaseWindow.phase);
                  }
                }}
                onBlur={() => {
                  setFocusedPhase((current) => (current === phaseWindow.phase ? null : current));
                }}
                onClick={() => {
                  pointerInteractingRef.current = false;
                  setPinnedPhase((current) => {
                    if (current === phaseWindow.phase) {
                      setHoveredPhase(null);
                      setFocusedPhase(null);
                      return null;
                    }
                    return phaseWindow.phase;
                  });
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && activePhaseWindow !== null) {
                    event.stopPropagation();
                    dismissTooltip();
                  }
                }}
              >
                <span className="game-patch-segment-track" aria-hidden="true">
                  <span
                    className={`game-patch-fill${phaseWindow.phase === 2 ? ' is-phase-2' : ''}`}
                    style={{ width: `${phaseWindow.fillPercent}%` }}
                  />
                </span>
              </button>
            );
          })}
        </div>

        <span
          className="game-sr-only"
          role="progressbar"
          aria-label={`${gameTitle} v${currentVersion} progress: Phase ${phase}, Day ${currentDay} of ${totalDays}`}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        />

        <div
          ref={tooltipRef}
          id={tooltipId}
          role="tooltip"
          popover="manual"
          hidden={activePhaseWindow === null}
          className={`game-phase-tooltip game-accent-${accent}`}
        >
          {activePhaseWindow && activePhaseDates ? (
            <>
              <div className="game-phase-tooltip-head">
                <strong className="game-phase-tooltip-title">
                  Phase {activePhaseWindow.phase}
                </strong>
                <span className={`game-phase-tooltip-status is-${activePhaseWindow.status}`}>
                  {getPhaseStatusLabel(activePhaseWindow.status)}
                </span>
              </div>
              <dl className="game-phase-tooltip-dates">
                <div className="game-phase-tooltip-row">
                  <dt>Start</dt>
                  <dd>{activePhaseDates.startDateText}</dd>
                </div>
                <div className="game-phase-tooltip-row">
                  <dt>End</dt>
                  <dd>{activePhaseDates.endDateText}</dd>
                </div>
              </dl>
              <p className="game-phase-tooltip-meta">
                <span>
                  Days {activePhaseWindow.startDay}–{activePhaseWindow.endDay} ({activePhaseWindow.days}{' '}
                  {activePhaseWindow.days === 1 ? 'day' : 'days'})
                </span>
                <span className="game-phase-tooltip-source">
                  {patchProgress.phaseSplitSource === 'official-news'
                    ? 'Official news'
                    : patchProgress.phaseSplitSource === 'configured'
                      ? 'Confirmed'
                      : 'Projected'}
                </span>
              </p>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const SUPPORTS_CHARACTER_AVATAR_GAME_IDS = new Set([
  'genshin-impact',
  'zenless-zone-zero',
  'wuthering-waves',
  'honkai-star-rail',
]);

function getPhaseSourceLabel(source: PatchProgress['phaseSplitSource']): string {
  if (source === 'official-news') return 'Official news';
  if (source === 'configured') return 'Confirmed';
  return 'Projected';
}

function splitFeaturedBannerUnits(units: string | null): string[] {
  if (!units) return [];
  const parts = units
    .split(/\s*(?:,|、|\/)\s*/)
    .map((item) => item.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [units.trim()];
}

function buildGamingCharacterAvatarUrl(gameId: string, characterName: string): string {
  return `/api/gaming/avatar?gameId=${encodeURIComponent(gameId)}&name=${encodeURIComponent(characterName)}`;
}

const POST_CATEGORY_LABELS: Record<GamingPostItem['category'], string> = {
  notice: 'Notice',
  event: 'Event',
  info: 'Info',
};

const POST_SOURCE_LABELS: Record<GamingPostItem['source'], string> = {
  hoyolab: 'HoYoLAB',
  kurogames: 'Kuro Games',
  youtube: 'YouTube',
};

function scoreHeroVisualPost(post: GamingPostItem, game: ResolvedGameUpdate): number {
  const titleLower = post.title.toLowerCase();
  let score = 0;
  if (titleLower.includes(game.nextVersion.toLowerCase())) score += 50;
  if (titleLower.includes(game.currentVersion.toLowerCase())) score += 45;
  if (/\b(?:special program|livestream|version preview|update details|exclusive channel|event wish|event warp|convene|maintenance)\b/i.test(post.title)) {
    score += 40;
  }
  if (post.source !== 'youtube') score += 20;
  if (post.category === 'notice' || post.category === 'event') score += 10;
  return score;
}

function selectTimelinePosts(
  posts: readonly GamingPostItem[],
  game: ResolvedGameUpdate,
  failedImageUrls: ReadonlySet<string>,
): { heroPost: GamingPostItem | null; galleryPosts: GamingPostItem[] } {
  const sorted = posts
    .filter((post) => post.gameId === game.id)
    .slice()
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  if (sorted.length === 0) {
    return { heroPost: null, galleryPosts: [] };
  }

  const imageCandidates = sorted.filter(
    (post) => Boolean(post.imageUrl) && !failedImageUrls.has(post.imageUrl!),
  );
  let heroPost: GamingPostItem | null = null;
  if (imageCandidates.length > 0) {
    heroPost = imageCandidates
      .slice()
      .sort((a, b) => {
        const diff = scoreHeroVisualPost(b, game) - scoreHeroVisualPost(a, game);
        return diff !== 0 ? diff : Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
      })[0];
  }

  const remaining = (heroPost
    ? sorted.filter((post) => post.id !== heroPost.id)
    : sorted
  ).slice().sort((a, b) => {
    const aHasImg = Boolean(a.imageUrl) && !failedImageUrls.has(a.imageUrl!) ? 1 : 0;
    const bHasImg = Boolean(b.imageUrl) && !failedImageUrls.has(b.imageUrl!) ? 1 : 0;
    if (aHasImg !== bHasImg) return bHasImg - aHasImg;
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });
  return {
    heroPost,
    galleryPosts: remaining.slice(0, 4),
  };
}

function GameTimelineModalContent({
  config,
  game,
  timezoneMode,
  timezoneLabel,
  nowMs,
  posts,
  onClose,
  onEdit,
  onOpenGamingHub,
}: {
  config: GameUpdateConfig;
  game: ResolvedGameUpdate;
  timezoneMode: GameTimezoneMode;
  timezoneLabel: string;
  nowMs: number;
  posts: readonly GamingPostItem[];
  onClose: () => void;
  onEdit?: (game: GameUpdateConfig) => void;
  onOpenGamingHub?: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const suppressCloseRef = useRef(false);
  const titleId = useId();
  const [logoFailed, setLogoFailed] = useState(false);
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(() => new Set());
  const backdropDismiss = useDialogBackdropDismiss(onClose);

  useLayoutEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    const previous = document.activeElement;
    suppressCloseRef.current = false;
    const unlock = openModalWithScrollLock(node);
    closeButtonRef.current?.focus({ preventScroll: true });
    return () => {
      suppressCloseRef.current = true;
      if (node.open) node.close();
      unlock();
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  const markImageFailed = useCallback((url: string) => {
    setFailedImageUrls((current) => {
      if (current.has(url)) return current;
      const next = new Set(current);
      next.add(url);
      return next;
    });
  }, []);

  const { heroPost, galleryPosts } = useMemo(
    () => selectTimelinePosts(posts, game, failedImageUrls),
    [posts, game, failedImageUrls],
  );

  const visiblePhases = game.patchProgress.phases.filter((item) => item.days > 0);
  const nextEvent = game.nextEvent;
  const nextCountdownText = nextEvent
    ? nextEvent.status === 'live-window'
      ? (nextEvent.kind === 'next-update'
        ? 'Maintenance live'
        : nextEvent.isDateRange
          ? 'Expected window'
          : 'Live now')
      : formatEventCountdownText(nextEvent.startMs, nowMs)
    : null;
  const sourceHubUrl = GAMING_POSTS_GAME_BY_ID[game.id as keyof typeof GAMING_POSTS_GAME_BY_ID]?.sourceLabel;

  return (
    <dialog
      ref={dialogRef}
      className={`game-timeline-modal game-accent-${game.accent}`}
      aria-labelledby={titleId}
      onClose={() => {
        if (!suppressCloseRef.current && dialogRef.current?.open === false) {
          onClose();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      {...backdropDismiss}
    >
      <header className="game-timeline-modal-header">
        <div className="game-timeline-modal-identity">
          {game.logoSrc && !logoFailed ? (
            <img
              className="game-timeline-modal-logo"
              src={game.logoSrc}
              alt=""
              width={46}
              height={46}
              decoding="async"
              onError={() => setLogoFailed(true)}
            />
          ) : (
            <span className="game-timeline-modal-logo-fallback" aria-hidden="true">
              <span className="game-accent-dot" />
            </span>
          )}
          <div className="game-timeline-modal-heading">
            <h2 id={titleId}>{game.title}</h2>
            <div className="game-timeline-modal-badges">
              <span className="game-patch-badge">
                <span className="game-patch-live-dot" aria-hidden="true" />
                <span className="game-patch-label">v{game.currentVersion} Live</span>
              </span>
              <span className="game-timeline-modal-chip">
                Day {game.patchProgress.currentDay} of {game.patchProgress.totalDays}
              </span>
              <span className="game-timeline-modal-chip">
                {game.cycleDays}d cycle
              </span>
              <span className="game-timeline-modal-chip">{timezoneLabel}</span>
            </div>
          </div>
        </div>

        <div className="game-timeline-modal-header-actions">
          {onEdit && (
            <button
              type="button"
              className="ui-button ui-secondary game-timeline-modal-edit-btn"
              onClick={() => {
                onClose();
                onEdit(config);
              }}
            >
              <Pencil size={13} aria-hidden="true" />
              <span>Edit schedule</span>
            </button>
          )}
          <button
            ref={closeButtonRef}
            type="button"
            className="ui-icon-button game-timeline-modal-close"
            aria-label={`Close ${game.title} full timeline`}
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="game-timeline-modal-body scrollbar-subtle" tabIndex={0}>
        {heroPost && heroPost.imageUrl && !failedImageUrls.has(heroPost.imageUrl) ? (
          <figure className="game-timeline-hero-media">
            <img
              src={heroPost.imageUrl}
              alt={heroPost.title}
              referrerPolicy="no-referrer"
              loading="eager"
              decoding="async"
              onError={() => markImageFailed(heroPost.imageUrl!)}
            />
            <figcaption className="game-timeline-hero-caption">
              <div className="game-timeline-hero-meta">
                <span className="game-timeline-post-source">
                  {POST_SOURCE_LABELS[heroPost.source]}
                </span>
                <span className="game-timeline-post-cat">
                  {POST_CATEGORY_LABELS[heroPost.category]}
                </span>
                <span>{formatGamingPostDate(heroPost.publishedAt, nowMs)}</span>
              </div>
              <div className="game-timeline-hero-title-row">
                <p>{heroPost.title}</p>
                <a
                  href={heroPost.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="game-timeline-hero-link"
                >
                  <span>Open post</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </div>
            </figcaption>
          </figure>
        ) : (
          <div className="game-timeline-hero-fallback">
            {game.logoSrc && !logoFailed ? (
              <img
                className="game-timeline-hero-emblem"
                src={game.logoSrc}
                alt={`${game.title} artwork`}
                width={64}
                height={64}
                decoding="async"
                onError={() => setLogoFailed(true)}
              />
            ) : null}
            <div className="game-timeline-hero-fallback-copy">
              <span className="game-timeline-modal-eyebrow">
                Version {game.currentVersion} patch overview
              </span>
              <strong>
                Phase {game.patchProgress.phase} active
                {nextEvent && nextCountdownText ? ` — ${nextEvent.label} (${nextCountdownText})` : ''}
              </strong>
              <p>
                Tracking {game.title} across {game.cycleDays} days
                {game.isAutoProjectedCycle ? ' on an auto-projected cycle toward ' : ' leading into '}
                v{game.nextVersion}.
              </p>
            </div>
          </div>
        )}

        <section className="game-timeline-modal-section" aria-label="Patch phases and UP banners">
          <div className="game-timeline-section-head">
            <h3>Patch phases and UP banners</h3>
            <span className="game-timeline-section-note">
              Split dates: {getPhaseSourceLabel(game.patchProgress.phaseSplitSource)}
            </span>
          </div>

          {(() => {
            const activePhase =
              visiblePhases.find((item) => item.status === 'current') ?? visiblePhases[0] ?? null;
            const activeBannerText = activePhase
              ? activePhase.phase === 1
                ? game.phaseBanners.phase1
                : game.phaseBanners.phase2
              : game.activeBanner.featuredUnits || null;
            const currentCharacters = splitFeaturedBannerUnits(activeBannerText);
            const activeDates = activePhase
              ? formatPatchPhaseDates(activePhase, timezoneMode)
              : null;
            const activeRemainingText = activePhase
              ? formatBannerRemainingCompact(activePhase.endMs, nowMs)
              : null;
            const secondaryPhaseNumber: 1 | 2 = activePhase?.phase === 1 ? 2 : 1;
            const secondaryBannerText =
              secondaryPhaseNumber === 1 ? game.phaseBanners.phase1 : game.phaseBanners.phase2;
            const secondaryLabel =
              activePhase?.phase === 1 ? 'Upcoming Phase 2' : 'Previous Phase 1';
            const supportsAvatars = SUPPORTS_CHARACTER_AVATAR_GAME_IDS.has(game.id);

            return (
              <div className="game-timeline-banner-card">
                <div
                  className="game-timeline-phase-bar"
                  role="group"
                  aria-label={`${game.title} patch phases`}
                >
                  {visiblePhases.map((phaseWindow) => {
                    const { startDateText, endDateText } = formatPatchPhaseDates(
                      phaseWindow,
                      timezoneMode,
                    );
                    return (
                      <div
                        key={phaseWindow.phase}
                        className={`game-timeline-phase-segment is-${phaseWindow.status}`}
                        style={{ flexGrow: phaseWindow.days }}
                        title={`Phase ${phaseWindow.phase}: ${startDateText} – ${endDateText} (${phaseWindow.days}d)`}
                      >
                        <div className="game-timeline-phase-bar-labels">
                          <span className="game-timeline-phase-bar-name">
                            Phase {phaseWindow.phase}
                          </span>
                          <span className="game-timeline-phase-bar-days">
                            {phaseWindow.days}d
                          </span>
                        </div>
                        <div className="game-timeline-phase-bar-track">
                          <span
                            className="game-timeline-phase-bar-fill"
                            style={{ width: `${phaseWindow.fillPercent}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="game-timeline-banner-current">
                  <div className="game-timeline-banner-meta">
                    <div className="game-timeline-banner-meta-left">
                      <span className="game-banner-up-pill">UP</span>
                      {activePhase && (
                        <span className="game-timeline-banner-phase-name">
                          Phase {activePhase.phase}
                        </span>
                      )}
                      {activeDates && (
                        <span className="game-timeline-banner-dates">
                          {activeDates.startDateText} – {activeDates.endDateText}
                        </span>
                      )}
                    </div>

                    {activeRemainingText && (
                      <strong className="game-timeline-banner-remaining">
                        {activeRemainingText}
                      </strong>
                    )}
                  </div>

                  {currentCharacters.length > 0 ? (
                    <ul
                      className="game-timeline-current-list"
                      aria-label={`Phase ${activePhase?.phase ?? 1} UP characters`}
                    >
                      {currentCharacters.map((unit) => {
                        const avatarUrl = supportsAvatars
                          ? buildGamingCharacterAvatarUrl(game.id, unit)
                          : null;
                        const showAvatar =
                          Boolean(avatarUrl) && !failedImageUrls.has(avatarUrl!);
                        return (
                          <li key={unit} className="game-timeline-current-character">
                            {showAvatar ? (
                              <img
                                className="game-timeline-current-avatar"
                                src={avatarUrl!}
                                alt=""
                                width={48}
                                height={48}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                onError={() => markImageFailed(avatarUrl!)}
                              />
                            ) : null}
                            <span className="game-timeline-current-name">{unit}</span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="game-timeline-phase-empty">Lineup not specified</p>
                  )}
                </div>

                {secondaryBannerText && (
                  <p className="game-timeline-secondary-phase">
                    <span className="game-timeline-secondary-label">
                      {secondaryLabel}:
                    </span>{' '}
                    <span className="game-timeline-secondary-names">
                      {secondaryBannerText}
                    </span>
                  </p>
                )}
              </div>
            );
          })()}
        </section>

        <section className="game-timeline-modal-section" aria-label={`${game.title} milestone timeline`}>
          <div className="game-timeline-section-head">
            <h3>Full timeline</h3>
            {nextEvent && nextCountdownText && (
              <span className="game-timeline-section-note is-accent">
                Next milestone: {nextEvent.label} ({nextCountdownText})
              </span>
            )}
          </div>

          <ol className="game-timeline game-timeline-modal-list" aria-label={`${game.title} patch timeline`}>
            {game.milestones.map((milestone) => (
              <MilestoneNode
                key={milestone.kind}
                milestone={milestone}
                timezoneMode={timezoneMode}
              />
            ))}
          </ol>

          {(game.officialScheduleSource || game.isAutoProjectedCycle) && (
            <div className="game-timeline-modal-footnote">
              {game.isAutoProjectedCycle && (
                <span>Dates without official announcements are auto-projected on a {game.cycleDays}-day cadence.</span>
              )}
              {game.officialScheduleSource && (
                <a
                  href={game.officialScheduleSource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>Schedule reference: {game.officialScheduleSource.title}</span>
                  <ArrowUpRight size={12} aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </section>

        {galleryPosts.length > 0 && (
          <section className="game-timeline-modal-section" aria-label={`Recent ${game.title} announcements and visuals`}>
            <div className="game-timeline-section-head">
              <h3>Recent announcements &amp; visuals</h3>
              {sourceHubUrl && (
                <span className="game-timeline-section-note">From {sourceHubUrl}</span>
              )}
            </div>

            <ul className="game-timeline-posts-grid">
              {galleryPosts.map((post) => {
                const showImg = Boolean(post.imageUrl) && !failedImageUrls.has(post.imageUrl!);
                return (
                  <li key={post.id} className="game-timeline-post-card">
                    <a
                      href={post.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="game-timeline-post-link"
                    >
                      {showImg ? (
                        <div className="game-timeline-post-thumb">
                          <img
                            src={post.imageUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                            onError={() => markImageFailed(post.imageUrl!)}
                          />
                        </div>
                      ) : null}
                      <div className="game-timeline-post-body">
                        <div className="game-timeline-post-meta">
                          <span className="game-timeline-post-cat">
                            {POST_CATEGORY_LABELS[post.category]}
                          </span>
                          <span className="game-timeline-post-source">
                            {POST_SOURCE_LABELS[post.source]}
                          </span>
                          <time dateTime={post.publishedAt}>
                            {formatGamingPostDate(post.publishedAt, nowMs)}
                          </time>
                        </div>
                        <strong className="game-timeline-post-title">{post.title}</strong>
                      </div>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      {!onEdit && onOpenGamingHub && (
        <footer className="game-timeline-modal-footer">
          <span className="game-timeline-footer-hint">
            Want to customize dates, phases, or UP banners?
          </span>
          <button
            type="button"
            className="game-hub-open-btn"
            onClick={() => {
              onClose();
              onOpenGamingHub();
            }}
          >
            <span>Open Gaming Hub</span>
            <span aria-hidden="true">→</span>
          </button>
        </footer>
      )}
    </dialog>
  );
}

function GameUpdateCard({
  game,
  config,
  timezoneMode,
  nowMs,
  cardIndex,
  onEdit,
  onDelete,
  onOpenTimeline,
}: {
  game: ResolvedGameUpdate;
  config: GameUpdateConfig;
  timezoneMode: GameTimezoneMode;
  nowMs: number;
  cardIndex: number;
  onEdit?: (game: GameUpdateConfig) => void;
  onDelete?: (game: GameUpdateConfig) => void;
  onOpenTimeline: (gameId: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [failedAvatarUrls, setFailedAvatarUrls] = useState<Set<string>>(() => new Set());
  const menuAnchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    const handleMouseDown = (event: MouseEvent) => {
      if (menuAnchorRef.current && event.target instanceof Node && !menuAnchorRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [menuOpen]);

  const nextEvent = game.nextEvent;
  const nextBannerLabel = nextEvent ? getNextBannerLabel(nextEvent) : null;
  const nextEventUrgent = Boolean(
    nextEvent
    && (nextEvent.status === 'live-window'
      || (nextEvent.status === 'upcoming' && nextEvent.startMs - nowMs <= 24 * 3_600_000)),
  );
  const nextDateText = nextEvent
    ? nextEvent.status === 'live-window'
      ? (nextEvent.kind === 'next-update'
        ? 'Maintenance live'
        : nextEvent.isDateRange
          ? formatCompactMilestoneDate(nextEvent, timezoneMode)
          : 'Live now')
      : formatCompactMilestoneDate(nextEvent, timezoneMode)
    : null;

  const bannerEndDateText = formatShortMonthDay(game.activeBanner.endsAtMs, timezoneMode);
  const bannerRemainingText = formatBannerRemainingCompact(game.activeBanner.endsAtMs, nowMs);
  const bannerHeadline = game.activeBanner.featuredUnits ?? `Phase ${game.activeBanner.phase} banner`;
  const bannerCharacters = splitFeaturedBannerUnits(game.activeBanner.featuredUnits);
  const supportsAvatars = SUPPORTS_CHARACTER_AVATAR_GAME_IDS.has(game.id);
  const visibleAvatarEntries = supportsAvatars
    ? bannerCharacters
        .map((unit) => ({
          unit,
          url: buildGamingCharacterAvatarUrl(game.id, unit),
        }))
        .filter((entry) => !failedAvatarUrls.has(entry.url))
    : [];
  const showAvatarRow = visibleAvatarEntries.length > 0;
  const hasActionsMenu = Boolean(onEdit || onDelete);

  return (
    <article
      className={`game-update-card game-accent-${game.accent}`}
      style={{ '--card-index': cardIndex } as CSSProperties}
      aria-labelledby={`game-card-${game.id}`}
    >
      <header className="game-card-header">
        <div className="game-card-title-group">
          {game.logoSrc ? (
            <img
              className="game-card-logo"
              src={game.logoSrc}
              alt=""
              width={32}
              height={32}
              decoding="async"
              loading="lazy"
            />
          ) : (
            <span className="game-accent-dot" aria-hidden="true" />
          )}
          <h3 id={`game-card-${game.id}`}>{game.title}</h3>
        </div>
        <div className="game-card-header-right">
          <span className="game-patch-badge" aria-label={`Version ${game.currentVersion} Live`}>
            <span className="game-patch-live-dot" aria-hidden="true" />
            <span className="game-patch-label">v{game.currentVersion} Live</span>
          </span>
          {hasActionsMenu && (
            <div className="game-card-menu-anchor" ref={menuAnchorRef}>
              <button
                type="button"
                className="ui-icon-button game-card-more-btn"
                aria-label={`Actions for ${game.title}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
              >
                <MoreHorizontal size={15} aria-hidden="true" />
              </button>
              {menuOpen && (
                <div className="game-card-menu" role="menu" aria-label={`${game.title} actions`}>
                  {onEdit && (
                    <button
                      type="button"
                      role="menuitem"
                      className="game-card-menu-item"
                      onClick={() => {
                        setMenuOpen(false);
                        onEdit(config);
                      }}
                    >
                      <Pencil size={13} aria-hidden="true" />
                      <span>Edit schedule</span>
                    </button>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      role="menuitem"
                      className="game-card-menu-item is-danger"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete(config);
                      }}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      <span>Remove game</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <PatchPhaseProgressBar
        gameTitle={game.title}
        currentVersion={game.currentVersion}
        accent={game.accent}
        patchProgress={game.patchProgress}
        timezoneMode={timezoneMode}
      />

      <div className="game-banner-box" aria-label={`Phase ${game.activeBanner.phase} featured banner`}>
        <div className="game-banner-main">
          <div className={`game-banner-pill${showAvatarRow ? ' has-avatars' : ''}`}>
            <span className="game-banner-up-pill">UP</span>
            {showAvatarRow ? (
              <ul
                className={`game-banner-avatars${
                  visibleAvatarEntries.length >= 4
                    ? ' is-dense'
                    : visibleAvatarEntries.length >= 3
                      ? ' is-multi'
                      : ''
                }`}
                aria-label={`Phase ${game.activeBanner.phase} UP characters`}
              >
                {visibleAvatarEntries.map(({ unit, url }) => (
                  <li key={unit} className="game-banner-avatar-item">
                    <img
                      className="game-banner-avatar"
                      src={url}
                      alt={unit}
                      title={unit}
                      width={40}
                      height={40}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() => {
                        setFailedAvatarUrls((current) => {
                          if (current.has(url)) return current;
                          const next = new Set(current);
                          next.add(url);
                          return next;
                        });
                      }}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <span className="game-banner-units" title={bannerHeadline}>
                {bannerHeadline}
              </span>
            )}
          </div>

          <div className="game-banner-countdown">
            <strong
              className="game-banner-remaining"
              title={`Ends ${bannerEndDateText}`}
              aria-label={`Ends ${bannerEndDateText}, ${bannerRemainingText}`}
            >
              {bannerRemainingText}
            </strong>
            <span className="game-banner-ends">Ends {bannerEndDateText}</span>
          </div>
        </div>
      </div>

      {nextEvent && nextBannerLabel && nextDateText ? (
        <div
          className={`game-next-inline${nextEventUrgent ? ' is-urgent' : ''}${nextEvent.status === 'live-window' ? ' is-live-now' : ''}`}
        >
          <span className="game-next-inline-label">
            <span className="game-next-inline-text" title={`Next: ${nextBannerLabel}`}>
              <strong>Next:</strong> {nextBannerLabel}
            </span>
            {nextEvent.estimated ? (
              <span className="game-est-tag" title="Estimated date">Est.</span>
            ) : null}
          </span>
          <time
            className="game-next-inline-date"
            dateTime={new Date(nextEvent.startMs).toISOString()}
            title={
              nextEvent.isDateRange && nextEvent.status === 'live-window'
                ? `Expected window: ${formatMilestoneSchedule(nextEvent, timezoneMode).dateText}`
                : formatMilestoneSchedule(nextEvent, timezoneMode).dateText
            }
          >
            {nextDateText}
          </time>
        </div>
      ) : (
        <div className="game-next-inline is-empty" aria-hidden="true" />
      )}

      <div className="game-timeline-trigger-row">
        <button
          type="button"
          className="game-timeline-open-btn"
          aria-haspopup="dialog"
          onClick={() => onOpenTimeline(game.id)}
        >
          <CalendarDays size={13} aria-hidden="true" />
          <span>Full timeline</span>
          <ChevronRight size={13} className="game-timeline-chevron" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

export function GameUpdatesSection({
  games: gamesProp,
  initialNowMs,
  newsSchedules: newsSchedulesProp,
  posts: postsProp,
  localIsUtc8Override,
  onOpenGamingHub,
  onEditGame,
  onDeleteGame,
}: GameUpdatesSectionProps) {
  const [hubState] = useLocalStorage(GAMING_HUB_KEY, DEFAULT_GAMING_HUB_STATE, normalizeGamingHubState);
  const dashboardGames = useMemo(() => {
    const pinned = hubState.games.filter((g) => g.showOnDashboard !== false);
    return pinned.length > 0 ? pinned : hubState.games.slice(0, 3);
  }, [hubState.games]);
  const games = gamesProp ?? dashboardGames;
  const [nowMs, setNowMs] = useState<number>(() => initialNowMs ?? Date.now());
  const [timezoneMode, setTimezoneMode] = useState<GameTimezoneMode>(getInitialTimezoneMode);
  const [cachedSchedules, setCachedSchedules] = useState<GamingNewsScheduleOverride[]>(() =>
    initialNowMs !== undefined ? [] : readCachedGamingNewsSchedules(),
  );
  const [cachedPosts, setCachedPosts] = useState<GamingPostItem[]>(() =>
    initialNowMs !== undefined ? [] : readCachedGamingPosts(),
  );
  const [openTimelineGameId, setOpenTimelineGameId] = useState<string | null>(null);

  useEffect(() => {
    if (initialNowMs !== undefined) return;
    const handleSchedulesUpdated = (event: Event) => {
      if (newsSchedulesProp !== undefined) return;
      const custom = event as CustomEvent<GamingNewsScheduleOverride[]>;
      if (Array.isArray(custom.detail)) {
        setCachedSchedules(custom.detail);
      } else {
        setCachedSchedules(readCachedGamingNewsSchedules());
      }
    };
    const handlePostsUpdated = (event: Event) => {
      if (postsProp !== undefined) return;
      const custom = event as CustomEvent<GamingPostItem[]>;
      if (Array.isArray(custom.detail)) {
        setCachedPosts(custom.detail);
      } else {
        setCachedPosts(readCachedGamingPosts());
      }
    };
    window.addEventListener(GAMING_SCHEDULES_UPDATED_EVENT, handleSchedulesUpdated);
    window.addEventListener(GAMING_POSTS_UPDATED_EVENT, handlePostsUpdated);

    if (newsSchedulesProp !== undefined && postsProp !== undefined) {
      return () => {
        window.removeEventListener(GAMING_SCHEDULES_UPDATED_EVENT, handleSchedulesUpdated);
        window.removeEventListener(GAMING_POSTS_UPDATED_EVENT, handlePostsUpdated);
      };
    }

    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch('/api/gaming/posts', {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (!res.ok) return;
        const payload: unknown = await res.json().catch(() => null);
        if (!controller.signal.aborted && isValidGamingPostsSnapshot(payload)) {
          if (payload.schedules) {
            writeCachedGamingNewsSchedules(payload.schedules);
            setCachedSchedules(payload.schedules);
          }
          if (payload.posts.length > 0) {
            writeCachedGamingPosts(payload.posts);
            setCachedPosts(payload.posts);
          }
        }
      } catch {
        // Offline or unreachable feed: keep configured / cached schedule defaults cleanly.
      }
    })();

    return () => {
      controller.abort();
      window.removeEventListener(GAMING_SCHEDULES_UPDATED_EVENT, handleSchedulesUpdated);
      window.removeEventListener(GAMING_POSTS_UPDATED_EVENT, handlePostsUpdated);
    };
  }, [initialNowMs, newsSchedulesProp, postsProp]);

  const effectiveNewsSchedules = newsSchedulesProp ?? cachedSchedules;
  const effectivePosts = postsProp ?? cachedPosts;

  const resolvedGames = useMemo(
    () => games.map((config) => ({ config, resolved: resolveGameUpdate(config, nowMs, effectiveNewsSchedules) })),
    [games, nowMs, effectiveNewsSchedules],
  );

  const upcomingItems = useMemo(
    () => buildConsolidatedUpcomingMilestones(resolvedGames.map((item) => item.resolved), 5),
    [resolvedGames],
  );

  // Tick every 15s normally, or every 1s if any game's immediate next event is within 1 hour.
  const soonestRemainingMs = useMemo(() => {
    let minMs = Number.POSITIVE_INFINITY;
    for (const { resolved: game } of resolvedGames) {
      if (game.nextEvent && game.nextEvent.status === 'upcoming') {
        const diff = game.nextEvent.startMs - nowMs;
        if (diff > 0 && diff < minMs) minMs = diff;
      }
    }
    return minMs;
  }, [resolvedGames, nowMs]);

  useEffect(() => {
    if (initialNowMs !== undefined) return;
    const interval = Number.isFinite(soonestRemainingMs)
      ? compactCountdownIntervalMs(soonestRemainingMs)
      : 60_000;
    const timerId = window.setInterval(() => {
      setNowMs(Date.now());
    }, interval);
    return () => window.clearInterval(timerId);
  }, [soonestRemainingMs, initialNowMs]);

  const localIsUtc8 = useMemo(
    () => localIsUtc8Override ?? isLocalTimezoneUtc8(new Date(nowMs)),
    [localIsUtc8Override, nowMs],
  );
  const localTzLabel = useMemo(() => getLocalTimezoneLabel(new Date(nowMs)), [nowMs]);
  const effectiveTimezoneMode: GameTimezoneMode = localIsUtc8 ? 'utc+8' : timezoneMode;

  const handleTimezoneChange = (nextMode: GameTimezoneMode) => {
    setTimezoneMode(nextMode);
    try {
      window.localStorage.setItem(TZ_STORAGE_KEY, nextMode);
    } catch {
      // Session-only preference when storage is unavailable.
    }
  };

  return (
    <section className="game-updates-section" aria-labelledby="game-updates-title">
      <div className="game-updates-header">
        <div className="game-updates-heading">
          <p className="game-updates-eyebrow">Patch cycles</p>
          <h2 id="game-updates-title">Game Updates</h2>
        </div>

        <div className="game-updates-header-controls">
          {localIsUtc8 ? (
            <div className="game-tz-static" aria-label="Timezone: UTC+8 (Local)">
              <Globe size={14} aria-hidden="true" />
              <span>Timezone: UTC+8 (Local)</span>
            </div>
          ) : (
            <div className="game-tz-control" role="group" aria-label="Display timezone">
              <span className="game-tz-icon" aria-hidden="true">
                <Globe size={14} />
              </span>
              <button
                type="button"
                className={effectiveTimezoneMode === 'local' ? 'game-tz-btn is-active' : 'game-tz-btn'}
                aria-pressed={effectiveTimezoneMode === 'local'}
                onClick={() => handleTimezoneChange('local')}
              >
                Local ({localTzLabel})
              </button>
              <button
                type="button"
                className={effectiveTimezoneMode === 'utc+8' ? 'game-tz-btn is-active' : 'game-tz-btn'}
                aria-pressed={effectiveTimezoneMode === 'utc+8'}
                onClick={() => handleTimezoneChange('utc+8')}
              >
                UTC+8
              </button>
            </div>
          )}
          {onOpenGamingHub && (
            <button
              type="button"
              className="game-hub-open-btn"
              onClick={onOpenGamingHub}
            >
              Gaming Hub <span aria-hidden="true">→</span>
            </button>
          )}
        </div>
      </div>

      {upcomingItems.length > 0 && (
        <section className="game-upcoming-strip" aria-label="Upcoming schedule across games">
          <div className="game-upcoming-strip-head">
            <h3>Upcoming schedule</h3>
            <span>Next {upcomingItems.length} milestones in chronological order</span>
          </div>
          <ol className="game-upcoming-list">
            {upcomingItems.map((item) => {
              const compactDate = formatCompactMilestoneDate(item.milestone, effectiveTimezoneMode);
              const eventLabel = item.milestone.kind === 'livestream'
                ? `v${item.milestone.version} Livestream`
                : `v${item.milestone.version} Update`;
              const timingText = item.milestone.status === 'live-window'
                ? (item.milestone.isDateRange ? 'Expected window' : 'Live now')
                : formatEventCountdownText(item.milestone.startMs, nowMs);
              return (
                <li key={item.id} className={`game-upcoming-row game-accent-${item.accent}`}>
                  <time
                    className="game-upcoming-date"
                    dateTime={new Date(item.milestone.startMs).toISOString()}
                    title={formatMilestoneSchedule(item.milestone, effectiveTimezoneMode).dateText}
                  >
                    {compactDate}
                  </time>
                  <span className="game-upcoming-game">
                    <span className="game-accent-dot" aria-hidden="true" />
                    <span>{item.shortTitle}</span>
                  </span>
                  <span className="game-upcoming-event">
                    <span>{eventLabel}</span>
                    {item.milestone.estimated ? (
                      <span className="game-est-tag" title="Estimated date">Est.</span>
                    ) : null}
                  </span>
                  <span className={`game-upcoming-timing${item.milestone.status === 'live-window' ? ' is-live' : ''}`}>
                    {timingText}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <div className={`game-updates-grid${resolvedGames.length === 4 || resolvedGames.length === 2 ? ' is-even-grid' : ''}`}>
        {resolvedGames.map(({ config, resolved }, index) => (
          <GameUpdateCard
            key={resolved.id}
            game={resolved}
            config={config}
            timezoneMode={effectiveTimezoneMode}
            nowMs={nowMs}
            cardIndex={index}
            onEdit={onEditGame}
            onDelete={onDeleteGame}
            onOpenTimeline={setOpenTimelineGameId}
          />
        ))}
      </div>

      {(() => {
        const modalEntry = openTimelineGameId
          ? resolvedGames.find((item) => item.resolved.id === openTimelineGameId) ?? null
          : null;
        if (!modalEntry) return null;
        return (
          <GameTimelineModalContent
            key={modalEntry.resolved.id}
            config={modalEntry.config}
            game={modalEntry.resolved}
            timezoneMode={effectiveTimezoneMode}
            timezoneLabel={effectiveTimezoneMode === 'utc+8' ? 'UTC+8' : `Local (${localTzLabel})`}
            nowMs={nowMs}
            posts={effectivePosts}
            onClose={() => setOpenTimelineGameId(null)}
            onEdit={onEditGame}
            onOpenGamingHub={onOpenGamingHub}
          />
        );
      })()}
    </section>
  );
}
