export type NbaLeaderStat = 'points' | 'rebounds' | 'assists';
export type NbaSeasonType = 'preseason' | 'regular' | 'playoffs' | 'unknown';
export interface NbaSeasonInfo { name: string; start: string; end: string; }
export interface NbaPeriodScore { period: number; score: number; }
export interface NbaTeamStats { fieldGoalPct?: number; threePointPct?: number; rebounds?: number; turnovers?: number; }

export interface NbaPlayerLeader {
  id: string;
  name: string;
  value: number;
}

export type NbaTeamLeaders = Record<NbaLeaderStat, NbaPlayerLeader[]>;

export interface NbaTeam {
  id: string;
  name: string;
  abbreviation: string;
  logo?: string;
  score?: number;
  winner?: boolean;
  record?: string;
  leaders?: NbaTeamLeaders;
  periods?: NbaPeriodScore[];
  statistics?: NbaTeamStats;
}

export interface NbaGame {
  id: string;
  date: string;
  timeConfirmed: boolean;
  home: NbaTeam;
  away: NbaTeam;
  state: 'pre' | 'in' | 'post' | 'off';
  status: string;
  statusCode: string;
  venue?: string;
  season?: string;
  seasonType?: NbaSeasonType;
  nbaCup?: string;
  url?: string;
}

export interface NbaSnapshot {
  teamCoverage?: 'league';
  version: 1;
  source: 'ESPN';
  fetchedAt: string;
  refreshAt: string;
  windowStart: string;
  windowEnd: string;
  games: NbaGame[];
  cached: boolean;
  warning?: string;
  seasonInfo?: NbaSeasonInfo;
  currentPhase?: NbaSeasonType;
  coverage?: '30' | 'season';
}
