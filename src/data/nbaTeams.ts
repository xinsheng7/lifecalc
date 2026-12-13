// ESPN NBA directory IDs, checked against the provider's teams endpoint.
export const NBA_FAVORITE_TEAM_ID = '20';

export const NBA_TEAMS = [
  { id: '20', name: 'Philadelphia 76ers', shortName: '76ers', abbreviation: 'PHI' },
  { id: '13', name: 'Los Angeles Lakers', shortName: 'Lakers', abbreviation: 'LAL' },
  { id: '25', name: 'Oklahoma City Thunder', shortName: 'Thunder', abbreviation: 'OKC' },
  { id: '24', name: 'San Antonio Spurs', shortName: 'Spurs', abbreviation: 'SA' },
  { id: '16', name: 'Minnesota Timberwolves', shortName: 'Wolves', abbreviation: 'MIN' },
  { id: '9', name: 'Golden State Warriors', shortName: 'Warriors', abbreviation: 'GS' },
  { id: '10', name: 'Houston Rockets', shortName: 'Rockets', abbreviation: 'HOU' },
] as const;
