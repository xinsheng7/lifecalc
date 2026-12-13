export type RotationCategory = 'five-star' | 'mega' | 'max-spots';

export type RotationSubType =
  | 'five-star-rotation'
  | 'shadow-raid'
  | 'raid-hour'
  | 'raid-day'
  | 'mega-rotation'
  | 'super-mega-day'
  | 'max-monday'
  | 'max-battle-day'
  | 'max-battle'
  | 'max-event';

export type RotationStatus = 'active' | 'upcoming' | 'ended';
export type TimelineRange = '2w' | '30d' | 'all';

export interface RotationCombatPower {
  normal: { min: number; max: number };
  boosted: { min: number; max: number };
}

export interface RotationBoss {
  name: string;
  image?: string;
  canBeShiny: boolean;
  types: string[];
  combatPower?: RotationCombatPower;
  boostedWeather?: string[];
  tier?: string;
}

export interface PokemonGoRotation {
  id: string;
  name: string;
  shortName: string;
  category: RotationCategory;
  subType: RotationSubType;
  start: string;
  end: string;
  isUtc: boolean;
  image?: string;
  link: string;
  bosses: RotationBoss[];
  canBeShiny: boolean;
}

export interface PokemonGoRotationsSnapshot {
  version: 1;
  fetchedAt: string;
  cached: boolean;
  warning?: string;
  sourceUrl: string;
  raidsSourceUrl: string;
  rotations: PokemonGoRotation[];
  currentBosses: RotationBoss[];
}

export interface TimelineDay {
  key: string;
  startMs: number;
  endMs: number;
  isToday: boolean;
  isPast: boolean;
  isWeekend: boolean;
  weekday: string;
  dayNum: string;
  monthShort: string;
  overlapCount: number;
}

export interface PackedRotationBar {
  rotation: PokemonGoRotation;
  startMs: number;
  endMs: number;
  leftPct: number;
  widthPct: number;
  markerPct: number;
  isShort: boolean;
  clippedLeft: boolean;
  clippedRight: boolean;
  row: number;
}
