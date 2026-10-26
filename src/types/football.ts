export interface FootballTeam {
  id?: string;
  name: string;
  logo?: string;
  score?: string;
  penalties?: string;
}

export interface FootballClub {
  id: string;
  name: string;
  logo?: string;
  competitions: string[];
}

export interface FootballTeamDirectory {
  source: 'ESPN';
  fetchedAt: string;
  stale: boolean;
  unavailableCompetitions: string[];
  teams: FootballClub[];
}

export interface FootballMatch {
  id: string;
  competition: string;
  date: string;
  timeConfirmed: boolean;
  home: FootballTeam;
  away: FootballTeam;
  state: 'pre' | 'in' | 'post' | 'other';
  status: string;
  /** Explicit provider state/completion fields and required scores passed validation. */
  verification?: 'reported' | 'unverified';
  clock?: string;
  stage?: string;
  venue?: string;
  note?: string;
  link?: string;
}

export interface FootballCompetitionData {
  id: string;
  logo?: string;
  edition?: string;
  stage?: string;
  fetchedAt?: string;
  validation?: 'passed' | 'failed';
  attemptedAt?: string;
  lastAttempt?: 'success' | 'failed';
  retryAt?: string;
  /** HTTP response time, not a provider match-update timestamp. */
  providerResponseAt?: string;
  cached: boolean;
  stale: boolean;
  error?: string;
  matches: FootballMatch[];
}

export interface FootballSnapshot {
  source: 'ESPN';
  checkedAt: string;
  refreshAttemptAt?: string;
  refreshError?: string;
  refreshRetryAt?: string;
  windowStart: string;
  windowEnd: string;
  competitions: FootballCompetitionData[];
}
