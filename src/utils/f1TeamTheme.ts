import type { CSSProperties } from 'react';

const TEAM_IDS: Record<string, string> = {
  mercedes: 'mercedes', ferrari: 'ferrari', mclaren: 'mclaren', redbull: 'red_bull', redbullracing: 'red_bull',
  rb: 'rb', rbf1team: 'rb', racingbulls: 'rb', alpine: 'alpine', alpinef1team: 'alpine', haas: 'haas',
  haasf1team: 'haas', audi: 'audi', cadillac: 'cadillac', cadillacf1team: 'cadillac', williams: 'williams', astonmartin: 'aston_martin',
};
const COLORS: Record<string, string> = {
  mercedes: '#27dfbd', ferrari: '#ff626c', mclaren: '#ff9d39', red_bull: '#719dff', rb: '#91b6ff',
  alpine: '#ff9cd7', haas: '#dce6e2', audi: '#ff454f', cadillac: '#aeb7c5', williams: '#659dff', aston_martin: '#57d5b6',
  sauber: '#52d967', alfa: '#b95a79', alphatauri: '#8da5cc', renault: '#f1d44b', racing_point: '#f4a4d4',
};
export function resolveF1TeamId(name: string) { return TEAM_IDS[name.toLowerCase().replace(/[^a-z0-9]/g, '')]; }
export function f1TeamStyle(name?: string, id?: string): CSSProperties {
  const teamId = id && COLORS[id] ? id : resolveF1TeamId(name ?? '') ?? resolveF1TeamId(id ?? '');
  return { '--f1-team-accent': COLORS[teamId ?? ''] ?? '#91a2b5' } as CSSProperties;
}
