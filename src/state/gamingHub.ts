import {
  GAMING_HUB_DEFAULT_GAMES,
  HONKAI_STAR_RAIL_CONFIG,
  type GameAccent,
  type GameMilestoneConfig,
  type GameUpdateConfig,
  type PatchCycleOverride,
} from '@/src/data/gameUpdates';
import { isValidIsoCalendarDate } from '@/src/utils/monthlyPass';

export const GAMING_HUB_KEY = 'lifecalc.gamingHub';

export type GamingPassCycle = 'monthly' | 'patch' | 'one-time';

export interface GamingPassItem {
  id: string;
  gameId: string;
  name: string;
  amountMyr: number;
  cycle: GamingPassCycle;
  active: boolean;
  linkedSubscriptionId?: string;
}

export interface GamingMonthlyPassTracker {
  id: string;
  gameId: string;
  passName: string;
  bonusCurrencyName: string;
  dailyCurrencyName: string;
  benchmarkDate: string; // YYYY-MM-DD (UTC+8 server day, daily reward claimed)
  benchmarkRemainingDays: number;
  benchmarkNote?: string;
}

export interface GamingHubState {
  games: GameUpdateConfig[];
  /** Optional legacy field kept only for importing older v16 JSON backups cleanly. */
  pullPlans?: Record<string, unknown>;
  passes: GamingPassItem[];
  monthlyPassTrackers?: GamingMonthlyPassTracker[];
  /** Built-in Gaming Hub default game IDs explicitly removed by the user so they are not re-added on load. */
  dismissedDefaultIds?: string[];
}

export const EXTRA_GAME_PRESETS: readonly (Omit<GameUpdateConfig, 'id'> & {
  presetId: string;
})[] = [
  {
    presetId: 'honkai-star-rail',
    title: HONKAI_STAR_RAIL_CONFIG.title,
    shortTitle: HONKAI_STAR_RAIL_CONFIG.shortTitle,
    accent: HONKAI_STAR_RAIL_CONFIG.accent,
    logoSrc: HONKAI_STAR_RAIL_CONFIG.logoSrc,
    showOnDashboard: false,
    cycleDays: HONKAI_STAR_RAIL_CONFIG.cycleDays,
    livestreamLeadDays: HONKAI_STAR_RAIL_CONFIG.livestreamLeadDays,
    defaultLivestreamHourUtc8: HONKAI_STAR_RAIL_CONFIG.defaultLivestreamHourUtc8,
    defaultMaintenanceHoursUtc8: HONKAI_STAR_RAIL_CONFIG.defaultMaintenanceHoursUtc8,
    currentVersion: HONKAI_STAR_RAIL_CONFIG.currentVersion,
    nextVersion: HONKAI_STAR_RAIL_CONFIG.nextVersion,
    currentVersionStart: HONKAI_STAR_RAIL_CONFIG.currentVersionStart,
    nextLivestream: HONKAI_STAR_RAIL_CONFIG.nextLivestream,
    nextVersionUpdate: HONKAI_STAR_RAIL_CONFIG.nextVersionUpdate,
    overrides: HONKAI_STAR_RAIL_CONFIG.overrides,
  },
  {
    presetId: 'arknights-endfield',
    title: 'Arknights: Endfield',
    shortTitle: 'Endfield',
    accent: 'custom',
    cycleDays: 42,
    livestreamLeadDays: 10,
    defaultLivestreamHourUtc8: 19,
    defaultMaintenanceHoursUtc8: [6, 11],
    currentVersion: '1.2',
    nextVersion: '1.3',
    currentVersionStart: {
      at: '2026-11-25T11:00:00+08:00',
      hasTime: false,
      estimated: true,
    },
  },
];

export function cloneDefaultGames(): GameUpdateConfig[] {
  return GAMING_HUB_DEFAULT_GAMES.map(g => structuredClone(g));
}

export const DEFAULT_MONTHLY_PASS_TRACKERS: readonly GamingMonthlyPassTracker[] = [
  {
    id: 'zenless-zone-zero',
    gameId: 'zenless-zone-zero',
    passName: 'Inter-Knot Membership',
    bonusCurrencyName: 'Monochromes',
    dailyCurrencyName: 'Polychromes',
    benchmarkDate: '2026-12-12',
    benchmarkRemainingDays: 207,
    benchmarkNote: '27d left + 6 x 30d passes',
  },
];

