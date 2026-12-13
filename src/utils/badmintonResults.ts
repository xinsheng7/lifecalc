import { BADMINTON_DISCIPLINES } from '../types/badmintonResults.ts';
import type { BadmintonMatch, BadmintonResultsSnapshot } from '../types/badmintonResults.ts';
import { badmintonValidDay } from './badminton.ts';

export const BADMINTON_RESULTS_REFRESH_MS = 5 * 60_000;
export function badmintonGameWinner([a, b]: [number, number]): 0 | 1 | undefined {
  if (![a, b].every(score => Number.isInteger(score) && score >= 0 && score <= 30)) return undefined;
  const high = Math.max(a, b), low = Math.min(a, b);
  const complete = high === 21 && low <= 19 || high >= 22 && high <= 29 && high - low === 2 || high === 30 && low >= 28 && low <= 29;
  return complete ? a > b ? 0 : 1 : undefined;
}
export function badmintonGamesWon(match: BadmintonMatch): [number, number] {
  const wins: [number, number] = [0, 0];
  for (const game of match.games) {
    const winner = badmintonGameWinner(game);
    if (winner !== undefined) wins[winner]++;
  }
  return wins;
}
export function badmintonMatchDay(date: string) {
  return new Intl.DateTimeFormat('en-MY', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${date}T12:00:00Z`));
}
export function badmintonMatchStart(match: BadmintonMatch): number | undefined {
  const schedule = match.scheduledTime;
  if (!schedule || schedule.utcOffsetMinutes === undefined) return undefined;
  return Date.parse(`${match.date}T${schedule.local}:00Z`) - schedule.utcOffsetMinutes * 60_000;
}
export function badmintonScheduleTime(match: BadmintonMatch) {
  const schedule = match.scheduledTime;
  if (!schedule) return { label: 'Time TBC', qualifier: 'Start time not published' };
  const qualifier = { starts: 'Starts', 'followed-by': 'Estimated · Followed by', 'not-before': 'Not before', estimated: 'Estimated' }[schedule.kind];
  const start = badmintonMatchStart(match);
  if (start === undefined) return { label: `${schedule.local} local time`, qualifier: `${qualifier} · Time zone unconfirmed` };
  const date = new Date(start);
  const mytDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  const day = mytDay === match.date ? '' : ` · ${new Intl.DateTimeFormat('en-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric' }).format(date)}`;
  return { label: `${time} MYT${day}`, qualifier };
}
export function badmintonResultsUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'badmintonworldtour.com' && !url.username && !url.password && !url.port; } catch { return false; }
}
export function badmintonResultsValid(value: unknown, expectedId: string): value is BadmintonResultsSnapshot {
  if (!value || typeof value !== 'object') return false;
  const data = value as BadmintonResultsSnapshot;
  if (data.version !== 1 || data.tournamentId !== expectedId || data.source !== 'Badminton World Tour' || !badmintonResultsUrl(data.sourceUrl) ||
    typeof data.fetchedAt !== 'string' || !Number.isFinite(Date.parse(data.fetchedAt)) || Date.parse(data.fetchedAt) > Date.now() + 300_000 ||
    typeof data.sourceUpdatedAt !== 'string' || !Number.isFinite(Date.parse(data.sourceUpdatedAt)) || Date.parse(data.sourceUpdatedAt) > Date.parse(data.fetchedAt) + 300_000 ||
    typeof data.cached !== 'boolean' || data.warning !== undefined && typeof data.warning !== 'string' || !Array.isArray(data.matches) || !data.matches.length || data.matches.length > 1000) return false;
  const ids = new Set<string>();
  return data.matches.every(match => {
    if (!match || typeof match.id !== 'string' || !match.id || ids.has(match.id) || !badmintonValidDay(match.date) ||
      !Object.hasOwn(BADMINTON_DISCIPLINES, match.discipline) || typeof match.round !== 'string' || !match.round.trim() || match.round.length > 80 ||
      typeof match.court !== 'string' || match.court.length > 80 || !['completed', 'retired', 'walkover', 'scheduled'].includes(match.status) ||
      !Array.isArray(match.sides) || match.sides.length !== 2 || match.sides.some(side => !side || !Array.isArray(side.names) || side.names.length < 1 || side.names.length > 2 || side.names.some(name => typeof name !== 'string' || !name.trim() || name.length > 120) || typeof side.country !== 'string' || !/^[A-Z]{3}$/.test(side.country)) ||
      !Array.isArray(match.games) || match.games.length > 3 || match.games.some(game => !Array.isArray(game) || game.length !== 2 || game.some(score => !Number.isInteger(score) || score < 0 || score > 30)) ||
      match.winner !== undefined && match.winner !== 0 && match.winner !== 1) return false;
    if (match.order !== undefined && (!Number.isInteger(match.order) || match.order < 1 || match.order > 1000)) return false;
    const schedule = match.scheduledTime;
    if (schedule !== undefined && (!schedule || typeof schedule.local !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(schedule.local) ||
      !['starts', 'followed-by', 'not-before', 'estimated'].includes(schedule.kind) ||
      schedule.utcOffsetMinutes !== undefined && (!Number.isInteger(schedule.utcOffsetMinutes) || schedule.utcOffsetMinutes < -720 || schedule.utcOffsetMinutes > 840))) return false;
    if (match.status === 'scheduled' && (match.games.length || match.winner !== undefined)) return false;
    if (match.status === 'completed') {
      if (match.games.length < 2 || match.winner === undefined) return false;
      if (match.games.some(game => badmintonGameWinner(game) === undefined)) return false;
      const wins = [0, 0];
      for (const [index, [a, b]] of match.games.entries()) {
        if (index > 0 && Math.max(...wins) === 2) return false;
        wins[a > b ? 0 : 1]++;
      }
      if (wins[match.winner] !== 2 || wins[1 - match.winner] >= 2) return false;
    }
    ids.add(match.id); return true;
  });
}
