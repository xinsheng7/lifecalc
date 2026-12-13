export type NbaStandingsView = 'league' | 'conference' | 'division' | 'cup';
export type NbaStandingsStat = 'wins' | 'losses' | 'winpercent' | 'gamesbehind' | 'home' | 'road' | 'vsdiv' | 'vsconf' | 'avgpointsfor' | 'avgpointsagainst' | 'differential' | 'streak' | 'lasttengames' | 'pointsfor' | 'pointsagainst' | 'pointdifferential';

export interface NbaStandingRow {
  team: { id: string; name: string; abbreviation: string; logo?: string };
  stats: Partial<Record<NbaStandingsStat, string>>;
}
export interface NbaStandingsGroup { name: string; conference?: string; rows: NbaStandingRow[]; }
export interface NbaStandingsSnapshot {
  version: 1;
  source: 'ESPN';
  view: NbaStandingsView;
  season: string;
  seasonYear: number;
  fetchedAt: string;
  refreshAt: string;
  groups: NbaStandingsGroup[];
  cached: boolean;
  warning?: string;
}