export function cloneDefaultMonthlyPassTrackers(): GamingMonthlyPassTracker[] {
  return DEFAULT_MONTHLY_PASS_TRACKERS.map(item => ({ ...item }));
}

export function createDefaultMonthlyPassTracker(
  game: Pick<GameUpdateConfig, 'id' | 'accent'>,
  benchmarkDate = new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10),
): GamingMonthlyPassTracker {
  if (game.id === 'genshin-impact' || game.accent === 'genshin') {
    return {
      id: game.id,
      gameId: game.id,
      passName: 'Welkin Moon',
      bonusCurrencyName: 'Genesis Crystals',
      dailyCurrencyName: 'Primogems',
      benchmarkDate,
      benchmarkRemainingDays: 0,
    };
  }
  if (game.id === 'zenless-zone-zero' || game.accent === 'zzz') {
    return {
      id: game.id,
      gameId: game.id,
      passName: 'Inter-Knot Membership',
      bonusCurrencyName: 'Monochromes',
      dailyCurrencyName: 'Polychromes',
      benchmarkDate,
      benchmarkRemainingDays: 0,
    };
  }
  if (game.id === 'honkai-star-rail' || game.accent === 'hsr') {
    return {
      id: game.id,
      gameId: game.id,
      passName: 'Express Supply Pass',
      bonusCurrencyName: 'Oneiric Shards',
      dailyCurrencyName: 'Stellar Jade',
      benchmarkDate,
      benchmarkRemainingDays: 0,
    };
  }
  return {
    id: game.id,
    gameId: game.id,
    passName: 'Monthly Pass',
    bonusCurrencyName: 'Bonus Crystals',
    dailyCurrencyName: 'Daily Currency',
    benchmarkDate,
    benchmarkRemainingDays: 0,
  };
}

export const DEFAULT_GAMING_HUB_STATE: GamingHubState = {
  games: cloneDefaultGames(),
  passes: [],
  monthlyPassTrackers: cloneDefaultMonthlyPassTrackers(),
};

const VALID_ACCENTS = new Set<GameAccent>(['genshin', 'zzz', 'wuwa', 'hsr', 'custom']);
const VALID_PASS_CYCLES = new Set<GamingPassCycle>(['monthly', 'patch', 'one-time']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMilestoneConfig(value: unknown): value is GameMilestoneConfig {
  if (!isRecord(value)) return false;
  if (typeof value.at !== 'string' || !Number.isFinite(Date.parse(value.at))) return false;
  if (value.endAt !== undefined && (typeof value.endAt !== 'string' || !Number.isFinite(Date.parse(value.endAt)))) return false;
  if (value.isDateRange !== undefined && typeof value.isDateRange !== 'boolean') return false;
  if (value.hasTime !== undefined && typeof value.hasTime !== 'boolean') return false;
  if (value.estimated !== undefined && typeof value.estimated !== 'boolean') return false;
  return true;
}

function isPatchCycleOverride(value: unknown): value is PatchCycleOverride {
  if (!isRecord(value)) return false;
  if (value.nextVersion !== undefined && (typeof value.nextVersion !== 'string' || !value.nextVersion.trim() || value.nextVersion.length > 24)) return false;
  if (value.cycleDays !== undefined && (typeof value.cycleDays !== 'number' || !Number.isInteger(value.cycleDays) || value.cycleDays < 7 || value.cycleDays > 365)) return false;
  if (value.phase2Start !== undefined && !isMilestoneConfig(value.phase2Start)) return false;
  if (value.phase1Banner !== undefined && (typeof value.phase1Banner !== 'string' || value.phase1Banner.length > 140)) return false;
  if (value.phase2Banner !== undefined && (typeof value.phase2Banner !== 'string' || value.phase2Banner.length > 140)) return false;
  if (value.nextLivestream !== undefined && !isMilestoneConfig(value.nextLivestream)) return false;
  if (value.nextVersionUpdate !== undefined && !isMilestoneConfig(value.nextVersionUpdate)) return false;
  if (value.manualPhase2 !== undefined && typeof value.manualPhase2 !== 'boolean') return false;
  return true;
}

function isGameUpdateConfig(value: unknown): value is GameUpdateConfig {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || !value.id.trim() || value.id.length > 80) return false;
  if (typeof value.title !== 'string' || !value.title.trim() || value.title.length > 100) return false;
  if (typeof value.shortTitle !== 'string' || !value.shortTitle.trim() || value.shortTitle.length > 40) return false;
  if (typeof value.accent !== 'string' || !VALID_ACCENTS.has(value.accent as GameAccent)) return false;
  if (value.logoSrc !== undefined && typeof value.logoSrc !== 'string') return false;
  if (value.showOnDashboard !== undefined && typeof value.showOnDashboard !== 'boolean') return false;
  if (typeof value.cycleDays !== 'number' || !Number.isInteger(value.cycleDays) || value.cycleDays < 7 || value.cycleDays > 365) return false;
  if (typeof value.livestreamLeadDays !== 'number' || !Number.isInteger(value.livestreamLeadDays) || value.livestreamLeadDays < 0 || value.livestreamLeadDays > 60) return false;
  if (typeof value.defaultLivestreamHourUtc8 !== 'number' || !Number.isFinite(value.defaultLivestreamHourUtc8) || value.defaultLivestreamHourUtc8 < 0 || value.defaultLivestreamHourUtc8 > 23) return false;
  if (typeof value.currentVersion !== 'string' || !value.currentVersion.trim() || value.currentVersion.length > 24) return false;
  if (typeof value.nextVersion !== 'string' || !value.nextVersion.trim() || value.nextVersion.length > 24) return false;
  if (!isMilestoneConfig(value.currentVersionStart)) return false;
  if (value.phase2Start !== undefined && !isMilestoneConfig(value.phase2Start)) return false;
  if (value.nextLivestream !== undefined && !isMilestoneConfig(value.nextLivestream)) return false;
  if (value.nextVersionUpdate !== undefined && !isMilestoneConfig(value.nextVersionUpdate)) return false;
  if (value.overrides !== undefined) {
    if (!isRecord(value.overrides)) return false;
    for (const override of Object.values(value.overrides)) {
      if (!isPatchCycleOverride(override)) return false;
    }
  }
  return true;
}

