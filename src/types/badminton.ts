export const BADMINTON_LEVELS = ['Super 1000', 'Super 750', 'Super 500', 'Super 300', 'World Tour Finals', 'World Championships', 'World Team Championships'] as const;
export type BadmintonLevel = typeof BADMINTON_LEVELS[number];

export interface BadmintonTournament {
  id: string;
  name: string;
  level: BadmintonLevel;
  startDate: string;
  endDate: string;
  location: string;
  url: string;
  sourceUrl: string;
  verifiedAt: string;
}

export interface BadmintonSnapshot {
  version: 1;
  fetchedAt: string;
  windowStart: string;
  windowEnd: string;
  tournaments: BadmintonTournament[];
  cached: boolean;
  warning?: string;
}
