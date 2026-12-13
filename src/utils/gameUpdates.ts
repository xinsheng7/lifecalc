import type {
  GameAccent,
  GameMilestoneConfig,
  GameUpdateConfig,
  PatchCycleOverride,
} from '@/src/data/gameUpdates';
import type { GamingNewsScheduleOverride } from '@/src/types/gamingPosts';
import { formatCompactCountdown } from '@/src/utils/countdown';

export type GameTimezoneMode = 'local' | 'utc+8';

export type MilestoneKind = 'current-start' | 'livestream' | 'next-update';

export type MilestoneStatus = 'completed' | 'upcoming' | 'live-window' | 'future';

export interface ResolvedMilestone {
  kind: MilestoneKind;
  label: string;
  version: string;
  startMs: number;
  endMs: number | null;
  isDateRange: boolean;
  hasTime: boolean;
  estimated: boolean;
  status: MilestoneStatus;
}

export type PatchPhaseStatus = 'completed' | 'current' | 'upcoming';

export type PatchPhaseSource = 'official-news' | 'configured' | 'projected';

export interface PatchPhaseWindow {
  phase: 1 | 2;
  startMs: number;
  endMs: number;
  startDay: number;
  endDay: number;
  days: number;
  fillPercent: number;
  status: PatchPhaseStatus;
  /** True when dates come from a 50/50 cycle projection rather than confirmed schedule data. */
  estimated: boolean;
}

export interface PatchProgress {
  /** 1 for first half of patch, 2 for second half. */
  phase: 1 | 2;
  /** Current day within the patch cycle (1..totalDays). */
  currentDay: number;
  /** Total days in this patch cycle (typically 42, or custom for irregular cycles). */
  totalDays: number;
  /** Completion percentage clamped to 0..100. */
  percent: number;
  /** Provenance of the Phase 1 / Phase 2 boundary date. */
  phaseSplitSource: PatchPhaseSource;
  /** Phase 1 and Phase 2 date windows and progress splits. */
  phases: [PatchPhaseWindow, PatchPhaseWindow];
}

export interface ActiveBannerInfo {
  phase: 1 | 2;
  /** Featured UP character/banner lineup for the active phase when known. */
  featuredUnits: string | null;
  /** End timestamp of the currently running banner phase. */
  endsAtMs: number;
}

export interface ResolvedGameUpdate {
  id: string;
  title: string;
  shortTitle: string;
  accent: GameAccent;
  logoSrc?: string;
  cycleDays: number;
  currentVersion: string;
  nextVersion: string;
  milestones: [ResolvedMilestone, ResolvedMilestone, ResolvedMilestone];
  nextEvent: ResolvedMilestone | null;
  patchProgress: PatchProgress;
  activeBanner: ActiveBannerInfo;
  phaseBanners: {
    phase1: string | null;
    phase2: string | null;
  };
  officialScheduleSource?: {
    title: string;
    url: string;
  };
  isAutoProjectedCycle: boolean;
}

export interface ConsolidatedUpcomingItem {
  id: string;
  gameId: string;
  gameTitle: string;
  shortTitle: string;
  accent: GameAccent;
  milestone: ResolvedMilestone;
}

const DAY_MS = 86_400_000;
const UTC8_OFFSET_MINUTES = 8 * 60;
const UTC8_TIMEZONE = 'Asia/Singapore';
const MAX_ROLLOVER_CYCLES = 120;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function utc8DayNumber(ms: number): number {
  const shifted = new Date(ms + UTC8_OFFSET_MINUTES * 60_000);
  return Math.floor(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) / DAY_MS);
}

/** Return non-negative integer calendar day difference in the UTC+8 server timezone. */
export function utc8CalendarDayDiff(fromMs: number, toMs: number): number {
  return Math.max(0, utc8DayNumber(toMs) - utc8DayNumber(fromMs));
}

/** Build an ISO timestamp string in UTC+8 from UTC+8 calendar components. */
export function buildUtc8Iso(year: number, month: number, day: number, hour: number, minute = 0): string {
  return `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:00+08:00`;
}

