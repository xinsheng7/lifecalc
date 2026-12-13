export interface FootballPlayerIdentity { id: string; name: string }
export interface FootballPlayerMatch {
  id: string;
  date: string;
  opponent: string;
  competition?: string;
  result?: 'Won' | 'Drew' | 'Lost';
  score?: string;
  goals?: number;
  assists?: number;
  yellowCards?: number;
}
export interface FootballPlayer extends FootballPlayerIdentity {
  photo?: string;
  team?: { id?: string; name: string; logo?: string };
  position?: 'Forward' | 'Midfielder' | 'Defender' | 'Goalkeeper';
  season?: string;
  league?: string;
  goals?: number;
  assists?: number;
  appearances?: number;
  minutesPlayed?: number;
  totalShots?: number;
  shotsOnTarget?: number;
  yellowCards?: number;
  yellowCardMatches?: {id:string;date:string;opponent:string;yellowCards:number}[];
  yellowCardHistoryComplete?:boolean;
  availability?: 'Injured' | 'Suspended';
  matches?: FootballPlayerMatch[];
  link?: string;
  fetchedAt: string;
  cached?: boolean;
  error?: string;
}
export interface FootballPlayersSnapshot { source: 'ESPN'; players: FootballPlayer[]; unavailable: string[] }
