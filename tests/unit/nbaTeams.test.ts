import {describe,it,expect} from 'vitest';
import {normalizeNbaTeams} from '../../src/hooks/useNbaTeams';
import {NBA_TEAM_DIRECTORY} from '../../src/data/nbaTeamDirectory';
describe('editable NBA team preferences',()=>{
 it('includes Warriors and Rockets initially and keeps an intentionally empty selection',()=>{expect(normalizeNbaTeams(undefined)).toEqual(['20','13','25','24','16','9','10']);expect(normalizeNbaTeams([])).toEqual([]);});
 it('deduplicates validated directory IDs without replacing valid saved selections',()=>{expect(NBA_TEAM_DIRECTORY).toHaveLength(30);expect(normalizeNbaTeams(['2','2','999',9,null,'10'])).toEqual(['2','10']);});
});