const BUILTIN_GAME_BY_ID = new Map(GAMING_HUB_DEFAULT_GAMES.map(game => [game.id, game]));

function mergeBuiltinGameDefaults(game: GameUpdateConfig): GameUpdateConfig {
  const builtin = BUILTIN_GAME_BY_ID.get(game.id);
  if (!builtin) return game;

  let updated = game;
  if (game.id === HONKAI_STAR_RAIL_CONFIG.id && !game.logoSrc) {
    updated = { ...updated, logoSrc: HONKAI_STAR_RAIL_CONFIG.logoSrc };
  }

  if (!builtin.overrides) return updated;

  const nextOverrides: Record<string, PatchCycleOverride> = { ...(updated.overrides ?? {}) };
  let overridesChanged = false;
  for (const [version, defOverride] of Object.entries(builtin.overrides)) {
    const existing = nextOverrides[version];
    if (!existing) {
      nextOverrides[version] = structuredClone(defOverride);
      overridesChanged = true;
    } else {
      let merged = existing;
      let localChanged = false;
      if (!existing.manualPhase2 && !existing.phase2Start && defOverride.phase2Start) {
        merged = { ...merged, phase2Start: structuredClone(defOverride.phase2Start) };
        localChanged = true;
      }
      if (existing.phase1Banner === undefined && defOverride.phase1Banner) {
        merged = { ...merged, phase1Banner: defOverride.phase1Banner };
        localChanged = true;
      }
      if (existing.phase2Banner === undefined && defOverride.phase2Banner) {
        merged = { ...merged, phase2Banner: defOverride.phase2Banner };
        localChanged = true;
      }
      if (
        existing.nextLivestream?.estimated === true
        && defOverride.nextLivestream
        && defOverride.nextLivestream.estimated === false
      ) {
        merged = { ...merged, nextLivestream: structuredClone(defOverride.nextLivestream) };
        localChanged = true;
      }
      if (localChanged) {
        nextOverrides[version] = merged;
        overridesChanged = true;
      }
    }
  }

  return overridesChanged ? { ...updated, overrides: nextOverrides } : updated;
}

