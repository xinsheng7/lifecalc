import { useEffect, useState } from 'react';
import { useLocalStorage } from './useLocalStorage';
import { NBA_TEAMS } from '../data/nbaTeams';
import { NBA_TEAM_DIRECTORY } from '../data/nbaTeamDirectory';
import { getStorageClient } from '../state/storageClient';
export const NBA_TEAMS_KEY='lifecalc.nba.favoriteTeams.v1';
const defaults:string[]=NBA_TEAMS.map(team=>team.id);
export function normalizeNbaTeams(value:unknown):string[]{return Array.isArray(value)?[...new Set(value.filter((id):id is string=>typeof id==='string'&&NBA_TEAM_DIRECTORY.some(team=>team.id===id)))]:defaults;}
export function useNbaTeams(){
 const [ids,save]=useLocalStorage(NBA_TEAMS_KEY,defaults,normalizeNbaTeams);
 const [ready,setReady]=useState(false);
 useEffect(()=>{let active=true;void getStorageClient().synchronize(NBA_TEAMS_KEY).then(()=>{if(active)setReady(true);});return()=>{active=false;};},[]);
 const teams=ids.flatMap(id=>{const team=NBA_TEAM_DIRECTORY.find(team=>team.id===id);return team?[team]:[];});
 return {ids,teams,save,ready};
}
