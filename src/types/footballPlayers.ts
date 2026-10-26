export interface FootballPlayerIdentity { id: string; name: string }
export interface FootballPlayerMatch {
  id: string;
  date: string;
  opponent: string;
  result?: 'Won' | 'Drew' | 'Lost';
  score?: string;
  goals?: number;
  assists?: number;
}
export interface FootballPlayer extends FootballPlayerIdentity {
  photo?: string;
  team?: { name: string; logo?: string };
  position?: 'Forward' | 'Midfielder' | 'Defender' | 'Goalkeeper';
  season?: string;
  league?: string;
  goals?: number;
  assists?: number;
  availability?: 'Injured' | 'Suspended';
  matches?: FootballPlayerMatch[];
  link?: string;
  fetchedAt: string;
  cached?: boolean;
  error?: string;
}
export interface FootballPlayersSnapshot { source: 'ESPN'; players: FootballPlayer[]; unavailable: string[] }