/** Shift a UTC+8 timestamp by `days` days, setting a specific UTC+8 hour. */
export function shiftUtc8DayAtHour(baseMs: number, deltaDays: number, hourUtc8: number, minuteUtc8 = 0): number {
  const shifted = new Date(baseMs + deltaDays * DAY_MS + UTC8_OFFSET_MINUTES * 60_000);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  return Date.parse(buildUtc8Iso(year, month, day, hourUtc8, minuteUtc8));
}

/** Increment minor version segment (e.g. "7.3" -> "7.4", "4.0" -> "4.1"). */
export function incrementMinorVersion(version: string, steps = 1): string {
  if (steps <= 0) return version;
  const parts = version.split('.');
  if (parts.length < 2) return version;
  const minor = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(minor)) return version;
  return `${parts[0]}.${minor + steps}`;
}

function buildAutoUpdateMilestone(startMs: number, cycleDays: number, config: GameUpdateConfig): GameMilestoneConfig {
  const [startHour, endHour] = config.defaultMaintenanceHoursUtc8 ?? [6, 11];
  const updateStartMs = shiftUtc8DayAtHour(startMs, cycleDays, startHour);
  const updateEndMs = shiftUtc8DayAtHour(startMs, cycleDays, endHour);
  return {
    at: new Date(updateStartMs).toISOString(),
    endAt: new Date(updateEndMs).toISOString(),
    hasTime: Boolean(config.defaultMaintenanceHoursUtc8),
    estimated: true,
  };
}

function buildAutoLivestreamMilestone(updateStartMs: number, config: GameUpdateConfig): GameMilestoneConfig {
  const streamMs = shiftUtc8DayAtHour(updateStartMs, -config.livestreamLeadDays, config.defaultLivestreamHourUtc8);
  return {
    at: new Date(streamMs).toISOString(),
    hasTime: true,
    estimated: true,
  };
}

function getOverrideForVersion(config: GameUpdateConfig, version: string): PatchCycleOverride | undefined {
  return config.overrides?.[version];
}

function pickNewsScheduleForVersion(
  gameId: string,
  version: string,
  newsSchedules?: readonly GamingNewsScheduleOverride[],
): GamingNewsScheduleOverride | undefined {
  if (!newsSchedules || newsSchedules.length === 0) return undefined;
  const exact = newsSchedules.find((s) => s.gameId === gameId && s.version === version);
  if (exact) return exact;
  return newsSchedules.find((s) => s.gameId === gameId && !s.version);
}

function selectNewsPhase2StartIso(
  schedule: GamingNewsScheduleOverride | undefined,
  currentStartMs: number,
  nextUpdateStartMs: number,
): string | undefined {
  if (!schedule) return undefined;
  if (schedule.phase2StartAt) {
    const ms = Date.parse(schedule.phase2StartAt);
    if (Number.isFinite(ms) && ms > currentStartMs + DAY_MS && ms < nextUpdateStartMs - DAY_MS) {
      return schedule.phase2StartAt;
    }
  }
  if (schedule.bannerStarts && schedule.bannerStarts.length > 0) {
    const minMidMs = currentStartMs + 5 * DAY_MS;
    const maxMidMs = nextUpdateStartMs - 2 * DAY_MS;
    const sorted = [...schedule.bannerStarts].sort((a, b) => Date.parse(a) - Date.parse(b));
    for (const candidate of sorted) {
      const ms = Date.parse(candidate);
      if (Number.isFinite(ms) && ms >= minMidMs && ms <= maxMidMs) {
        return candidate;
      }
    }
  }
  return undefined;
}

/**
 * Resolve a game's 3-node timeline and patch progress for `nowMs`.
 * - Supports per-version `overrides` for irregular patch lengths, phase splits, or major version jumps.
 * - Accepts optional `newsSchedules` parsed from official HoYoLAB / Kuro notices so Phase 1 / Phase 2
 *   and maintenance dates stay synced with official news when not manually overridden by the user.
 * - Auto-calculates omitted `nextVersionUpdate` / `nextLivestream` via `cycleDays` (default 42 days).
 * - Rolls forward automatically cycle-by-cycle once a version update completes.
 */