function normalizeMonthlyPassTracker(raw: unknown): GamingMonthlyPassTracker | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim() || raw.id.length > 80) return null;
  if (typeof raw.gameId !== 'string' || !raw.gameId.trim() || raw.gameId.length > 80) return null;
  if (typeof raw.passName !== 'string' || !raw.passName.trim() || raw.passName.length > 80) return null;
  if (typeof raw.bonusCurrencyName !== 'string' || !raw.bonusCurrencyName.trim() || raw.bonusCurrencyName.length > 40) return null;
  if (typeof raw.dailyCurrencyName !== 'string' || !raw.dailyCurrencyName.trim() || raw.dailyCurrencyName.length > 40) return null;
  if (typeof raw.benchmarkDate !== 'string' || !isValidIsoCalendarDate(raw.benchmarkDate)) return null;
  if (typeof raw.benchmarkRemainingDays !== 'number' || !Number.isFinite(raw.benchmarkRemainingDays) || raw.benchmarkRemainingDays < 0) return null;

  const benchmarkRemainingDays = Math.min(3650, Math.round(raw.benchmarkRemainingDays));
  const benchmarkNote = typeof raw.benchmarkNote === 'string' && raw.benchmarkNote.trim()
    ? raw.benchmarkNote.trim().slice(0, 120)
    : undefined;

  return {
    id: raw.id.trim(),
    gameId: raw.gameId.trim(),
    passName: raw.passName.trim(),
    bonusCurrencyName: raw.bonusCurrencyName.trim(),
    dailyCurrencyName: raw.dailyCurrencyName.trim(),
    benchmarkDate: raw.benchmarkDate,
    benchmarkRemainingDays,
    ...(benchmarkNote ? { benchmarkNote } : {}),
  };
}

function isMonthlyPassTracker(value: unknown): value is GamingMonthlyPassTracker {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || !value.id.trim() || value.id.length > 80) return false;
  if (typeof value.gameId !== 'string' || !value.gameId.trim() || value.gameId.length > 80) return false;
  if (typeof value.passName !== 'string' || !value.passName.trim() || value.passName.length > 80) return false;
  if (typeof value.bonusCurrencyName !== 'string' || !value.bonusCurrencyName.trim() || value.bonusCurrencyName.length > 40) return false;
  if (typeof value.dailyCurrencyName !== 'string' || !value.dailyCurrencyName.trim() || value.dailyCurrencyName.length > 40) return false;
  if (typeof value.benchmarkDate !== 'string' || !isValidIsoCalendarDate(value.benchmarkDate)) return false;
  if (typeof value.benchmarkRemainingDays !== 'number' || !Number.isInteger(value.benchmarkRemainingDays)
    || value.benchmarkRemainingDays < 0 || value.benchmarkRemainingDays > 3650) return false;
  if (value.benchmarkNote !== undefined && (typeof value.benchmarkNote !== 'string' || value.benchmarkNote.length > 120)) return false;
  return true;
}

export function normalizeGamingHubState(value: unknown): GamingHubState {
  if (!isRecord(value)) return DEFAULT_GAMING_HUB_STATE;
  const seenGameIds = new Set<string>();
  const parsedGames = Array.isArray(value.games)
    ? value.games.filter((item): item is GameUpdateConfig => {
        if (!isGameUpdateConfig(item) || seenGameIds.has(item.id)) return false;
        seenGameIds.add(item.id);
        return true;
      })
    : [];
  const dismissedDefaultIds = Array.isArray(value.dismissedDefaultIds)
    ? Array.from(
        new Set(
          value.dismissedDefaultIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0 && id.length <= 80),
        ),
      )
    : [];

  let games = parsedGames.length > 0
    ? parsedGames.map(mergeBuiltinGameDefaults)
    : cloneDefaultGames();

  // Upgrade older 3-game saved hubs to include Honkai: Star Rail unless the user explicitly removed it.
  if (
    parsedGames.length > 0
    && !seenGameIds.has(HONKAI_STAR_RAIL_CONFIG.id)
    && !dismissedDefaultIds.includes(HONKAI_STAR_RAIL_CONFIG.id)
  ) {
    games = [...games, structuredClone(HONKAI_STAR_RAIL_CONFIG)];
  }

  const seenPassIds = new Set<string>();
  const passes: GamingPassItem[] = [];
  if (Array.isArray(value.passes)) {
    for (const item of value.passes) {
      if (!isRecord(item)) continue;
      if (typeof item.id !== 'string' || !item.id || seenPassIds.has(item.id)) continue;
      if (typeof item.gameId !== 'string' || !item.gameId) continue;
      if (typeof item.name !== 'string' || !item.name.trim()) continue;
      if (typeof item.amountMyr !== 'number' || !Number.isFinite(item.amountMyr) || item.amountMyr < 0) continue;
      if (typeof item.cycle !== 'string' || !VALID_PASS_CYCLES.has(item.cycle as GamingPassCycle)) continue;
      seenPassIds.add(item.id);
      passes.push({
        id: item.id,
        gameId: item.gameId,
        name: item.name.trim().slice(0, 100),
        amountMyr: Math.round(item.amountMyr * 100) / 100,
        cycle: item.cycle as GamingPassCycle,
        active: item.active !== false,
        ...(typeof item.linkedSubscriptionId === 'string' && item.linkedSubscriptionId
          ? { linkedSubscriptionId: item.linkedSubscriptionId }
          : {}),
      });
    }
  }

  let monthlyPassTrackers: GamingMonthlyPassTracker[];
  if (Array.isArray(value.monthlyPassTrackers)) {
    const seenTrackerIds = new Set<string>();
    monthlyPassTrackers = [];
    for (const rawTracker of value.monthlyPassTrackers) {
      const normalized = normalizeMonthlyPassTracker(rawTracker);
      if (!normalized || seenTrackerIds.has(normalized.id)) continue;
      seenTrackerIds.add(normalized.id);
      monthlyPassTrackers.push(normalized);
    }
  } else {
    monthlyPassTrackers = cloneDefaultMonthlyPassTrackers();
  }

  return {
    games,
    passes,
    monthlyPassTrackers,
    ...(dismissedDefaultIds.length > 0 ? { dismissedDefaultIds } : {}),
  };
}

