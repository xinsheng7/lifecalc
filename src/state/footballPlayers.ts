import type { FootballMatch } from '../types/football';
import { mytDay } from '../utils/football';
import type { FootballPlayer, FootballPlayerIdentity, FootballPlayerMatch, FootballPlayersSnapshot } from '../types/footballPlayers';
import { playerSafeUrl } from '../utils/footballPlayerUrl';

export const FOOTBALL_PLAYERS_KEY = 'lifecalc.football.favoritePlayers';
export const FOOTBALL_PLAYERS_CACHE_KEY = 'lifecalc.football.players.v1';
// Identities checked against ESPN. All other details are retrieved from the provider.
export const DEFAULT_FOOTBALL_PLAYERS: FootballPlayerIdentity[] = [
  { id: '231388', name: 'Kylian Mbappé' }, { id: '362150', name: 'Lamine Yamal' },
  { id: '291281', name: 'Jude Bellingham' }, { id: '252107', name: 'Vinícius Júnior' },
  { id: '253989', name: 'Erling Haaland' },
];
export function isFootballPlayerIdentity(value: unknown): value is FootballPlayerIdentity {
  if (!value || typeof value !== 'object') return false;
  const item = value as FootballPlayerIdentity;
  return typeof item.id === 'string' && /^\d{1,12}$/.test(item.id) && typeof item.name === 'string' && !!item.name.trim() && item.name.length <= 120;
}
export function normalizeFootballPlayers(value: unknown): FootballPlayerIdentity[] {
  return Array.isArray(value) ? [...new Map(value.filter(isFootballPlayerIdentity).map(item => [item.id, { id: item.id, name: item.name }])).values()].slice(0, 8) : DEFAULT_FOOTBALL_PLAYERS;
}
export function moveFootballPlayer(players: FootballPlayerIdentity[], id: string, targetId: string): FootballPlayerIdentity[] {
  const from = players.findIndex(player => player.id === id), to = players.findIndex(player => player.id === targetId);
  if (from < 0 || to < 0 || from === to) return players;
  const reordered = [...players];
  reordered.splice(to, 0, reordered.splice(from, 1)[0]);
  return reordered;
}
const count = (value: unknown) => value === undefined || typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const optionalText = (value: unknown) => value === undefined || typeof value === 'string' && !!value.trim();
const date = (value: unknown) => typeof value === 'string' && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
export function isFootballPlayer(value: unknown): value is FootballPlayer {
  if (!isFootballPlayerIdentity(value)) return false;
  const p = value as FootballPlayer;
  return date(p.fetchedAt) && count(p.goals) && count(p.assists) && count(p.appearances) && count(p.minutesPlayed) && count(p.totalShots) && count(p.shotsOnTarget) && count(p.yellowCards) && optionalText(p.league) && optionalText(p.season)
    && (p.position === undefined || ['Forward', 'Midfielder', 'Defender', 'Goalkeeper'].includes(p.position))
    && (p.photo === undefined || !!playerSafeUrl(p.photo, 'a.espncdn.com') || !!playerSafeUrl(p.photo, 'r2.thesportsdb.com')) && (p.link === undefined || !!playerSafeUrl(p.link, 'www.espn.com'))
    && (p.team === undefined || !!p.team && (p.team.id === undefined || typeof p.team.id === 'string' && /^\d{1,12}$/.test(p.team.id)) && optionalText(p.team.name) && typeof p.team.name === 'string' && (p.team.logo === undefined || !!playerSafeUrl(p.team.logo, 'a.espncdn.com')))
    && (p.availability === undefined || ['Injured', 'Suspended'].includes(p.availability))
    && (p.cached === undefined || typeof p.cached === 'boolean') && optionalText(p.error)
    && (p.yellowCardHistoryComplete===undefined||typeof p.yellowCardHistoryComplete==='boolean')
    && (p.yellowCardMatches===undefined||Array.isArray(p.yellowCardMatches)&&p.yellowCardMatches.length<=100&&new Set(p.yellowCardMatches.map(m=>m?.id)).size===p.yellowCardMatches.length&&p.yellowCardMatches.every(m=>!!m&&typeof m.id==='string'&&date(m.date)&&typeof m.opponent==='string'&&!!m.opponent.trim()&&count(m.yellowCards)&&m.yellowCards>0))
    && (p.matches === undefined || Array.isArray(p.matches) && p.matches.length <= 5 && p.matches.every(m => !!m && typeof m.id === 'string' && date(m.date) && typeof m.opponent === 'string' && !!m.opponent.trim() && optionalText(m.competition) && count(m.goals) && count(m.assists) && count(m.yellowCards) && (m.score === undefined || /^\d+–\d+$/.test(m.score)) && (m.result === undefined || ['Won', 'Drew', 'Lost'].includes(m.result))));
}
export function isFootballPlayersSnapshot(value: unknown): value is FootballPlayersSnapshot {
  if (!value || typeof value !== 'object') return false;
  const s = value as FootballPlayersSnapshot;
  return s.source === 'ESPN' && Array.isArray(s.players) && s.players.length <= 8 && s.players.every(isFootballPlayer)
    && Array.isArray(s.unavailable) && s.unavailable.every(id => typeof id === 'string' && /^\d{1,12}$/.test(id));
}
export function playerContribution(match: FootballPlayerMatch): boolean | undefined {
  if ((match.goals ?? 0) > 0 || (match.assists ?? 0) > 0) return true;
  return match.goals === 0 && match.assists === 0 ? false : undefined;
}
export function playerScoredRecently(player: FootballPlayer, now: number) {
  return player.matches?.some(match => (match.goals ?? 0) > 0 && now >= Date.parse(match.date) && now - Date.parse(match.date) < 86400_000) ?? false;
}
export function playerMatchSummary(match: FootballPlayerMatch, compact = false) {
  const summary = [match.goals === undefined || compact && match.goals === 0 ? '' : `${match.goals} ${match.goals === 1 ? 'goal' : 'goals'}`, match.assists === undefined || compact && match.assists === 0 ? '' : `${match.assists} ${match.assists === 1 ? 'assist' : 'assists'}`].filter(Boolean).join(', ');
  return summary || (compact && match.goals === 0 && match.assists === 0 ? 'No goals or assists' : '');
}

/** Club fixtures do not imply a player has been selected to appear. */
export function nextFootballPlayerMatch(player:FootballPlayer,matches:FootballMatch[],now:number){
  const teamId=player.team?.id;if(!teamId)return;
  return matches.filter(match=>match.state==='pre'&&(match.home.id===teamId||match.away.id===teamId)&&(match.timeConfirmed?Date.parse(match.date)>=now:mytDay(match.date)>=mytDay(now))).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))[0];
}