export function resolveGameUpdate(
  config: GameUpdateConfig,
  nowMs: number,
  newsSchedules?: readonly GamingNewsScheduleOverride[],
): ResolvedGameUpdate {
  let currentVersion = config.currentVersion;
  let currentStartCfg: GameMilestoneConfig = config.currentVersionStart;
  let currentStartMs = Date.parse(currentStartCfg.at);

  const initialOverride = getOverrideForVersion(config, currentVersion);
  let activeCycleDays = initialOverride?.cycleDays ?? config.cycleDays;
  let nextVersion = initialOverride?.nextVersion ?? config.nextVersion;
  let activePhase2Cfg: GameMilestoneConfig | undefined = initialOverride?.phase2Start ?? config.phase2Start;
  let activeManualPhase2 = Boolean(initialOverride?.manualPhase2);

  let nextUpdateCfg: GameMilestoneConfig = initialOverride?.nextVersionUpdate
    ?? config.nextVersionUpdate
    ?? buildAutoUpdateMilestone(currentStartMs, activeCycleDays, config);
  let nextUpdateStartMs = Date.parse(nextUpdateCfg.at);
  let nextUpdateEndMs = nextUpdateCfg.endAt ? Date.parse(nextUpdateCfg.endAt) : null;

  let livestreamCfg: GameMilestoneConfig = initialOverride?.nextLivestream
    ?? config.nextLivestream
    ?? buildAutoLivestreamMilestone(nextUpdateStartMs, config);

  let isAutoProjectedCycle = !initialOverride?.nextVersionUpdate && !config.nextVersionUpdate;
  let hasExplicitNextUpdate = Boolean(initialOverride?.nextVersionUpdate || config.nextVersionUpdate);

  // Step forward cycle-by-cycle while `nowMs` has passed the active patch completion threshold.
  let guard = 0;
  while (guard < MAX_ROLLOVER_CYCLES) {
    const completionThreshold = nextUpdateEndMs ?? (nextUpdateStartMs + 5 * 3_600_000);
    if (nowMs < completionThreshold) break;

    guard += 1;
    isAutoProjectedCycle = true;

    const launchHour = config.defaultMaintenanceHoursUtc8?.[1] ?? 11;
    const rolledStartMs = nextUpdateEndMs ?? shiftUtc8DayAtHour(nextUpdateStartMs, 0, launchHour);

    currentVersion = nextVersion;
    currentStartCfg = {
      at: new Date(rolledStartMs).toISOString(),
      hasTime: false,
      estimated: Boolean(nextUpdateCfg.estimated),
    };
    currentStartMs = rolledStartMs;

    const nextOverride = getOverrideForVersion(config, currentVersion);
    activeCycleDays = nextOverride?.cycleDays ?? config.cycleDays;
    nextVersion = nextOverride?.nextVersion ?? incrementMinorVersion(currentVersion, 1);
    activePhase2Cfg = nextOverride?.phase2Start;
    activeManualPhase2 = Boolean(nextOverride?.manualPhase2);

    nextUpdateCfg = nextOverride?.nextVersionUpdate
      ?? buildAutoUpdateMilestone(currentStartMs, activeCycleDays, config);
    hasExplicitNextUpdate = Boolean(nextOverride?.nextVersionUpdate);
    nextUpdateStartMs = Date.parse(nextUpdateCfg.at);
    nextUpdateEndMs = nextUpdateCfg.endAt ? Date.parse(nextUpdateCfg.endAt) : null;

    livestreamCfg = nextOverride?.nextLivestream
      ?? buildAutoLivestreamMilestone(nextUpdateStartMs, config);
  }

  // Apply confirmed update / maintenance window from live official news if the current cycle was auto-projected.
  const nextVerNews = pickNewsScheduleForVersion(config.id, nextVersion, newsSchedules);
  let appliedNewsLivestream = false;
  if (!hasExplicitNextUpdate && nextVerNews?.nextUpdateAt) {
    const newsNextStart = Date.parse(nextVerNews.nextUpdateAt);
    if (
      Number.isFinite(newsNextStart)
      && newsNextStart > currentStartMs + 14 * DAY_MS
      && newsNextStart < currentStartMs + 120 * DAY_MS
    ) {
      nextUpdateCfg = {
        at: nextVerNews.nextUpdateAt,
        ...(nextVerNews.nextUpdateEndAt ? { endAt: nextVerNews.nextUpdateEndAt } : {}),
        hasTime: true,
        estimated: false,
      };
      nextUpdateStartMs = newsNextStart;
      nextUpdateEndMs = nextUpdateCfg.endAt ? Date.parse(nextUpdateCfg.endAt) : null;
      isAutoProjectedCycle = false;
      if (!getOverrideForVersion(config, currentVersion)?.nextLivestream && !(guard === 0 && config.nextLivestream)) {
        livestreamCfg = buildAutoLivestreamMilestone(nextUpdateStartMs, config);
      }
    }
  }

  // Override estimated / projected livestream windows when official news announces or confirms the broadcast.
  if (livestreamCfg.estimated && nextVerNews?.livestreamAt) {
    const newsStreamMs = Date.parse(nextVerNews.livestreamAt);
    if (
      Number.isFinite(newsStreamMs)
      && newsStreamMs >= currentStartMs
      && newsStreamMs < nextUpdateStartMs
    ) {
      livestreamCfg = {
        at: nextVerNews.livestreamAt,
        hasTime: true,
        estimated: false,
      };
      appliedNewsLivestream = true;
    }
  }

  // Apply official news Phase 2 switchover date when not manually edited by the user.
  const currentVerNews = pickNewsScheduleForVersion(config.id, currentVersion, newsSchedules);
  const newsPhase2At = !activeManualPhase2
    ? selectNewsPhase2StartIso(currentVerNews, currentStartMs, nextUpdateStartMs)
    : undefined;
  let phaseSplitSource: PatchPhaseSource = 'projected';
  if (newsPhase2At) {
    activePhase2Cfg = {
      at: newsPhase2At,
      hasTime: true,
      estimated: false,
    };
    phaseSplitSource = 'official-news';
  } else if (activePhase2Cfg) {
    phaseSplitSource = 'configured';
  }

  const livestreamStartMs = Date.parse(livestreamCfg.at);
  const livestreamEndMs = livestreamCfg.endAt ? Date.parse(livestreamCfg.endAt) : null;

  const rawMilestones: Array<{
    kind: MilestoneKind;
    label: string;
    version: string;
    startMs: number;
    endMs: number | null;
    cfg: GameMilestoneConfig;
  }> = [
    {
      kind: 'current-start',
      label: `v${currentVersion} Launch`,
      version: currentVersion,
      startMs: currentStartMs,
      endMs: currentStartCfg.endAt ? Date.parse(currentStartCfg.endAt) : null,
      cfg: currentStartCfg,
    },
    {
      kind: 'livestream',
      label: `v${nextVersion} Special Program`,
      version: nextVersion,
      startMs: livestreamStartMs,
      endMs: livestreamEndMs,
      cfg: livestreamCfg,
    },
    {
      kind: 'next-update',
      label: `v${nextVersion} Update`,
      version: nextVersion,
      startMs: nextUpdateStartMs,
      endMs: nextUpdateEndMs,
      cfg: nextUpdateCfg,
    },
  ];

  let foundImmediateNext = false;
  const resolved = rawMilestones.map<ResolvedMilestone>((item) => {
    const effectiveEndMs = item.endMs ?? item.startMs;
    let status: MilestoneStatus;

    if (item.kind === 'current-start') {
      status = nowMs >= item.startMs ? 'completed' : 'upcoming';
      if (status === 'upcoming') foundImmediateNext = true;
    } else if (item.endMs !== null && nowMs >= item.startMs && nowMs < item.endMs) {
      status = 'live-window';
      foundImmediateNext = true;
    } else if (nowMs >= effectiveEndMs) {
      status = 'completed';
    } else if (!foundImmediateNext) {
      status = 'upcoming';
      foundImmediateNext = true;
    } else {
      status = 'future';
    }

    return {
      kind: item.kind,
      label: item.label,
      version: item.version,
      startMs: item.startMs,
      endMs: item.endMs,
      isDateRange: Boolean(item.cfg.isDateRange),
      hasTime: Boolean(item.cfg.hasTime),
      estimated: Boolean(item.cfg.estimated),
      status,
    };
  }) as [ResolvedMilestone, ResolvedMilestone, ResolvedMilestone];

  const nextEvent = resolved.find((m) => m.status === 'live-window' || m.status === 'upcoming') ?? null;

  // Compute patch lifecycle progress and Phase 1 / Phase 2 windows.
  const spanMs = Math.max(DAY_MS, nextUpdateStartMs - currentStartMs);
  const totalDays = Math.max(1, Math.round(spanMs / DAY_MS));
  const hasStarted = nowMs >= currentStartMs;
  // Launch day counts as Day 1 (e.g. 2 Dec launch -> 12 Dec = Day 11).
  const currentDay = hasStarted
    ? Math.max(1, Math.min(totalDays, utc8CalendarDayDiff(currentStartMs, nowMs) + 1))
    : 1;

  const rawSplitMs = activePhase2Cfg ? Date.parse(activePhase2Cfg.at) : Number.NaN;
  const hasValidExplicitSplit =
    Number.isFinite(rawSplitMs)
    && rawSplitMs > currentStartMs + DAY_MS
    && rawSplitMs < nextUpdateStartMs - DAY_MS;

  const phase1Days = hasValidExplicitSplit && totalDays > 1
    ? Math.max(1, Math.min(totalDays - 1, Math.round((rawSplitMs - currentStartMs) / DAY_MS)))
    : Math.max(1, Math.ceil(totalDays / 2));
  const phase2Days = Math.max(0, totalDays - phase1Days);

  const splitMs = hasValidExplicitSplit
    ? rawSplitMs
    : phase2Days > 0
      ? currentStartMs + phase1Days * DAY_MS
      : nextUpdateStartMs;

  if (!hasValidExplicitSplit) {
    phaseSplitSource = 'projected';
  }

  const phase: 1 | 2 = hasValidExplicitSplit
    ? (nowMs >= splitMs && phase2Days > 0 ? 2 : 1)
    : (currentDay > phase1Days ? 2 : 1);

  const exactRatio = Math.max(0, Math.min(1, (nowMs - currentStartMs) / spanMs));
  const percent = Math.max(0, Math.min(100, Math.round(exactRatio * 100)));

  const phase1SpanMs = Math.max(DAY_MS, splitMs - currentStartMs);
  const phase2SpanMs = Math.max(DAY_MS, nextUpdateStartMs - splitMs);

  const phase1FillPercent = !hasStarted
    ? 0
    : phase === 2
      ? 100
      : Math.max(0, Math.min(100, Math.round(((nowMs - currentStartMs) / phase1SpanMs) * 100)));

  const phase2FillPercent =
    phase2Days > 0 && phase === 2
      ? Math.max(0, Math.min(100, Math.round(((nowMs - splitMs) / phase2SpanMs) * 100)))
      : 0;

  const splitEstimated = !hasValidExplicitSplit || Boolean(activePhase2Cfg?.estimated);

  const phases: [PatchPhaseWindow, PatchPhaseWindow] = [
    {
      phase: 1,
      startMs: currentStartMs,
      endMs: splitMs,
      startDay: 1,
      endDay: phase1Days,
      days: phase1Days,
      fillPercent: phase1FillPercent,
      status: !hasStarted ? 'upcoming' : phase === 2 ? 'completed' : 'current',
      estimated: splitEstimated,
    },
    {
      phase: 2,
      startMs: splitMs,
      endMs: nextUpdateStartMs,
      startDay: phase2Days > 0 ? phase1Days + 1 : totalDays,
      endDay: totalDays,
      days: phase2Days,
      fillPercent: phase2FillPercent,
      status: phase === 2 && phase2Days > 0 ? 'current' : 'upcoming',
      estimated: splitEstimated || Boolean(nextUpdateCfg.estimated),
    },
  ];

  const currentVersionOverride = getOverrideForVersion(config, currentVersion);
  const rawPhase1Banner = currentVersionOverride?.phase1Banner?.trim() || null;
  const rawPhase2Banner = currentVersionOverride?.phase2Banner?.trim() || null;
  const featuredUnits = phase === 1 ? rawPhase1Banner : rawPhase2Banner;
  const activeBanner: ActiveBannerInfo = {
    phase,
    featuredUnits,
    endsAtMs: phases[phase - 1].endMs,
  };

  const officialSourceCandidate = phaseSplitSource === 'official-news'
    ? currentVerNews
    : (nextVerNews?.nextUpdateAt || appliedNewsLivestream ? nextVerNews : undefined);
  const officialScheduleSource = officialSourceCandidate
    ? { title: officialSourceCandidate.sourceTitle, url: officialSourceCandidate.sourceUrl }
    : undefined;

  return {
    id: config.id,
    title: config.title,
    shortTitle: config.shortTitle,
    accent: config.accent,
    logoSrc: config.logoSrc,
    cycleDays: totalDays,
    currentVersion,
    nextVersion,
    milestones: resolved,
    nextEvent,
    patchProgress: {
      phase,
      currentDay,
      totalDays,
      percent,
      phaseSplitSource,
      phases,
    },
    activeBanner,
    phaseBanners: {
      phase1: rawPhase1Banner,
      phase2: rawPhase2Banner,
    },
    ...(officialScheduleSource ? { officialScheduleSource } : {}),
    isAutoProjectedCycle,
  };
}

