import { FOOTBALL_COMPETITIONS } from '../data/footballCompetitions.ts';
import { fetchFootballProvider, FootballProviderError } from './footballProvider.ts';
import type { FootballClub, FootballTeamDirectory } from '../types/football.ts';

const footballDirectoryCache = new Map<string, { teams: FootballClub[]; fetchedAt: string }>();
let footballDirectoryPending: Promise<FootballTeamDirectory> | undefined;
const FOOTBALL_DIRECTORY_TTL = 6 * 3600_000;
const footballDirectoryRetry = new Map<string, number>();

interface ESPNTeamList {
  sports?: { leagues?: { teams?: { team?: { id?: string; displayName?: string; logos?: { href?: string }[] } }[] }[] }[];
}

export function normalizeFootballTeams(value: ESPNTeamList, competition: string): FootballClub[] {
  const entries = value.sports?.[0]?.leagues?.[0]?.teams;
  if (!Array.isArray(entries) || !entries.length || entries.length >= 1000) throw new Error('Team directory unavailable');
  return entries.map(({ team }) => {
    if (!team || !/^\d+$/.test(team.id ?? '') || typeof team.displayName !== 'string') throw new Error('Invalid team identity');
    let logo: string | undefined;
    try { const url = new URL(team.logos?.[0]?.href ?? ''); if (url.protocol === 'https:' && url.hostname === 'a.espncdn.com') logo = url.href; } catch { /* Text fallback. */ }
    return { id: team.id!, name: team.displayName, logo, competitions: [competition] };
  });
}

async function loadFootballTeamDirectory(): Promise<FootballTeamDirectory> {
  const rows: FootballClub[] = [], unavailableCompetitions: string[] = [], timestamps: string[] = [];
  for (let index = 0; index < FOOTBALL_COMPETITIONS.length; index += 4) {
    await Promise.all(FOOTBALL_COMPETITIONS.slice(index, index + 4).map(async competition => {
      const saved = footballDirectoryCache.get(competition.id);
      let entry = saved;
      if (!saved || Date.now() - Date.parse(saved.fetchedAt) > FOOTBALL_DIRECTORY_TTL) {
        try {
          if (Date.now() < (footballDirectoryRetry.get(competition.id) ?? 0)) throw new Error('Waiting before retry');
          const response = await fetchFootballProvider(`https://site.api.espn.com/apis/site/v2/sports/soccer/${competition.id}/teams?limit=1000`);
          entry = { teams: normalizeFootballTeams(await response.json() as ESPNTeamList, competition.id), fetchedAt: new Date().toISOString() };
          footballDirectoryCache.set(competition.id, entry);
          footballDirectoryRetry.delete(competition.id);
        } catch (error) {
          if (Date.now() >= (footballDirectoryRetry.get(competition.id) ?? 0)) footballDirectoryRetry.set(competition.id, Date.now() + Math.max(60_000, error instanceof FootballProviderError ? error.retryMs ?? 0 : 0));
          unavailableCompetitions.push(competition.id);
        }
      }
      if (entry) { rows.push(...entry.teams); timestamps.push(entry.fetchedAt); }
    }));
  }
  const byId = new Map<string, FootballClub>();
  for (const team of rows) {
    const existing = byId.get(team.id);
    byId.set(team.id, existing ? { ...existing, competitions: [...new Set([...existing.competitions, ...team.competitions])].sort() } : team);
  }
  return { source: 'ESPN', fetchedAt: timestamps.sort()[0] ?? new Date().toISOString(), stale: unavailableCompetitions.length > 0, unavailableCompetitions,
    teams: [...byId.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function handleFootballTeamsRequest(): Promise<Response> {
  if (!footballDirectoryPending) footballDirectoryPending = loadFootballTeamDirectory().finally(() => { footballDirectoryPending = undefined; });
  const directory = await footballDirectoryPending;
  return directory.teams.length ? Response.json(directory, { headers: { 'Cache-Control': 'no-store' } })
    : Response.json({ error: 'Team search is temporarily unavailable. Teams in the current fixtures can still be added.' }, { status: 502 });
}
