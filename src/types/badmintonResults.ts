export const BADMINTON_DISCIPLINES = { MS: 'Men’s singles', WS: 'Women’s singles', MD: 'Men’s doubles', WD: 'Women’s doubles', XD: 'Mixed doubles' } as const;
export type BadmintonDiscipline = keyof typeof BADMINTON_DISCIPLINES;
export interface BadmintonMatch {
  id: string;
  date: string;
  court: string;
  discipline: BadmintonDiscipline;
  round: string;
  sides: [{ names: string[]; country: string }, { names: string[]; country: string }];
  games: [number, number][];
  status: 'completed' | 'retired' | 'walkover' | 'scheduled';
  winner?: 0 | 1;
  order?: number;
  scheduledTime?: {
    local: string;
    utcOffsetMinutes?: number;
    kind: 'starts' | 'followed-by' | 'not-before' | 'estimated';
  };
}
export interface BadmintonResultsSnapshot {
  version: 1;
  tournamentId: string;
  source: 'Badminton World Tour';
  sourceUrl: string;
  sourceUpdatedAt: string;
  fetchedAt: string;
  cached: boolean;
  warning?: string;
  matches: BadmintonMatch[];
}