/** True when the user's local browser timezone offset matches UTC+8 (-480 minutes). */
export function isLocalTimezoneUtc8(referenceDate = new Date()): boolean {
  return referenceDate.getTimezoneOffset() === -UTC8_OFFSET_MINUTES;
}

/** Return a readable short label for the user's local timezone (e.g. "MYT", "UTC+8", "PST"). */
export function getLocalTimezoneLabel(referenceDate = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(referenceDate);
    const tzName = parts.find((p) => p.type === 'timeZoneName')?.value;
    if (tzName && tzName.trim().length > 0) {
      return tzName.replace(/^GMT([+-]\d+(?::\d+)?)$/, 'UTC$1');
    }
  } catch {
    // Fallback below
  }
  const offsetMinutes = -referenceDate.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return mins > 0 ? `UTC${sign}${hours}:${pad2(mins)}` : `UTC${sign}${hours}`;
}

function getDateFormatOptions(mode: GameTimezoneMode): Intl.DateTimeFormatOptions {
  return mode === 'utc+8' ? { timeZone: UTC8_TIMEZONE } : {};
}

function formatDayMonth(ms: number, mode: GameTimezoneMode, includeYear = false): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
    ...getDateFormatOptions(mode),
  }).format(new Date(ms));
}

/** Format a Phase 1 or Phase 2 start/end date pair in the active timezone mode. */
export function formatPatchPhaseDates(
  phaseWindow: PatchPhaseWindow,
  mode: GameTimezoneMode,
): { startDateText: string; endDateText: string } {
  return {
    startDateText: formatDayMonth(phaseWindow.startMs, mode, true),
    endDateText: formatDayMonth(phaseWindow.endMs, mode, true),
  };
}

