import type { FootballCompetitionData, FootballMatch, FootballSnapshot } from '../types/football';
import { FOOTBALL_COMPETITIONS } from '../data/footballCompetitions';
import { footballDataTime, footballExpired, footballStatusUnverified } from './footballPolicy';

export const FOOTBALL_CACHE_KEY = 'lifecalc.football.v1';
// Intl formatter construction is expensive. Reuse these across sorting, filtering and rendering.
const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' });
const shortWeekdayDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kuala_Lumpur', weekday: 'short', day: 'numeric', month: 'short',
});
const dateOnlyFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kuala_Lumpur', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
});
const timeFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: 'numeric', minute: '2-digit', hour12: true });
const hourFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: 'numeric', hourCycle: 'h23' });
export const mytDay = (value: string | number | Date) => dayFormatter.format(new Date(value));
export const footballTime = (value: string) => timeFormatter.format(new Date(value)).replace(/^0/, '');
export const footballDate = (value: string, time = true) => `${dateOnlyFormatter.format(new Date(value))}${time ? `, ${footballTime(value)}` : ''}`;
export const footballCalendarDate = (value: string, now?: number) => (
  now !== undefined && mytDay(value).slice(0, 4) === mytDay(now).slice(0, 4)
    ? shortWeekdayDateFormatter
    : dateOnlyFormatter
).format(new Date(value));

/** Weekday + date (year omitted within the same MYT year) and local Malaysia time. */
export function footballFriendlyDate(value: string, now: number, time = true) {
  return `${footballCalendarDate(value, now)}${time ? `, ${footballTime(value)}` : ''}`;
}

export function footballLateNight(match: FootballMatch) {
  const hour = Number(hourFormatter.format(new Date(match.date)));
  return match.timeConfirmed && hour < 6;
}

export function footballStartsIn(match: FootballMatch, now: number) {
  if (match.state !== 'pre' || !match.timeConfirmed || Date.parse(match.date) <= now) return undefined;
  const seconds = Math.ceil((Date.parse(match.date) - now) / 1000);
  if (seconds <= 600) return `${Math.floor(seconds / 60)} m ${seconds % 60} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} m`;
  const totalHours = Math.floor(seconds / 3600);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return `${days} d ${hours} h`;
}

export function footballResult(match: FootballMatch, favoriteTeamIds: ReadonlySet<string> = new Set()) {
  if (match.state !== 'post' || match.home.score === undefined || match.away.score === undefined) return undefined;
  let difference = Number(match.home.score) - Number(match.away.score);
  if (!difference && match.home.penalties !== undefined && match.away.penalties !== undefined) {
    difference = Number(match.home.penalties) - Number(match.away.penalties);
  }
  const winner: 'home' | 'away' | 'draw' = difference > 0 ? 'home' : difference < 0 ? 'away' : 'draw';
  const favorite = favoriteTeamIds.has(match.home.id ?? '') ? 'home' : favoriteTeamIds.has(match.away.id ?? '') ? 'away' : undefined;
  return { winner, tag: winner === 'draw' ? 'Draw' : favorite ? winner === favorite ? 'Won' : 'Lost' : undefined,
    favoriteName: favorite ? match[favorite].name : undefined };
}

export function footballResultSummary(match: FootballMatch) {
  const result = footballResult(match);
  if (!result) return undefined;
  if (result.winner === 'draw') return `Draw ${match.home.score}–${match.away.score}`;
  const winner = match[result.winner];
  const loser = match[result.winner === 'home' ? 'away' : 'home'];
  return Number(match.home.score) === Number(match.away.score)
    ? `${winner.name} won on penalties`
    : `${winner.name} won ${winner.score}–${loser.score}`;
}

export function footballIsStale(data: FootballCompetitionData | undefined, now: number) {
  return !data || !data.fetchedAt || data.validation !== 'passed' || data.stale || footballExpired(data, now);
}

export function footballMatchIsStale(data: FootballCompetitionData | undefined, now: number, match: FootballMatch) {
  return !data || !data.fetchedAt || data.validation !== 'passed' || data.stale || footballExpired(data, now, match) || footballStatusUnverified(match, now);
}

