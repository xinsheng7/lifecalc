import { BADMINTON_LEVELS } from '../types/badminton.ts';
import type { BadmintonSnapshot, BadmintonTournament } from '../types/badminton.ts';

export const BADMINTON_REFRESH_MS = 15 * 60_000;
export const BADMINTON_SOURCE = 'https://www.badminton.or.jp/tournament';

export function badmintonDay(now: number | string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
}

export function badmintonValidDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function badmintonWindow(now: number) {
  const [year, month] = badmintonDay(now).split('-').map(Number);
  const months = [-1, 0, 1].map(offset => new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7));
  return { months, start: `${months[0]}-01`, end: new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10) };
}

export function badmintonStatus(tournament: BadmintonTournament, today: string) {
  return today < tournament.startDate ? 'upcoming' : today > tournament.endDate ? 'recent' : 'ongoing';
}

export function badmintonSafeUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      (url.hostname === 'bwfbadminton.com' || /^[a-z]+\.bwfbadminton\.com$/.test(url.hostname) || url.hostname === 'www.badminton.or.jp' || url.hostname === 'www.yonexifb.com');
  } catch { return false; }
}

export function badmintonSnapshotValid(value: unknown): value is BadmintonSnapshot {
  if (!value || typeof value !== 'object') return false;
  const data = value as BadmintonSnapshot;
  if (data.version !== 1 || !Number.isFinite(Date.parse(data.fetchedAt)) || Date.parse(data.fetchedAt) > Date.now() + 300_000 ||
    !badmintonValidDay(data.windowStart) || !badmintonValidDay(data.windowEnd) || data.windowEnd < data.windowStart ||
    Date.parse(data.windowEnd) - Date.parse(data.windowStart) > 100 * 86_400_000 || typeof data.cached !== 'boolean' ||
    data.warning !== undefined && typeof data.warning !== 'string' || !Array.isArray(data.tournaments) || data.tournaments.length > 100) return false;
  const ids = new Set<string>();
  return data.tournaments.every(item => {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || ids.has(item.id) ||
      typeof item.name !== 'string' || !item.name.trim() || item.name.length > 250 ||
      typeof item.location !== 'string' || !item.location.trim() || item.location.length > 250 ||
      !BADMINTON_LEVELS.includes(item.level) || !badmintonValidDay(item.startDate) || !badmintonValidDay(item.endDate) ||
      item.startDate > item.endDate || Date.parse(item.endDate) - Date.parse(item.startDate) > 16 * 86_400_000 ||
      item.endDate < data.windowStart || item.startDate > data.windowEnd ||
      !Number.isFinite(Date.parse(item.verifiedAt)) || Date.parse(item.verifiedAt) > Date.parse(data.fetchedAt) ||
      !badmintonSafeUrl(item.url) || !badmintonSafeUrl(item.sourceUrl)) return false;
    ids.add(item.id);
    return true;
  });
}

export function badmintonDateRange(start: string, end: string) {
  const format = (date: string) => new Intl.DateTimeFormat('en-MY', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${date}T12:00:00Z`));
  return start === end ? format(start) : `${format(start)} – ${format(end)}`;
}