function formatClock24(ms: number, mode: GameTimezoneMode): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...getDateFormatOptions(mode),
  }).format(new Date(ms));
}

function getCalendarKey(ms: number, mode: GameTimezoneMode): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...getDateFormatOptions(mode),
  }).formatToParts(new Date(ms));
  const y = parts.find((p) => p.type === 'year')?.value ?? '';
  const m = parts.find((p) => p.type === 'month')?.value ?? '';
  const d = parts.find((p) => p.type === 'day')?.value ?? '';
  return `${y}-${m}-${d}`;
}

/**
 * Format a milestone's date/time for the selected timezone mode.
 * Uses unambiguous dates like "4 Dec 2026" and 24-hour times like "06:00–11:00" without repeating timezone suffixes.
 */
export function formatMilestoneSchedule(milestone: ResolvedMilestone, mode: GameTimezoneMode): {
  dateText: string;
  timeText: string | null;
} {
  if (milestone.isDateRange && milestone.endMs !== null) {
    const startDate = new Date(milestone.startMs);
    const endDate = new Date(milestone.endMs);
    const opts = getDateFormatOptions(mode);
    const startParts = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...opts }).formatToParts(startDate);
    const endParts = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...opts }).formatToParts(endDate);
    const sDay = startParts.find((p) => p.type === 'day')?.value ?? '';
    const sMonth = startParts.find((p) => p.type === 'month')?.value ?? '';
    const sYear = startParts.find((p) => p.type === 'year')?.value ?? '';
    const eDay = endParts.find((p) => p.type === 'day')?.value ?? '';
    const eMonth = endParts.find((p) => p.type === 'month')?.value ?? '';
    const eYear = endParts.find((p) => p.type === 'year')?.value ?? '';

    if (sMonth === eMonth && sYear === eYear) {
      return { dateText: `${sDay}–${eDay} ${sMonth} ${sYear}`, timeText: null };
    }
    return {
      dateText: `${formatDayMonth(milestone.startMs, mode)}–${formatDayMonth(milestone.endMs, mode, true)}`,
      timeText: null,
    };
  }

  const dateText = formatDayMonth(milestone.startMs, mode, true);
  if (!milestone.hasTime) {
    return { dateText, timeText: null };
  }

  const startClock = formatClock24(milestone.startMs, mode);
  if (milestone.endMs !== null) {
    const endClock = formatClock24(milestone.endMs, mode);
    const crossesMidnight = getCalendarKey(milestone.startMs, mode) !== getCalendarKey(milestone.endMs, mode);
    return {
      dateText,
      timeText: crossesMidnight ? `${startClock}–${endClock} (+1d)` : `${startClock}–${endClock}`,
    };
  }

  return { dateText, timeText: startClock };
}