export function footballMatchStatus(match: FootballMatch, stale: boolean, now = Date.now()) {
  if (footballStatusUnverified(match, now)) return 'Status unverified';
  if (match.state === 'in') return stale ? `Previously ${match.status === 'Half-time' ? 'at half-time' : 'live'}` : match.status === 'Half-time' ? 'Half-time' : `LIVE${match.clock ? ` · ${match.clock}` : ''}`;
  if (match.state === 'pre' && Date.parse(match.date) < now) return 'Status unverified';
  return match.status.replace(/^Upcoming$/, 'Coming up').replace(/^Full-time/, 'Finished');
}

export function footballFreshness(data: FootballCompetitionData | undefined, now: number, match?: FootballMatch) {
  if (!data?.fetchedAt) return 'Unavailable';
  if (data.validation !== 'passed') return 'Unverified';
  if (data.stale || footballExpired(data, now, match)) return 'Stale';
  if (match && footballStatusUnverified(match, now)) return 'Unverified';
  if (!match && data.matches.some(item => footballStatusUnverified(item, now))) return 'Unverified';
  return data.cached ? 'Cached' : 'Updated';
}

export function footballFreshnessWarning(data: FootballCompetitionData | undefined, now: number, match?: FootballMatch) {
  const freshness = footballFreshness(data, now, match);
  return ['Stale', 'Unverified', 'Unavailable'].includes(freshness) ? freshness : undefined;
}

export function footballSeason(edition?: string) {
  return edition?.match(/\b(?:19|20)\d{2}(?:\s*[-–/]\s*(?:\d{4}|\d{2}))?\b/)?.[0].replace(/\s/g, '') ?? edition ?? 'Season unavailable';
}

export function footballFreshnessDetail(data: FootballCompetitionData | undefined, now: number, match?: FootballMatch, compact = false) {
  const label = footballFreshness(data, now, match);
  const checked = data?.fetchedAt && compact && mytDay(data.fetchedAt) === mytDay(now)
    ? footballTime(data.fetchedAt)
    : data?.fetchedAt ? footballDate(data.fetchedAt) : undefined;
  return `${label}${checked ? ` · checked ${checked}` : ' · provider data missing'}`;
}

export function footballDataSummary(data: FootballCompetitionData | undefined, now: number) {
  const status = footballFreshness(data, now);
  if (!data?.fetchedAt) {
    return { status, error: data?.error ?? 'No usable provider data.' };
  }
  const age = Math.max(0, Math.floor((now - footballDataTime(data)) / 60_000));
  return {
    status,
    checked: footballDate(data.fetchedAt),
    ageText: age < 1 ? 'under 1 minute' : `${age} minutes`,
    validationText: data.validation === 'passed' ? 'Validation: passed' : 'Validation: not established (older cache)',
    attemptText: data.attemptedAt ? `${footballDate(data.attemptedAt)} (${data.lastAttempt})` : undefined,
    httpTimeText: data.providerResponseAt ? footballDate(data.providerResponseAt) : undefined,
    error: data.error,
    retryText: data.retryAt ? `Retry after ${footballDate(data.retryAt)}` : undefined,
  };
}

export function footballDataDetails(data: FootballCompetitionData | undefined, now: number, match?: FootballMatch) {
  if (!data?.fetchedAt) return data?.error ?? 'No usable provider data.';
  const age = Math.max(0, Math.floor((now - footballDataTime(data)) / 60_000));
  return [footballFreshnessDetail(data, now, match), `Data age: ${age < 1 ? 'under 1 minute' : `${age} minutes`}.`,
    `Validation: ${data.validation === 'passed' ? 'passed' : 'not established (older cache)'}.`,
    match ? `Match status: ${footballStatusUnverified(match, now) ? 'unverified; provider status fields are missing or scheduled kickoff has passed' : 'explicitly reported by ESPN; not independently verified'}.` : undefined,
    data.attemptedAt ? `Last provider attempt: ${footballDate(data.attemptedAt)} (${data.lastAttempt}).` : undefined,
    data.providerResponseAt ? `HTTP response time: ${footballDate(data.providerResponseAt)}; no match-update timestamp supplied.` : undefined,
    data.error, data.retryAt ? `Provider retry after ${footballDate(data.retryAt)}.` : undefined].filter(Boolean).join(' ');
}

