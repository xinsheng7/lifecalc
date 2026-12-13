import type {
  PackedRotationBar,
  PokemonGoRotation,
  PokemonGoRotationsSnapshot,
  RotationBoss,
  RotationCategory,
  RotationCombatPower,
  RotationStatus,
  RotationSubType,
  TimelineDay,
  TimelineRange,
} from '../types/pokemonGoRotations.ts';

export const POKEMON_GO_ROTATIONS_REFRESH_MS = 15 * 60 * 1000;
export const POKEMON_GO_EVENTS_FEED_URL = 'https://raw.githubusercontent.com/bigfoott/ScrapedDuck/data/events.json';
export const POKEMON_GO_RAIDS_FEED_URL = 'https://raw.githubusercontent.com/bigfoott/ScrapedDuck/data/raids.json';
export const POKEMON_GO_LEEKDUCK_EVENTS_URL = 'https://leekduck.com/events/';
export const POKEMON_GO_LEEKDUCK_RAIDS_URL = 'https://leekduck.com/raid-bosses/';

export const ROTATION_CATEGORIES: { id: RotationCategory; label: string; shortLabel: string; description: string }[] = [
  { id: 'five-star', label: '5-Star Raids', shortLabel: '5-Star', description: 'Legendary, Shadow 5-Star, Raid Hours & Raid Days' },
  { id: 'mega', label: 'Mega Raids', shortLabel: 'Mega', description: 'Mega Raid rotations & Super Mega Raid Days' },
  { id: 'max-spots', label: 'Max Spots', shortLabel: 'Max Spots', description: 'Dynamax, Gigantamax, Max Mondays & Max Battle Days' },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export function isSafeHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Parses an ISO date-time string.
 * Strings ending in Z or an explicit offset are parsed as UTC/offset timestamps.
 * Strings without a timezone (standard Pokémon GO local-time events) are parsed in local time.
 */
export function parseRotationTime(iso: string): number {
  if (typeof iso !== 'string' || !iso.trim()) return Number.NaN;
  const trimmed = iso.trim();
  if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed)) {
    return Date.parse(trimmed);
  }
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/);
  if (!match) return Number.NaN;
  const [, y, m, d, hh, mm, ss = '0', ms = '0'] = match;
  return new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss), Number(ms.padEnd(3, '0'))).getTime();
}

export function getRotationStatus(rotation: Pick<PokemonGoRotation, 'start' | 'end'>, nowMs: number): RotationStatus {
  const startMs = parseRotationTime(rotation.start);
  const endMs = parseRotationTime(rotation.end);
  if (nowMs < startMs) return 'upcoming';
  if (nowMs <= endMs) return 'active';
  return 'ended';
}

export function shortenRotationName(name: string): string {
  let text = name.trim();
  text = text.replace(/\s+in\s+(?:5-star\s+Raid\s+Battles|Mega\s+Raids|Shadow\s+Raids|Max\s+Battles)$/i, '');
  text = text.replace(/\s+during\s+Max\s+Monday$/i, ' (Max Mon)');
  text = text.replace(/\(Normal,\s*Defense,\s*Attack,\s*and\s*Speed\s*Formes?\)/i, '(All 4 Formes)');
  text = text.replace(/\(Incarnate\s+Forme\)/i, '(Incarnate)');
  text = text.replace(/\(Therian\s+Forme\)/i, '(Therian)');
  return text.trim() || name.trim();
}

export function formatRotationSubType(subType: RotationSubType): string {
  switch (subType) {
    case 'five-star-rotation': return '5-Star Raid';
    case 'shadow-raid': return '5-Star Shadow';
    case 'raid-hour': return 'Raid Hour';
    case 'raid-day': return 'Raid Day';
    case 'mega-rotation': return 'Mega Raid';
    case 'super-mega-day': return 'Super Mega Day';
    case 'max-monday': return 'Max Monday';
    case 'max-battle-day': return 'Max Battle Day';
    case 'max-battle': return 'Max Battle';
    case 'max-event': return 'Max Event';
  }
}

export function formatShortDuration(startMs: number, endMs: number): string {
  const diffMs = Math.max(0, endMs - startMs);
  const hours = Math.round(diffMs / HOUR_MS);
  if (hours < 24) return `${Math.max(1, hours)}h`;
  const days = Math.round(diffMs / DAY_MS);
  return `${days}d`;
}

