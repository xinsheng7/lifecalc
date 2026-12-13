export type GameAccent = 'genshin' | 'zzz' | 'wuwa' | 'hsr' | 'custom';

export interface GameMilestoneConfig {
  /** ISO-8601 timestamp with explicit offset (baseline UTC+8, e.g. 2026-12-04T20:00:00+08:00). */
  at: string;
  /** Optional end timestamp for maintenance windows or multi-day projected ranges. */
  endAt?: string;
  /** Whether the milestone represents a multi-day date window (e.g. Dec 11–16) rather than a single day/window. */
  isDateRange?: boolean;
  /** Whether a specific time of day is known/meaningful to display. */
  hasTime?: boolean;
  /** True when the date/time is projected or unconfirmed (displays a subtle Est. tag). */
  estimated?: boolean;
}

export interface PatchCycleOverride {
  /** Override the next version label (e.g. major jump "3.8" -> "4.0"). */
  nextVersion?: string;
  /** Override the patch duration in days for irregular cycles (default: config.cycleDays). */
  cycleDays?: number;
  /** Override confirmed Phase 2 start/switchover date for this cycle (UTC+8 baseline). */
  phase2Start?: GameMilestoneConfig;
  /** Featured UP character/banner lineup for Phase 1 of this cycle. */
  phase1Banner?: string;
  /** Featured UP character/banner lineup for Phase 2 of this cycle. */
  phase2Banner?: string;
  /** Override the Special Program / livestream milestone for this cycle. */
  nextLivestream?: GameMilestoneConfig;
  /** Override the next version update milestone for this cycle. */
  nextVersionUpdate?: GameMilestoneConfig;
  /** True when saved manually by the user so automatic news sync preserves custom edits. */
  manualPhase2?: boolean;
}

export interface GameUpdateConfig {
  id: string;
  title: string;
  shortTitle: string;
  accent: GameAccent;
  /** Public path to the game's square app icon/logo. */
  logoSrc?: string;
  /** Whether this game appears on the main Home dashboard (defaults to true when omitted). */
  showOnDashboard?: boolean;
  /** Standard patch cadence in days (default 42 days / 6 weeks). */
  cycleDays: number;
  /** Typical days before a patch update when the Special Program / livestream airs. */
  livestreamLeadDays: number;
  /** Default UTC+8 hour for auto-projected livestreams (24h). */
  defaultLivestreamHourUtc8: number;
  /** Default UTC+8 maintenance window [startHour, endHour] for auto-projected patch updates. */
  defaultMaintenanceHoursUtc8?: [number, number];
  /** Currently live version string, e.g. "7.2". */
  currentVersion: string;
  /** Upcoming version string, e.g. "7.3" or "4.0". */
  nextVersion: string;
  /** Launch date/time of the currently live version (UTC+8 baseline). */
  currentVersionStart: GameMilestoneConfig;
  /** Optional confirmed Phase 2 start milestone for the base version cycle. */
  phase2Start?: GameMilestoneConfig;
  /** Special Program / livestream for the upcoming version. Omit to auto-calculate from nextVersionUpdate - livestreamLeadDays. */
  nextLivestream?: GameMilestoneConfig;
  /** Next version update launch/maintenance window. Omit to auto-calculate via currentVersionStart + cycleDays. */
  nextVersionUpdate?: GameMilestoneConfig;
  /** Optional per-version overrides for irregular patch lengths, banner phase splits, or major version jumps. */
  overrides?: Record<string, PatchCycleOverride>;
}

/**
 * Structured schedule configuration (UTC+8 baseline).
 * Dates can be updated directly here, customized via `overrides`, or omitted to auto-calculate via the 42-day cycle.
 */
