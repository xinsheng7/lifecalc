import type { FootballCompetitionData, FootballMatch } from '../types/football.ts';

// One policy for the proxy and UI. Refresh before data expires; failures do not
// change these deadlines. Completed scores age independently of live schedules.
export function footballIntervals(matches: FootballMatch[], now: number) {
  if (matches.some(match => match.state === 'in' || (match.state === 'pre' && Date.parse(match.date) <= now + 3600_000))) return { refresh: 60_000, fresh: 90_000 };
  if (matches.some(match => match.state !== 'post')) return { refresh: 300_000, fresh: 900_000 };
  return matches.length ? { refresh: 1800_000, fresh: 21600_000 } : { refresh: 900_000, fresh: 3600_000 };
}

export function footballDataTime(data: FootballCompetitionData) {
  const fetched = Date.parse(data.fetchedAt ?? '');
  const provider = Date.parse(data.providerResponseAt ?? '');
  return Number.isFinite(provider) ? Math.min(fetched, provider) : fetched;
}

export function footballExpired(data: FootballCompetitionData, now: number, match?: FootballMatch) {
  const time = footballDataTime(data);
  return !Number.isFinite(time) || time > now + 60_000 || now - time >= footballIntervals(match ? [match] : data.matches, now).fresh;
}

export function footballStatusUnverified(match: FootballMatch, now: number) {
  return match.verification !== 'reported' || (match.state === 'pre' && Date.parse(match.date) < now);
}
