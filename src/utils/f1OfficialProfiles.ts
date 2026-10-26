import { resolveF1TeamId } from './f1TeamTheme';

// Slugs verified against the official F1 driver and team directories.
const DRIVERS: Record<string, string> = {
  russell: 'george-russell', antonelli: 'kimi-antonelli', leclerc: 'charles-leclerc',
  hamilton: 'lewis-hamilton', norris: 'lando-norris', piastri: 'oscar-piastri',
  max_verstappen: 'max-verstappen', hadjar: 'isack-hadjar', lawson: 'liam-lawson',
  arvid_lindblad: 'arvid-lindblad', gasly: 'pierre-gasly', colapinto: 'franco-colapinto',
  ocon: 'esteban-ocon', bearman: 'oliver-bearman', hulkenberg: 'nico-hulkenberg',
  bortoleto: 'gabriel-bortoleto', sainz: 'carlos-sainz', albon: 'alexander-albon',
  alonso: 'fernando-alonso', stroll: 'lance-stroll', perez: 'sergio-perez', bottas: 'valtteri-bottas',
};
const TEAMS: Record<string, string> = {
  mercedes: 'mercedes', ferrari: 'ferrari', mclaren: 'mclaren', red_bull: 'red-bull-racing',
  rb: 'racing-bulls', alpine: 'alpine', haas: 'haas', audi: 'audi', williams: 'williams',
  aston_martin: 'aston-martin', cadillac: 'cadillac',
};
const normalize = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const DRIVER_NAMES = Object.fromEntries(Object.values(DRIVERS).map(slug => [normalize(slug), slug]));
DRIVER_NAMES.andreakimiantonelli = 'kimi-antonelli';
DRIVER_NAMES.alexalbon = 'alexander-albon';

export function officialDriverUrl(name: string, id?: string) {
  const slug = (id ? DRIVERS[id] : undefined) ?? DRIVER_NAMES[normalize(name)];
  return `https://www.formula1.com/en/drivers${slug ? `/${slug}` : ''}`;
}
export function officialTeamUrl(name: string, id?: string) {
  const slug = (id ? TEAMS[id] ?? TEAMS[resolveF1TeamId(id) ?? ''] : undefined) ?? TEAMS[resolveF1TeamId(name) ?? ''];
  return `https://www.formula1.com/en/teams${slug ? `/${slug}` : ''}`;
}