/** Format a clean compact countdown string such as "in 8d 14h" or "in 45m 12s". */
export function formatEventCountdownText(targetMs: number, nowMs: number): string {
  const remainingSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
  const parts = formatCompactCountdown(remainingSec);
  const compact = parts.map((p) => `${p.value}${p.unit}`).join(' ');
  return `in ${compact}`;
}

/** Format compact banner end date (e.g. "16 Dec", "1 Jan"). */
export function formatShortMonthDay(ms: number, mode: GameTimezoneMode): string {
  return formatDayMonth(ms, mode, false);
}

/** Format compact milestone date or date range without year (e.g. "11–16 Dec", "16 Dec", "1 Jan"). */
export function formatCompactMilestoneDate(milestone: ResolvedMilestone, mode: GameTimezoneMode): string {
  if (milestone.isDateRange && milestone.endMs !== null) {
    const startDate = new Date(milestone.startMs);
    const endDate = new Date(milestone.endMs);
    const opts = getDateFormatOptions(mode);
    const startParts = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...opts }).formatToParts(startDate);
    const endParts = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...opts }).formatToParts(endDate);
    const sDay = startParts.find((p) => p.type === 'day')?.value ?? '';
    const sMonth = startParts.find((p) => p.type === 'month')?.value ?? '';
    const sYear = startParts.find((p) => p.type === 'year')?.value ?? '';
    const eDay = endParts.find((p) => p.type === 'day')?.value ?? '';
    const eMonth = endParts.find((p) => p.type === 'month')?.value ?? '';
    const eYear = endParts.find((p) => p.type === 'year')?.value ?? '';
    if (sMonth === eMonth && sYear === eYear) {
      return `${sDay}–${eDay} ${sMonth}`;
    }
    return `${formatDayMonth(milestone.startMs, mode)}–${formatDayMonth(milestone.endMs, mode)}`;
  }
  return formatDayMonth(milestone.startMs, mode, false);
}