export const GAME_UPDATES_CONFIG: readonly GameUpdateConfig[] = [
  {
    id: 'genshin-impact',
    title: 'Genshin Impact',
    shortTitle: 'Genshin',
    accent: 'genshin',
    logoSrc: '/games/genshin-impact.webp',
    cycleDays: 42,
    livestreamLeadDays: 12,
    defaultLivestreamHourUtc8: 20,
    defaultMaintenanceHoursUtc8: [6, 11],
    currentVersion: '7.2',
    nextVersion: '7.3',
    currentVersionStart: {
      at: '2026-11-04T11:00:00+08:00',
      hasTime: false,
      estimated: false,
    },
    nextLivestream: {
      at: '2026-12-04T20:00:00+08:00',
      hasTime: true,
      estimated: true,
    },
    nextVersionUpdate: {
      at: '2026-12-16T06:00:00+08:00',
      endAt: '2026-12-16T11:00:00+08:00',
      hasTime: true,
      estimated: true,
    },
    overrides: {
      '7.2': {
        phase2Start: {
          at: '2026-11-24T18:00:00+08:00',
          hasTime: true,
          estimated: false,
        },
        phase1Banner: 'Mitya, Furina',
        phase2Banner: 'Zibai, Linnea',
      },
    },
  },
  {
    id: 'zenless-zone-zero',
    title: 'Zenless Zone Zero',
    shortTitle: 'ZZZ',
    accent: 'zzz',
    logoSrc: '/games/zenless-zone-zero.jpg',
    cycleDays: 42,
    livestreamLeadDays: 12,
    defaultLivestreamHourUtc8: 19,
    defaultMaintenanceHoursUtc8: [6, 11],
    currentVersion: '3.3',
    nextVersion: '3.4',
    currentVersionStart: {
      at: '2026-10-21T11:00:00+08:00',
      hasTime: false,
      estimated: false,
    },
    nextLivestream: {
      at: '2026-11-20T19:30:00+08:00',
      hasTime: false,
      estimated: false,
    },
    nextVersionUpdate: {
      at: '2026-12-02T06:00:00+08:00',
      endAt: '2026-12-02T11:00:00+08:00',
      hasTime: true,
      estimated: false,
    },
    overrides: {
      '3.4': {
        phase2Start: {
          at: '2027-01-01T12:00:00+08:00',
          hasTime: true,
          estimated: false,
        },
        phase1Banner: 'Sunbringer, Robin',
        phase2Banner: 'Kafka, Alice',
        nextVersionUpdate: {
          at: '2027-01-13T06:00:00+08:00',
          endAt: '2027-01-13T11:00:00+08:00',
          hasTime: true,
          estimated: true,
        },
      },
    },
  },
  {
    id: 'wuthering-waves',
    title: 'Wuthering Waves',
    shortTitle: 'WuWa',
    accent: 'wuwa',
    logoSrc: '/games/wuthering-waves.png',
    cycleDays: 42,
    livestreamLeadDays: 9,
    defaultLivestreamHourUtc8: 19,
    defaultMaintenanceHoursUtc8: [6, 11],
    currentVersion: '3.8',
    nextVersion: '4.0',
    currentVersionStart: {
      at: '2026-11-12T11:00:00+08:00',
      hasTime: false,
      estimated: false,
    },
    overrides: {
      '3.8': {
        nextVersion: '4.0',
        cycleDays: 40,
        phase2Start: {
          at: '2026-12-03T10:00:00+08:00',
          hasTime: true,
          estimated: false,
        },
        phase1Banner: 'Lily, Sigrika, Qiuyuan',
        phase2Banner: 'Yangyang: Xuanling, Suisui, Hiyuki',
        nextLivestream: {
          at: '2026-12-11T19:00:00+08:00',
          hasTime: true,
          estimated: false,
        },
        nextVersionUpdate: {
          at: '2026-12-22T06:00:00+08:00',
          hasTime: false,
          estimated: false,
        },
      },
    },
  },
];

/**
 * Honkai: Star Rail default config for Gaming Hub (kept off the 3-card Home dashboard by default).
 */
export const HONKAI_STAR_RAIL_CONFIG: GameUpdateConfig = {
  id: 'honkai-star-rail',
  title: 'Honkai: Star Rail',
  shortTitle: 'HSR',
  accent: 'hsr',
  logoSrc: '/games/honkai-star-rail.png',
  showOnDashboard: false,
  cycleDays: 42,
  livestreamLeadDays: 12,
  defaultLivestreamHourUtc8: 19,
  defaultMaintenanceHoursUtc8: [6, 11],
  currentVersion: '4.7',
  nextVersion: '4.8',
  currentVersionStart: {
    at: '2026-11-11T11:00:00+08:00',
    hasTime: false,
    estimated: false,
  },
  nextLivestream: {
    at: '2026-12-11T19:30:00+08:00',
    hasTime: true,
    estimated: false,
  },
  nextVersionUpdate: {
    at: '2026-12-23T06:00:00+08:00',
    endAt: '2026-12-23T11:00:00+08:00',
    hasTime: true,
    estimated: true,
  },
  overrides: {
    '4.7': {
      phase2Start: {
        at: '2026-12-02T12:00:00+08:00',
        hasTime: true,
        estimated: false,
      },
      phase1Banner: 'Aeon Aha, Silver Wolf LV.999, Sparxie, Yao Guang',
      phase2Banner: 'Acheron, Dan Heng IL, Jing Yuan',
    },
  },
};

/** Default 4-game set tracked inside the dedicated Gaming Hub workspace. */
export const GAMING_HUB_DEFAULT_GAMES: readonly GameUpdateConfig[] = [
  ...GAME_UPDATES_CONFIG,
  HONKAI_STAR_RAIL_CONFIG,
];