export function footballGroups(matches: FootballMatch[], now: number) {
  const today = mytDay(now);
  const live = matches.filter(match => match.state === 'in');
  const todayMatches = matches.filter(match => match.state !== 'in' && mytDay(match.date) === today).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const upcoming = matches.filter(match => match.state === 'pre' && Date.parse(match.date) > now && mytDay(match.date) !== today).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const results = matches.filter(match => match.state === 'post' && mytDay(match.date) !== today).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return { live, today: todayMatches, upcoming, results };
}

export function footballCompetitionStatus(data: FootballCompetitionData, now: number) {
  if (!data.fetchedAt) return 'Data unavailable';
  const stale = footballIsStale(data, now);
  if (data.matches.some(match => match.state === 'in')) return stale ? 'Previously live · refresh to check' : 'Matches live now';
  if (stale) return 'Schedule needs refresh';
  if (data.matches.some(match => match.state === 'pre' && Date.parse(match.date) < now)) return 'Status needs confirmation';
  if (data.matches.some(match => match.state === 'pre' && mytDay(match.date) === mytDay(now))) return 'Matches today';
  if (data.matches.some(match => match.state === 'post' && mytDay(match.date) === mytDay(now))) return 'Results today';
  if (data.matches.some(match => match.state === 'pre' && Date.parse(match.date) > now)) return 'Upcoming matches';
  return 'No fixtures in next 30 days';
}

// Treat browser cache as untrusted; a broken/older snapshot must not crash the workspace.
export function isFootballSnapshot(value: unknown, now = Date.now()): value is FootballSnapshot {
  if (!value || typeof value !== 'object') return false;
  const data = value as FootballSnapshot;
  return data.source === 'ESPN' && typeof data.checkedAt === 'string' && Number.isFinite(Date.parse(data.checkedAt))
    && Date.parse(data.checkedAt) <= now + 60_000
    && [data.refreshAttemptAt, data.refreshRetryAt].every(date => date === undefined || typeof date === 'string' && Number.isFinite(Date.parse(date)))
    && (data.refreshError === undefined || typeof data.refreshError === 'string')
    && typeof data.windowStart === 'string' && typeof data.windowEnd === 'string' && Number.isFinite(Date.parse(data.windowStart)) && Number.isFinite(Date.parse(data.windowEnd)) && Date.parse(data.windowEnd) > Date.parse(data.windowStart)
    && Array.isArray(data.competitions) && data.competitions.length === 10
    && new Set(data.competitions.map(competition => competition?.id)).size === 10
    && data.competitions.every(competition => competition && FOOTBALL_COMPETITIONS.some(item => item.id === competition.id) && Array.isArray(competition.matches)
      && typeof competition.cached === 'boolean' && typeof competition.stale === 'boolean'
      && (competition.validation === undefined || ['passed', 'failed'].includes(competition.validation))
      && (competition.validation !== 'passed' || typeof competition.fetchedAt === 'string')
      && [competition.attemptedAt, competition.retryAt, competition.providerResponseAt].every(date => date === undefined || typeof date === 'string' && Number.isFinite(Date.parse(date)))
      && (competition.lastAttempt === undefined || ['success', 'failed'].includes(competition.lastAttempt))
      && (competition.error === undefined || typeof competition.error === 'string')
      && (competition.fetchedAt === undefined || typeof competition.fetchedAt === 'string' && Number.isFinite(Date.parse(competition.fetchedAt)) && Date.parse(competition.fetchedAt) <= now + 60_000)
      && competition.matches.every(match => match && match.competition === competition.id && typeof match.id === 'string' && match.id.startsWith(`${competition.id}:`) && typeof match.date === 'string' && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(match.date) && Number.isFinite(Date.parse(match.date))
        && typeof match.home?.name === 'string' && !!match.home.name.trim() && typeof match.away?.name === 'string' && !!match.away.name.trim()
        && [match.home, match.away].every(team => team.id === undefined || (typeof team.id === 'string' && /^\d+$/.test(team.id)))
        && typeof match.timeConfirmed === 'boolean'
        && (match.verification === undefined || ['reported', 'unverified'].includes(match.verification))
        && [match.home, match.away].every(team => team.score === undefined || typeof team.score === 'string' && /^\d+$/.test(team.score))
        && (competition.validation !== 'passed' || match.verification === 'reported' && (!['in', 'post'].includes(match.state) || [match.home, match.away].every(team => team.score !== undefined)))
        && typeof match.status === 'string' && ['pre', 'in', 'post', 'other'].includes(match.state)));
}