/** Format concise remaining duration for the currently active banner phase (e.g. "3d left", "14h left"). */
export function formatBannerRemainingCompact(endsAtMs: number, nowMs: number): string {
  const diffMs = Math.max(0, endsAtMs - nowMs);
  if (diffMs === 0) return 'Ending now';
  const totalHours = Math.floor(diffMs / 3_600_000);
  if (totalHours < 1) return '<1h left';
  if (totalHours < 24) return `${totalHours}h left`;
  const days = Math.floor(diffMs / DAY_MS);
  if (days >= 2) return `${days}d left`;
  const remHours = totalHours % 24;
  return remHours > 0 ? `1d ${remHours}h left` : '1d left';
}

/** Collect and chronologically sort upcoming livestreams and updates across displayed games. */
export function buildConsolidatedUpcomingMilestones(
  games: readonly ResolvedGameUpdate[],
  limit = 5,
): ConsolidatedUpcomingItem[] {
  const items: ConsolidatedUpcomingItem[] = [];
  for (const game of games) {
    for (const milestone of game.milestones) {
      if (milestone.kind === 'current-start' || milestone.status === 'completed') continue;
      items.push({
        id: `${game.id}:${milestone.kind}`,
        gameId: game.id,
        gameTitle: game.title,
        shortTitle: game.shortTitle,
        accent: game.accent,
        milestone,
      });
    }
  }
  items.sort((a, b) => a.milestone.startMs - b.milestone.startMs);
  return items.slice(0, limit);
}
