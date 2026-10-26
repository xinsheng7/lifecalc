import type { FootballStanding, FootballStandingsSnapshot } from '../types/footballStandings';

export function visibleFootballStandings(rows: FootballStanding[], favorites: ReadonlySet<string>, full: boolean) {
  if (full) return rows;
  const indexes = new Set(rows.slice(0, 6).map((_, index) => index));
  rows.forEach((row, index) => {
    if (favorites.has(row.team.id)) for (const neighbor of [index - 1, index, index + 1]) if (neighbor >= 0 && neighbor < rows.length) indexes.add(neighbor);
  });
  return rows.filter((_, index) => indexes.has(index));
}
export function footballTableLegend(rows: FootballStanding[]) {
  const groups: { zone: NonNullable<FootballStanding['zone']>; label: string; start: number; end: number }[] = [];
  rows.forEach(row => {
    if (!row.zone || !row.zoneLabel) return;
    const last = groups.at(-1);
    if (last?.zone === row.zone && last.end === row.position - 1) last.end = row.position;
    else groups.push({ zone: row.zone, label: row.zoneLabel, start: row.position, end: row.position });
  });
  return groups.map(group => ({ ...group, text: `${group.start === group.end ? group.start : `${group.start}–${group.end}`}: ${group.label}` }));
}
export function isFootballTable(value: unknown, competition: string): value is FootballStandingsSnapshot {
  if (!value || typeof value !== 'object') return false;
  const table = value as FootballStandingsSnapshot;
  return table.source === 'ESPN' && table.competition === competition && typeof table.fetchedAt === 'string' && Number.isFinite(Date.parse(table.fetchedAt))
    && typeof table.season === 'string' && typeof table.knockoutStarted === 'boolean' && Array.isArray(table.matches) && Array.isArray(table.rounds)
    && table.rounds.every(round => typeof round.id === 'string' && typeof round.name === 'string' && Array.isArray(round.ties) && round.ties.every(tie => typeof tie.id === 'string' && typeof tie.label === 'string' && Array.isArray(tie.teams) && tie.teams.length === 2 && tie.teams.every(team => typeof team.shortName === 'string' && (!team.team || typeof team.team.id === 'string' && typeof team.team.name === 'string'))))
    && Array.isArray(table.rows) && table.rows.length <= 100 && new Set(table.rows.map(row => row?.team?.id)).size === table.rows.length
    && table.rows.every((row, index) => row?.team && typeof row.team.id === 'string' && typeof row.team.name === 'string' && typeof row.shortName === 'string'
      && row.position === index + 1 && [row.played, row.won, row.drawn, row.lost, row.goalDifference, row.points].every(Number.isSafeInteger)
      && row.played === row.won + row.drawn + row.lost && Array.isArray(row.form) && row.form.length <= 5 && row.form.every(form => ['W', 'D', 'L'].includes(form)));
}
