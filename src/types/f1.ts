export type F1ResourceTab = 'drivers' | 'teams' | 'calendar';
export type F1Tab = F1ResourceTab | 'result' | 'dashboard';
export interface F1Standing { id: string; position: string; name: string; familyName?: string; team: string; teamId?: string; nationality: string; points: number; wins: number | null }
export interface F1RaceWinner { id?: string; name: string; team: string; source: string; laps?: number; time?: string }
export interface F1Race { round: string; name: string; circuit: string; circuitId?: string; country: string; date: string; time?: string; session?: { start: string; end: string; cancelled: boolean }; winner?: F1RaceWinner; kind?: 'sprint'; sprintSchedule?: { date: string; time?: string }; sprint?: { date: string; time?: string; winner: F1RaceWinner } }
export interface F1Data { season: string; round?: string; standings: F1Standing[]; races: F1Race[]; source?: string; raceName?: string; circuit?: string; resultDate?: string; warning?: string }
export interface F1Resource { data: F1Data; fetchedAt: string; saved: boolean; error?: string }
