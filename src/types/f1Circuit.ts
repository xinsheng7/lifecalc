export interface F1CircuitWinner {
  season: string;
  round: string;
  date: string;
  race: string;
  driver: { id: string; name: string };
  team?: { id: string; name: string };
}
export interface F1CircuitHistory {
  circuitId: string;
  winners: F1CircuitWinner[];
  fetchedAt: string;
  source: 'Jolpica';
}
