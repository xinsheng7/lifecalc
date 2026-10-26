import type { FootballClub, FootballMatch } from './football';

export type FootballForm = 'W' | 'D' | 'L';
export type FootballZone = 'champions' | 'europa' | 'conference' | 'relegation' | 'playoffs' | 'eliminated';
export interface FootballStanding {
  team: FootballClub;
  shortName: string;
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalDifference: number;
  points: number;
  form: FootballForm[];
  zone?: FootballZone;
  zoneLabel?: string;
}
export interface FootballKnockoutTie {
  id: string;
  teams: { team?: FootballClub; shortName: string; score?: string; winner?: boolean }[];
  label: string;
}
export interface FootballKnockoutRound {
  id: string;
  name: string;
  ties: FootballKnockoutTie[];
}
export interface FootballStandingsSnapshot {
  source: 'ESPN';
  competition: string;
  fetchedAt: string;
  season: string;
  rows: FootballStanding[];
  matches: FootballMatch[];
  rounds: FootballKnockoutRound[];
  knockoutStarted: boolean;
  currentRound?: string;
  knockoutMonth?: string;
  supplementaryUnavailable?: boolean;
  cached?: boolean;
  error?: string;
}