export function formatRelativeCountdown(rotation: Pick<PokemonGoRotation, 'start' | 'end'>, nowMs: number): string {
  const startMs = parseRotationTime(rotation.start);
  const endMs = parseRotationTime(rotation.end);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return '';
  const formatSpan = (ms: number) => {
    const totalMinutes = Math.max(1, Math.round(ms / 60_000));
    const days = Math.floor(totalMinutes / (24 * 60));
    const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
    const minutes = totalMinutes % 60;
    if (days >= 1) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    if (hours >= 1) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
    return `${minutes}m`;
  };
  if (nowMs < startMs) return `Starts in ${formatSpan(startMs - nowMs)}`;
  if (nowMs <= endMs) return `Ends in ${formatSpan(endMs - nowMs)}`;
  return `Ended ${formatSpan(nowMs - endMs)} ago`;
}

export function formatRotationRange(start: string, end: string): string {
  const startMs = parseRotationTime(start);
  const endMs = parseRotationTime(end);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return '';
  const s = new Date(startMs);
  const e = new Date(endMs);
  const sameDay = s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth() && s.getDate() === e.getDate();
  const dateFmt = new Intl.DateTimeFormat('en-MY', { weekday: 'short', day: 'numeric', month: 'short' });
  const timeFmt = new Intl.DateTimeFormat('en-MY', { hour: 'numeric', minute: '2-digit', hour12: true });
  if (sameDay) {
    return `${dateFmt.format(s)}, ${timeFmt.format(s)} – ${timeFmt.format(e)}`;
  }
  return `${dateFmt.format(s)}, ${timeFmt.format(s)} – ${dateFmt.format(e)}, ${timeFmt.format(e)}`;
}

export function getOverlapSpanPct(
  target: Pick<PokemonGoRotation, 'start' | 'end'>,
  other: Pick<PokemonGoRotation, 'start' | 'end'>,
): { leftPct: number; widthPct: number } {
  const tStart = parseRotationTime(target.start);
  const tEnd = parseRotationTime(target.end);
  const oStart = parseRotationTime(other.start);
  const oEnd = parseRotationTime(other.end);
  const total = tEnd - tStart;
  if (Number.isNaN(total) || total <= 0) return { leftPct: 0, widthPct: 0 };
  const s = Math.max(tStart, oStart);
  const e = Math.min(tEnd, oEnd);
  if (e <= s) return { leftPct: 0, widthPct: 0 };
  const leftPct = ((s - tStart) / total) * 100;
  const widthPct = Math.max(8, Math.min(100 - leftPct, ((e - s) / total) * 100));
  return { leftPct, widthPct };
}

export function formatOverlapWindow(
  target: Pick<PokemonGoRotation, 'start' | 'end'>,
  other: Pick<PokemonGoRotation, 'start' | 'end'>,
): string {
  const startMs = Math.max(parseRotationTime(target.start), parseRotationTime(other.start));
  const endMs = Math.min(parseRotationTime(target.end), parseRotationTime(other.end));
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return '';
  const s = new Date(startMs);
  const e = new Date(endMs);
  const sameDay = s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth() && s.getDate() === e.getDate();
  const dateFmt = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short' });
  const timeFmt = new Intl.DateTimeFormat('en-MY', { hour: 'numeric', minute: '2-digit', hour12: true });
  if (sameDay) {
    return `${dateFmt.format(s)}, ${timeFmt.format(s)} – ${timeFmt.format(e)}`;
  }
  return `${dateFmt.format(s)}, ${timeFmt.format(s)} – ${dateFmt.format(e)}, ${timeFmt.format(e)}`;
}

export function getNextUpcomingRotations(
  rotations: PokemonGoRotation[],
  nowMs: number,
  maxDistinctStarts = 2,
): PokemonGoRotation[] {
  const upcoming = rotations
    .filter(r => getRotationStatus(r, nowMs) === 'upcoming')
    .sort((a, b) => parseRotationTime(a.start) - parseRotationTime(b.start) || a.name.localeCompare(b.name));
  const seenStarts: number[] = [];
  const result: PokemonGoRotation[] = [];
  for (const item of upcoming) {
    const startMs = parseRotationTime(item.start);
    if (!seenStarts.includes(startMs)) {
      if (seenStarts.length >= maxDistinctStarts) break;
      seenStarts.push(startMs);
    }
    result.push(item);
  }
  return result;
}

