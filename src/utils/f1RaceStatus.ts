import type { F1Race, F1Resource } from '@/src/types/f1';

export function raceStartTime(race: F1Race): number {
  return Date.parse(race.session?.start ?? `${race.date}T${race.time ?? '23:59:59Z'}`);
}

// Starting a race is not completing it. Keep the latest started Grand Prix
// featured until its result is published, even when session metadata is missing.
export function selectFeaturedRace(races: F1Race[], now: number): F1Race | undefined {
  const scheduled = races.filter(race => !race.session?.cancelled && race.kind !== 'sprint')
    .map(race => ({ race, start: raceStartTime(race) })).filter(({ start }) => Number.isFinite(start))
    .sort((a, b) => a.start - b.start);
  const latestStarted = scheduled.filter(({ start }) => start <= now).at(-1)?.race;
  if (latestStarted && !latestStarted.winner) return latestStarted;
  return scheduled.find(({ race, start }) => start > now && !race.winner)?.race;
}

// A timetable identifies the scheduled window; it cannot confirm track activity.
export function isRaceInSession(race: F1Race, now: number, resource?: F1Resource, error?: string): boolean {
  const session = race.session;
  if (!session || session.cancelled || race.winner || !resource || error || resource.error) return false;
  const age = now - Date.parse(resource.fetchedAt);
  const start = Date.parse(session.start), end = Date.parse(session.end);
  return age >= 0 && age <= 120_000 && Number.isFinite(start) && Number.isFinite(end)
    && end > start && end - start <= 6 * 60 * 60_000 && start <= now && now < end;
}