export function isGamingHubState(value: unknown): value is GamingHubState {
  if (!isRecord(value)) return false;
  if (!Array.isArray(value.games) || value.games.length === 0) return false;
  const gameIds = new Set<string>();
  for (const g of value.games) {
    if (!isGameUpdateConfig(g) || gameIds.has(g.id)) return false;
    gameIds.add(g.id);
  }
  if (value.pullPlans !== undefined && !isRecord(value.pullPlans)) return false;
  if (!Array.isArray(value.passes)) return false;
  if (
    value.monthlyPassTrackers !== undefined
    && (!Array.isArray(value.monthlyPassTrackers)
      || !value.monthlyPassTrackers.every(isMonthlyPassTracker)
      || new Set(value.monthlyPassTrackers.map(item => item.id)).size !== value.monthlyPassTrackers.length)
  ) {
    return false;
  }
  if (
    value.dismissedDefaultIds !== undefined
    && (!Array.isArray(value.dismissedDefaultIds)
      || !value.dismissedDefaultIds.every(id => typeof id === 'string' && id.trim().length > 0 && id.length <= 80))
  ) {
    return false;
  }
  const passIds = new Set<string>();
  for (const p of value.passes) {
    if (!isRecord(p)) return false;
    if (typeof p.id !== 'string' || !p.id || passIds.has(p.id)) return false;
    if (typeof p.gameId !== 'string' || !p.gameId) return false;
    if (typeof p.name !== 'string' || !p.name.trim()) return false;
    if (typeof p.amountMyr !== 'number' || !Number.isFinite(p.amountMyr) || p.amountMyr < 0) return false;
    if (typeof p.cycle !== 'string' || !VALID_PASS_CYCLES.has(p.cycle as GamingPassCycle)) return false;
    if (typeof p.active !== 'boolean') return false;
    passIds.add(p.id);
  }
  return true;
}

export function calculateGamingSpendSummary(passes: readonly GamingPassItem[]): {
  monthlyRecurringMyr: number;
  annualRecurringMyr: number;
  oneTimeTotalMyr: number;
  activeCount: number;
} {
  let monthly = 0;
  let oneTime = 0;
  let activeCount = 0;
  for (const pass of passes) {
    if (!pass.active) continue;
    activeCount += 1;
    if (pass.cycle === 'monthly') {
      monthly += pass.amountMyr;
    } else if (pass.cycle === 'patch') {
      monthly += (pass.amountMyr * 30) / 42;
    } else {
      oneTime += pass.amountMyr;
    }
  }
  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    monthlyRecurringMyr: round2(monthly),
    annualRecurringMyr: round2(monthly * 12),
    oneTimeTotalMyr: round2(oneTime),
    activeCount,
  };
}