export function formatLocalTimeZoneLabel(nowMs: number): string {
  try {
    const parts = new Intl.DateTimeFormat('en-MY', { timeZoneName: 'short' }).formatToParts(new Date(nowMs));
    const tz = parts.find(p => p.type === 'timeZoneName')?.value;
    if (tz) return tz === 'GMT+8' ? 'MYT' : tz;
  } catch {
    // Fallback below
  }
  return 'local time';
}

export interface RawScrapedRaid {
  name?: unknown;
  tier?: unknown;
  canBeShiny?: unknown;
  types?: unknown;
  combatPower?: unknown;
  boostedWeather?: unknown;
  image?: unknown;
}

export interface RawScrapedEvent {
  eventID?: unknown;
  name?: unknown;
  eventType?: unknown;
  heading?: unknown;
  link?: unknown;
  image?: unknown;
  start?: unknown;
  end?: unknown;
  extraData?: unknown;
}

function normalizeBossNameForMatch(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function parseCurrentRaidBosses(rawRaids: unknown): RotationBoss[] {
  if (!Array.isArray(rawRaids)) return [];
  const bosses: RotationBoss[] = [];
  for (const item of rawRaids as RawScrapedRaid[]) {
    if (!item || typeof item !== 'object') continue;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const tier = typeof item.tier === 'string' ? item.tier.trim() : '';
    if (!name || (!/5-star/i.test(tier) && !/mega/i.test(tier))) continue;
    const types = Array.isArray(item.types)
      ? item.types
          .map(t => (t && typeof t === 'object' && typeof (t as { name?: unknown }).name === 'string' ? (t as { name: string }).name.trim().toLowerCase() : ''))
          .filter(Boolean)
      : [];
    const boostedWeather = Array.isArray(item.boostedWeather)
      ? item.boostedWeather
          .map(w => (w && typeof w === 'object' && typeof (w as { name?: unknown }).name === 'string' ? (w as { name: string }).name.trim().toLowerCase() : ''))
          .filter(Boolean)
      : undefined;
    let combatPower: RotationCombatPower | undefined;
    const cp = item.combatPower as { normal?: { min?: unknown; max?: unknown }; boosted?: { min?: unknown; max?: unknown } } | undefined;
    if (
      cp?.normal && typeof cp.normal.min === 'number' && typeof cp.normal.max === 'number'
      && cp?.boosted && typeof cp.boosted.min === 'number' && typeof cp.boosted.max === 'number'
    ) {
      combatPower = {
        normal: { min: cp.normal.min, max: cp.normal.max },
        boosted: { min: cp.boosted.min, max: cp.boosted.max },
      };
    }
    bosses.push({
      name,
      tier,
      image: isSafeHttpUrl(item.image) ? item.image : undefined,
      canBeShiny: Boolean(item.canBeShiny),
      types,
      combatPower,
      boostedWeather: boostedWeather?.length ? boostedWeather : undefined,
    });
  }
  return bosses;
}

export function classifyScrapedEvent(
  event: RawScrapedEvent,
): { category: RotationCategory; subType: RotationSubType } | null {
  const eventType = typeof event.eventType === 'string' ? event.eventType.trim().toLowerCase() : '';
  const name = typeof event.name === 'string' ? event.name.trim() : '';
  if (!name) return null;

  const lowerName = name.toLowerCase();

  if (eventType === 'max-mondays') {
    return { category: 'max-spots', subType: 'max-monday' };
  }
  if (eventType === 'max-battles') {
    return {
      category: 'max-spots',
      subType: lowerName.includes('max battle day') ? 'max-battle-day' : 'max-battle',
    };
  }
  if (eventType === 'event' && /\b(dynamax|gigantamax|eternamax|max battle|power spot)\b/i.test(lowerName)) {
    return { category: 'max-spots', subType: 'max-event' };
  }

  if (eventType === 'raid-day') {
    if (lowerName.includes('mega')) {
      return {
        category: 'mega',
        subType: lowerName.includes('super mega') ? 'super-mega-day' : 'raid-day',
      };
    }
    return { category: 'five-star', subType: 'raid-day' };
  }

  if (eventType === 'raid-hour') {
    return { category: 'five-star', subType: 'raid-hour' };
  }

  if (eventType === 'raid-battles') {
    if (lowerName.includes('mega')) {
      return { category: 'mega', subType: 'mega-rotation' };
    }
    if (lowerName.includes('shadow')) {
      return { category: 'five-star', subType: 'shadow-raid' };
    }
    if (/5[- ]?star|five[- ]?star|primal|elite/i.test(lowerName)) {
      return { category: 'five-star', subType: 'five-star-rotation' };
    }
    return null;
  }

  return null;
}

function matchCurrentBoss(name: string, currentBosses: RotationBoss[]): RotationBoss | undefined {
  const target = normalizeBossNameForMatch(name);
  if (!target) return undefined;
  return currentBosses.find(b => {
    const candidate = normalizeBossNameForMatch(b.name);
    return candidate === target || candidate === `shadow ${target}` || target === `shadow ${candidate}`;
  });
}

export function buildPokemonGoRotations(
  rawEvents: unknown,
  rawRaids: unknown,
): { rotations: PokemonGoRotation[]; currentBosses: RotationBoss[] } {
  const currentBosses = parseCurrentRaidBosses(rawRaids);
  if (!Array.isArray(rawEvents)) {
    return { rotations: [], currentBosses };
  }

  const rotations: PokemonGoRotation[] = [];
  const seenIds = new Set<string>();

  for (const raw of rawEvents as RawScrapedEvent[]) {
    if (!raw || typeof raw !== 'object') continue;
    const classified = classifyScrapedEvent(raw);
    if (!classified) continue;

    const start = typeof raw.start === 'string' ? raw.start.trim() : '';
    const end = typeof raw.end === 'string' ? raw.end.trim() : '';
    const startMs = parseRotationTime(start);
    const endMs = parseRotationTime(end);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) continue;

    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    const id = typeof raw.eventID === 'string' && raw.eventID.trim()
      ? raw.eventID.trim()
      : `${classified.category}-${start}-${normalizeBossNameForMatch(name)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const extra = raw.extraData && typeof raw.extraData === 'object'
      ? (raw.extraData as { raidbattles?: { bosses?: unknown; shinies?: unknown } }).raidbattles
      : undefined;

    const bossMap = new Map<string, RotationBoss>();

    const addBoss = (boss: RotationBoss) => {
      const key = normalizeBossNameForMatch(boss.name);
      if (!key) return;
      const existing = bossMap.get(key);
      if (!existing) {
        bossMap.set(key, boss);
      } else {
        bossMap.set(key, {
          ...existing,
          image: existing.image ?? boss.image,
          canBeShiny: existing.canBeShiny || boss.canBeShiny,
          types: existing.types.length ? existing.types : boss.types,
          combatPower: existing.combatPower ?? boss.combatPower,
          boostedWeather: existing.boostedWeather ?? boss.boostedWeather,
          tier: existing.tier ?? boss.tier,
        });
      }
    };

    if (Array.isArray(extra?.bosses)) {
      for (const item of extra.bosses) {
        if (!item || typeof item !== 'object') continue;
        const bossName = typeof (item as { name?: unknown }).name === 'string' ? (item as { name: string }).name.trim() : '';
        if (!bossName) continue;
        const enriched = matchCurrentBoss(bossName, currentBosses);
        addBoss({
          name: enriched?.name ?? bossName,
          image: isSafeHttpUrl((item as { image?: unknown }).image) ? (item as { image: string }).image : enriched?.image,
          canBeShiny: Boolean((item as { canBeShiny?: unknown }).canBeShiny) || Boolean(enriched?.canBeShiny),
          types: enriched?.types ?? [],
          combatPower: enriched?.combatPower,
          boostedWeather: enriched?.boostedWeather,
          tier: enriched?.tier,
        });
      }
    }

    // Some 5-Star events (like Cresselia & Darkrai) list bosses in shinies[] while bosses[] is empty.
    if (bossMap.size === 0 && Array.isArray(extra?.shinies)) {
      for (const item of extra.shinies) {
        if (!item || typeof item !== 'object') continue;
        const bossName = typeof (item as { name?: unknown }).name === 'string' ? (item as { name: string }).name.trim() : '';
        if (!bossName) continue;
        const enriched = matchCurrentBoss(bossName, currentBosses);
        addBoss({
          name: enriched?.name ?? bossName,
          image: enriched?.image ?? (isSafeHttpUrl((item as { image?: unknown }).image) ? (item as { image: string }).image : undefined),
          canBeShiny: true,
          types: enriched?.types ?? [],
          combatPower: enriched?.combatPower,
          boostedWeather: enriched?.boostedWeather,
          tier: enriched?.tier,
        });
      }
    }

    // Fallback: match current active bosses from raids.json mentioned in the event name.
    if (bossMap.size === 0 && classified.category !== 'max-spots') {
      const normalizedTitle = normalizeBossNameForMatch(name);
      for (const boss of currentBosses) {
        const isMegaTier = /mega/i.test(boss.tier ?? '');
        if ((classified.category === 'mega') !== isMegaTier) continue;
        const normalizedBoss = normalizeBossNameForMatch(boss.name);
        if (normalizedBoss && normalizedTitle.includes(normalizedBoss)) {
          addBoss(boss);
        }
      }
    }

    const bosses = [...bossMap.values()];
    const canBeShiny = bosses.some(b => b.canBeShiny) || (Array.isArray(extra?.shinies) && extra.shinies.length > 0);
    const link = isSafeHttpUrl(raw.link) ? raw.link : POKEMON_GO_LEEKDUCK_EVENTS_URL;

    rotations.push({
      id,
      name,
      shortName: shortenRotationName(name),
      category: classified.category,
      subType: classified.subType,
      start,
      end,
      isUtc: /(?:Z|[+-]\d{2}:\d{2})$/i.test(start),
      image: isSafeHttpUrl(raw.image) ? raw.image : undefined,
      link,
      bosses,
      canBeShiny,
    });
  }

  rotations.sort((a, b) => parseRotationTime(a.start) - parseRotationTime(b.start) || a.name.localeCompare(b.name));
  return { rotations, currentBosses };
}

export function isValidPokemonGoRotationsSnapshot(value: unknown): value is PokemonGoRotationsSnapshot {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PokemonGoRotationsSnapshot>;
  if (candidate.version !== 1) return false;
  if (typeof candidate.fetchedAt !== 'string' || Number.isNaN(Date.parse(candidate.fetchedAt))) return false;
  if (!Array.isArray(candidate.rotations) || !Array.isArray(candidate.currentBosses)) return false;
  return candidate.rotations.every(item =>
    item && typeof item === 'object'
    && typeof item.id === 'string'
    && typeof item.name === 'string'
    && typeof item.start === 'string'
    && typeof item.end === 'string'
    && (item.category === 'five-star' || item.category === 'mega' || item.category === 'max-spots')
  );
}

export function getTimelineWindow(
  nowMs: number,
  range: TimelineRange,
  rotations: PokemonGoRotation[],
): { startMs: number; endMs: number; days: TimelineDay[] } {
  const nowDate = new Date(nowMs);
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  // Start from yesterday (1 day back) so active rotations have immediate context without cluttering with past days.
  const daysBack = 1;
  const startMs = todayStart - daysBack * DAY_MS;

  let totalDays = range === '2w' ? 14 : 30;
  if (range === 'all') {
    let maxEnd = todayStart + 14 * DAY_MS;
    for (const rot of rotations) {
      const endMs = parseRotationTime(rot.end);
      if (!Number.isNaN(endMs) && endMs > maxEnd) maxEnd = endMs;
    }
    const spanDays = Math.ceil((maxEnd - startMs) / DAY_MS) + 1;
    totalDays = Math.min(90, Math.max(14, spanDays));
  }

  const endMs = startMs + totalDays * DAY_MS;
  const weekdayFmt = new Intl.DateTimeFormat('en-MY', { weekday: 'short' });
  const monthFmt = new Intl.DateTimeFormat('en-MY', { month: 'short' });

  const days: TimelineDay[] = [];
  for (let i = 0; i < totalDays; i++) {
    const dayStartMs = startMs + i * DAY_MS;
    const dayEndMs = dayStartMs + DAY_MS;
    const d = new Date(dayStartMs);
    const dow = d.getDay();
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days.push({
      key,
      startMs: dayStartMs,
      endMs: dayEndMs,
      isToday: dayStartMs === todayStart,
      isPast: dayEndMs <= todayStart,
      isWeekend: dow === 0 || dow === 6,
      weekday: weekdayFmt.format(d),
      dayNum: String(d.getDate()),
      monthShort: monthFmt.format(d),
      overlapCount: 0,
    });
  }

  for (const day of days) {
    let count = 0;
    for (const rot of rotations) {
      const rStart = parseRotationTime(rot.start);
      const rEnd = parseRotationTime(rot.end);
      if (rStart < day.endMs && rEnd > day.startMs) count++;
    }
    day.overlapCount = count;
  }

  return { startMs, endMs, days };
}

export function getPeakUpcomingOverlap(days: TimelineDay[]): { count: number; day: TimelineDay } | null {
  let bestCount = 0;
  let bestDay: TimelineDay | undefined;
  for (const day of days) {
    if (day.isPast) continue;
    if (day.overlapCount > bestCount) {
      bestCount = day.overlapCount;
      bestDay = day;
    }
  }
  return bestCount >= 2 && bestDay ? { count: bestCount, day: bestDay } : null;
}

export function packTimelineRows(
  rotations: PokemonGoRotation[],
  windowStartMs: number,
  windowEndMs: number,
): { bars: PackedRotationBar[]; rowCount: number } {
  const spanMs = Math.max(1, windowEndMs - windowStartMs);
  const items = rotations
    .map(rotation => {
      const startMs = parseRotationTime(rotation.start);
      const endMs = parseRotationTime(rotation.end);
      return { rotation, startMs, endMs };
    })
    .filter(item => !Number.isNaN(item.startMs) && !Number.isNaN(item.endMs) && item.endMs > windowStartMs && item.startMs < windowEndMs)
    .sort((a, b) => a.startMs - b.startMs || (b.endMs - b.startMs) - (a.endMs - a.startMs) || a.rotation.name.localeCompare(b.rotation.name));

  // Reserve a small collision footprint for short (<24h) diamond markers so adjacent markers never collide.
  const shortFootprintMs = Math.max(HOUR_MS * 10, spanMs * 0.045);
  const rowEnds: number[] = [];
  const bars: PackedRotationBar[] = [];

  for (const item of items) {
    const isShort = item.endMs - item.startMs < DAY_MS;
    const visibleStart = Math.max(item.startMs, windowStartMs);
    const visibleEnd = Math.min(item.endMs, windowEndMs);
    const effectiveVisualEnd = isShort
      ? Math.min(windowEndMs, Math.max(visibleEnd, visibleStart + shortFootprintMs))
      : visibleEnd;

    let assignedRow = -1;
    for (let r = 0; r < rowEnds.length; r++) {
      if (rowEnds[r] <= visibleStart) {
        assignedRow = r;
        rowEnds[r] = effectiveVisualEnd;
        break;
      }
    }
    if (assignedRow === -1) {
      assignedRow = rowEnds.length;
      rowEnds.push(effectiveVisualEnd);
    }

    const leftPct = ((visibleStart - windowStartMs) / spanMs) * 100;
    const rawWidthPct = ((visibleEnd - visibleStart) / spanMs) * 100;
    const widthPct = Math.min(100 - leftPct, Math.max(rawWidthPct, 0.5));
    const midMs = (visibleStart + visibleEnd) / 2;
    const markerPct = Math.min(98.5, Math.max(1.5, ((midMs - windowStartMs) / spanMs) * 100));

    bars.push({
      rotation: item.rotation,
      startMs: item.startMs,
      endMs: item.endMs,
      leftPct,
      widthPct,
      markerPct,
      isShort,
      clippedLeft: item.startMs < windowStartMs,
      clippedRight: item.endMs > windowEndMs,
      row: assignedRow,
    });
  }

  return { bars, rowCount: Math.max(1, rowEnds.length) };
}

const STATUS_SORT_ORDER: Record<RotationStatus, number> = {
  active: 0,
  upcoming: 1,
  ended: 2,
};

export function findOverlappingRotations(
  target: PokemonGoRotation,
  allRotations: PokemonGoRotation[],
  nowMs?: number,
): PokemonGoRotation[] {
  const tStart = parseRotationTime(target.start);
  const tEnd = parseRotationTime(target.end);
  if (Number.isNaN(tStart) || Number.isNaN(tEnd)) return [];
  return allRotations
    .filter(other => {
      if (other.id === target.id) return false;
      const oStart = parseRotationTime(other.start);
      const oEnd = parseRotationTime(other.end);
      return !Number.isNaN(oStart) && !Number.isNaN(oEnd) && oStart < tEnd && oEnd > tStart;
    })
    .sort((a, b) => {
      if (nowMs !== undefined) {
        const orderDiff = STATUS_SORT_ORDER[getRotationStatus(a, nowMs)] - STATUS_SORT_ORDER[getRotationStatus(b, nowMs)];
        if (orderDiff !== 0) return orderDiff;
      }
      return parseRotationTime(a.start) - parseRotationTime(b.start);
    });
}
