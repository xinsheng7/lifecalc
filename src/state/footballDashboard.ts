import type { FootballMatch } from '../types/football';
import { mytDay } from '../utils/football';
import { matchHasFavoriteTeam, prioritizeFootballResults, uniqueFootballMatches } from './footballFavorites';

/** Dashboard previews stay bounded; full lists reuse the same ordered events. */
export function footballDashboard(matches: FootballMatch[], teamIds: Set<string>, competitions: Set<string>, now: number) {
  const unique = uniqueFootballMatches(matches);
  const rank = (match: FootballMatch) => matchHasFavoriteTeam(match, teamIds) ? 0 : competitions.has(match.competition) ? 1 : 2;
  const phase = (match: FootballMatch) => match.state === 'in' ? 0 : mytDay(match.date) === mytDay(now) ? 1 : match.state === 'pre' && Date.parse(match.date) >= now ? 2 : 3;
  const byFixture = (a: FootballMatch, b: FootballMatch) => phase(a) - phase(b) || Date.parse(a.date) - Date.parse(b.date);
  const pending = unique.filter(match => match.state !== 'post').sort(byFixture);
  const teams = pending.filter(match => rank(match) === 0);
  const following = pending.filter(match => rank(match) === 1);
  const today = unique.filter(match => match.state === 'in' || mytDay(match.date) === mytDay(now)).sort((a, b) => rank(a) - rank(b) || byFixture(a, b));
  const results = prioritizeFootballResults(unique.filter(match => match.state === 'post' && rank(match) < 2), teamIds);
  // Rank today's shared preview once, so lower sections can exclude the same IDs.
  const leagueOrder = ['fifa.world', 'uefa.euro', 'uefa.champions', 'eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.europa', 'uefa.nations'];
  const priority = (match: FootballMatch) => match.state === 'in' ? 0 : match.state === 'pre' && Date.parse(match.date) >= now ? 1 : 2;
  const todayHighlights = [...today].sort((a, b) => Number(matchHasFavoriteTeam(b, teamIds)) - Number(matchHasFavoriteTeam(a, teamIds))
    || priority(a) - priority(b) || leagueOrder.indexOf(a.competition) - leagueOrder.indexOf(b.competition)
    || Date.parse(a.date) - Date.parse(b.date)).slice(0, 2);
  const shownToday = new Set(todayHighlights.map(match => match.id));
  const previews = {
    teams: teams.filter(match => !shownToday.has(match.id)),
    following: following.filter(match => !shownToday.has(match.id)),
    results: results.filter(match => mytDay(match.date) < mytDay(now)),
  };
  const next = pending.filter(match => match.state === 'pre' && Date.parse(match.date) >= now).sort((a, b) => rank(a) - rank(b) || Date.parse(a.date) - Date.parse(b.date))[0];
  const nextLabel = next && rank(next) === 0 ? 'Next match for your teams' : next && rank(next) === 1 ? 'Next match from your leagues' : 'Next match';
  return { teams, following, today, todayHighlights, previews, results, next, nextLabel,
    needsConfirmation: pending.filter(match => phase(match) === 3 && match.state === 'pre'),
    otherStatuses: pending.filter(match => phase(match) === 3 && match.state === 'other') };
}
