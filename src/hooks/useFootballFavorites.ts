import { useEffect, useState } from 'react';
import { useLocalStorage } from './useLocalStorage';
import { getStorageClient, PERSISTENCE_EVENT, usesLocalSqlite } from '../state/storageClient';
import { DEFAULT_FAVORITE_COMPETITIONS, DEFAULT_FAVORITE_TEAMS, FOOTBALL_COMPETITIONS_KEY, FOOTBALL_TEAMS_KEY, moveFavoriteTeam, normalizeFavoriteCompetitions, normalizeFavoriteTeams } from '../state/footballFavorites';
import type { FootballClub } from '../types/football';

export function useFootballFavorites() {
  const [teams, setTeams] = useLocalStorage(FOOTBALL_TEAMS_KEY, DEFAULT_FAVORITE_TEAMS, normalizeFavoriteTeams);
  const [competitions, setCompetitions] = useLocalStorage(FOOTBALL_COMPETITIONS_KEY, DEFAULT_FAVORITE_COMPETITIONS, normalizeFavoriteCompetitions);
  const [readyKeys, setReadyKeys] = useState<string[]>(() => usesLocalSqlite() ? [] : [FOOTBALL_TEAMS_KEY, FOOTBALL_COMPETITIONS_KEY]);
  useEffect(() => {
    let mounted = true;
    const keys = [FOOTBALL_TEAMS_KEY, FOOTBALL_COMPETITIONS_KEY];
    const loaded = (key: string) => { if (mounted) setReadyKeys(current => current.includes(key) ? current : [...current, key]); };
    const persistence = (event: Event) => {
      const detail = (event as CustomEvent<{ key: string; persisted: boolean }>).detail;
      if (detail?.persisted && keys.includes(detail.key)) loaded(detail.key);
    };
    window.addEventListener(PERSISTENCE_EVENT, persistence);
    for (const key of keys) void getStorageClient().synchronize(key).then(() => {
      // Known cached preferences can be edited offline; unknown database values must load first.
      if (!usesLocalSqlite() || getStorageClient().read(key) !== null) loaded(key);
    });
    return () => { mounted = false; window.removeEventListener(PERSISTENCE_EVENT, persistence); };
  }, []);
  const ready = readyKeys.includes(FOOTBALL_TEAMS_KEY) && readyKeys.includes(FOOTBALL_COMPETITIONS_KEY);
  // Defaults are read fallbacks only: never write them over a saved (including empty) list.
  const toggleTeam = (team: FootballClub) => { if (ready) void setTeams(current => current.some(item => item.id === team.id) ? current.filter(item => item.id !== team.id) : [...current, team]); };
  const reorderTeam = (id: string, direction: -1 | 1) => { if (ready) void setTeams(current => moveFavoriteTeam(current, id, direction)); };
  const toggleCompetition = (id: string) => { if (ready) void setCompetitions(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]); };
  return { teams, competitions, ready, toggleTeam, reorderTeam, toggleCompetition };
}
