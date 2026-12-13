import { NBA_TEAM_DIRECTORY as NBA_TEAMS } from '../data/nbaTeamDirectory.ts';
import type { NbaGame, NbaSnapshot, NbaTeamLeaders, NbaSeasonType, NbaTeam } from '../types/nba.ts';

export const NBA_TIME_ZONE = 'Asia/Kuala_Lumpur';
const nbaDayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: NBA_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const nbaShortDateFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: NBA_TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short' });
const nbaDateFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: NBA_TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const nbaTimeFormatter = new Intl.DateTimeFormat('en-MY', { timeZone: NBA_TIME_ZONE, hour: 'numeric', minute: '2-digit', hour12: true });

export function nbaMytDay(date: string | number) {
  const parts = nbaDayFormatter.formatToParts(new Date(date));
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-');
}
export function nbaDate(date: string | number) { return nbaDateFormatter.format(new Date(date)); }
export function nbaCalendarDate(date: string | number, now?: number) {
  return (now !== undefined && nbaMytDay(date).slice(0, 4) === nbaMytDay(now).slice(0, 4)
    ? nbaShortDateFormatter
    : nbaDateFormatter).format(new Date(date));
}
export function nbaTime(date: string | number) { return nbaTimeFormatter.format(new Date(date)); }
export function nbaDayLabel(date: string, now: number) {
  const day = nbaMytDay(date);
  if (day === nbaMytDay(now)) return 'Today';
  if (day === nbaMytDay(now + 86_400_000)) return 'Tomorrow';
  return nbaDate(date);
}
export function nbaWindow(now: number, historyDays = 7, futureDays = 30) {
  const midnight = Date.parse(`${nbaMytDay(now)}T00:00:00+08:00`);
  const start = midnight - historyDays * 86_400_000, end = midnight + (futureDays + 1) * 86_400_000;
  return nbaMonthWindow(start, end);
}
export function nbaMonthWindow(start: number, end: number) {
  const months: string[] = [];
  const cursor = new Date(start); cursor.setUTCDate(1); cursor.setUTCHours(0, 0, 0, 0);
  while (cursor.getTime() < end) {
    months.push(`${cursor.getUTCFullYear()}${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return { start, end, months };
}
export function nbaSeasonLabel(type?: NbaSeasonType) {
  return type === 'regular' ? 'Regular season' : type === 'preseason' ? 'Preseason' : type === 'playoffs' ? 'Playoffs' : 'Type not reported';
}
export function nbaScheduleGroup(game: NbaGame) {
  const month = new Intl.DateTimeFormat('en-GB', { timeZone: NBA_TIME_ZONE, month: 'long', year: 'numeric' }).format(new Date(game.date));
  return `${month} · ${nbaSeasonLabel(game.seasonType)}`;
}
export function nbaRefreshMs(games: NbaGame[], now: number) {
  return games.some(game => game.state === 'in' || game.state === 'pre' && Math.abs(Date.parse(game.date) - now) < 3_600_000) ? 60_000 : 300_000;
}
export function nbaIsStale(snapshot: NbaSnapshot, now: number) {
  return now >= Date.parse(snapshot.refreshAt) || Date.parse(snapshot.fetchedAt) > now + 60_000;
}
export function nbaGameStatus(game: NbaGame, snapshot: NbaSnapshot, now: number) {
  if (game.state === 'in') return nbaIsStale(snapshot, now) ? `Previously live · ${game.status}` : `Live · ${game.status}`;
  if (game.state === 'pre' && game.timeConfirmed && Date.parse(game.date) <= now) return 'Awaiting status update';
  return game.state === 'pre' ? 'Scheduled' : game.status;
}
export function nbaSafeUrl(value: unknown) {
  if (typeof value !== 'string') return undefined;
  try { const url = new URL(value); return url.protocol === 'https:' && (url.hostname === 'espn.com' || url.hostname.endsWith('.espn.com')) ? url.href : undefined; } catch { return undefined; }
}
export function nbaSafeLogo(value: unknown) {
  if (typeof value !== 'string') return undefined;
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'a.espncdn.com' ? url.href : undefined; } catch { return undefined; }
}
function nbaLeadersValid(value: unknown): value is NbaTeamLeaders {
  if (!value || typeof value !== 'object') return false;
  const leaders = value as NbaTeamLeaders;
  return (['points', 'rebounds', 'assists'] as const).every(stat => Array.isArray(leaders[stat]) && leaders[stat].every(player => player && typeof player.id === 'string' && !!player.id && typeof player.name === 'string' && !!player.name.trim() && typeof player.value === 'number' && Number.isInteger(player.value) && player.value >= 0));
}
function nbaTeamDetailsValid(team: NbaTeam, final: boolean) {
  if (team.periods !== undefined && (!Array.isArray(team.periods) || team.periods.length > 20 || team.periods.some((entry, index, all) => !entry || !Number.isInteger(entry.period) || entry.period < 1 || entry.period > 20 || !Number.isInteger(entry.score) || entry.score < 0 || all.findIndex(item => item.period === entry.period) !== index) || final && team.periods.length > 0 && (team.periods.length < 4 || team.periods.some((entry, index) => entry.period !== index + 1) || team.periods.reduce((sum, entry) => sum + entry.score, 0) !== team.score))) return false;
  if (team.statistics !== undefined) {
    if (!team.statistics || typeof team.statistics !== 'object') return false;
    for (const [key, value] of Object.entries(team.statistics)) {
      if (value === undefined) continue;
      if (!['fieldGoalPct', 'threePointPct', 'rebounds', 'turnovers'].includes(key) || typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (key.endsWith('Pct') ? value > 100 : !Number.isInteger(value))) return false;
    }
  }
  return true;
}
export function nbaSnapshotValid(value: unknown): value is NbaSnapshot {
  if (!value || typeof value !== 'object') return false;
  const data = value as NbaSnapshot;
  const validDate = (date: unknown) => typeof date === 'string' && Number.isFinite(Date.parse(date));
  if (data.currentPhase !== undefined && !['preseason', 'regular', 'playoffs', 'unknown'].includes(data.currentPhase)) return false;
  if (data.version !== 1 || data.source !== 'ESPN' || !validDate(data.fetchedAt) || !validDate(data.refreshAt) || !validDate(data.windowStart) || !validDate(data.windowEnd) || typeof data.cached !== 'boolean' || !Array.isArray(data.games) || data.games.length > 2500 || Date.parse(data.windowStart) >= Date.parse(data.windowEnd) || Date.parse(data.refreshAt) < Date.parse(data.fetchedAt) || Date.parse(data.refreshAt) - Date.parse(data.fetchedAt) > 300_000 || data.warning !== undefined && typeof data.warning !== 'string') return false;
  if (data.coverage !== undefined && !['30', 'season'].includes(data.coverage) || data.seasonInfo !== undefined && (!data.seasonInfo || typeof data.seasonInfo.name !== 'string' || !validDate(data.seasonInfo.start) || !validDate(data.seasonInfo.end) || Date.parse(data.seasonInfo.end) <= Date.parse(data.seasonInfo.start))) return false;
  const ids = new Set<string>();
  return data.games.every(game => {
    if (!game || typeof game.id !== 'string' || ids.has(game.id) || !validDate(game.date) || typeof game.timeConfirmed !== 'boolean' || !['pre', 'in', 'post', 'off'].includes(game.state) || typeof game.status !== 'string' || typeof game.statusCode !== 'string' || !game.home || !game.away || game.home.id === game.away.id) return false;
    ids.add(game.id);
    if (game.seasonType !== undefined && !['preseason', 'regular', 'playoffs', 'unknown'].includes(game.seasonType) || game.nbaCup !== undefined && (typeof game.nbaCup !== 'string' || !game.nbaCup.trim() || game.nbaCup.length > 160) || !nbaTeamDetailsValid(game.home, game.state === 'post') || !nbaTeamDetailsValid(game.away, game.state === 'post')) return false;
    return [game.home, game.away].every(team => typeof team.id === 'string' && typeof team.name === 'string' && !!team.name && typeof team.abbreviation === 'string' && (team.logo === undefined || nbaSafeLogo(team.logo) === team.logo) && (team.score === undefined || Number.isInteger(team.score) && team.score >= 0) && (team.record === undefined || typeof team.record === 'string' && /^\d+-\d+$/.test(team.record)) && (team.leaders === undefined || nbaLeadersValid(team.leaders)) && (!['in', 'post'].includes(game.state) || team.score !== undefined)) && NBA_TEAMS.some(team => team.id === game.home.id || team.id === game.away.id) && (game.url === undefined || nbaSafeUrl(game.url) === game.url);
  });
}
