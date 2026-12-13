import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleFootballPlayersRequest, matchFootballPortrait, normalizeFootballPlayer, normalizePlayerMatches } from '../../src/server/footballPlayers';
import { DEFAULT_FOOTBALL_PLAYERS, nextFootballPlayerMatch, isFootballPlayer, isFootballPlayersSnapshot, moveFootballPlayer, normalizeFootballPlayers, playerContribution, playerScoredRecently } from '../../src/state/footballPlayers';
import { createLifeCalcBackup, parseLifeCalcBackup } from '../../src/utils/backup';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE } from '../../src/state/defaults';

const now = Date.parse('2026-10-13T12:00Z');
const profile = { athlete: { id: '231388', displayName: 'Kylian Mbappé', position: { name: 'Forward' }, team: { id: '86', displayName: 'Real Madrid', logos: [{ href: 'https://a.espncdn.com/team.png' }] }, links: [{ rel: ['stats', 'desktop'], href: 'https://www.espn.com/soccer/player/stats/_/id/231388' }] }, season: { year: 2026, abbreviation: '2026-27' }, league: { slug: 'esp.1', shortName: 'LALIGA' } };
const roster = { season: { year: 2026 }, team: { id: '86' }, athletes: [{ id: '231388', statistics: { splits: { categories: [{ stats: [{ name: 'totalGoals', value: 7 }, { name: 'goalAssists', value: 0 }] }] } } }] };
const log = { names: ['goalAssists', 'totalGoals'], filters: [{ name: 'season', value: '2026' }, { name: 'team', value: '86' }, { name: 'league', value: 'esp.1' }], events: { a: { gameDate: '2026-10-12T14:00Z', opponent: { displayName: 'Villarreal' }, team: { id: '86' }, homeTeamId: '102', homeTeamScore: '1', awayTeamScore: '2', gameResult: 'W' }, b: { gameDate: '2026-10-10T14:00Z', opponent: { displayName: 'Elche' }, team: { id: '86' }, gameResult: 'D' } }, seasonTypes: [{ categories: [{ type: 'event', events: [{ eventId: 'b', stats: ['0', '0'] }, { eventId: 'a', stats: ['0', '1'] }] }] }] };

afterEach(() => vi.unstubAllGlobals());

describe('My Players source normalization', () => {
  it('only accepts a unique matching soccer player and safe photo URL', () => {
    const entry = { strPlayer: 'Cole Palmer', strTeam: 'Chelsea', strSport: 'Soccer', strCutout: 'https://r2.thesportsdb.com/images/palmer.png' };
    expect(matchFootballPortrait({ player: [entry] }, 'Cole Palmer', 'Chelsea')).toBe(entry.strCutout);
    expect(matchFootballPortrait({ player: [entry, entry] }, 'Cole Palmer', 'Chelsea')).toBeUndefined();
    expect(matchFootballPortrait({ player: [{ ...entry, strTeam: 'Another team' }] }, 'Cole Palmer', 'Chelsea')).toBeUndefined();
    expect(matchFootballPortrait({ player: [{ ...entry, strSport: 'Basketball' }] }, 'Cole Palmer', 'Chelsea')).toBeUndefined();
    expect(matchFootballPortrait({ player: [{ ...entry, strCutout: 'https://evil.test/x.png' }] }, 'Cole Palmer', 'Chelsea')).toBeUndefined();
    expect(isFootballPlayer({ ...normalizeFootballPlayer(profile, roster, log, now), photo: entry.strCutout })).toBe(true);
  });
  it('keeps ESPN statistics when the photo service fails', async () => {
    const id = '900000001';
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('thesportsdb.com')) throw new Error('Photo service unavailable');
      if (url.includes('/roster')) return Response.json({ ...roster, athletes: [{ ...roster.athletes[0], id }] });
      if (url.includes('/gamelog')) return Response.json(log);
      return Response.json({ ...profile, athlete: { ...profile.athlete, id } });
    }));
    const response = await handleFootballPlayersRequest(new Request(`http://localhost/api/football/players?ids=${id}`));
    const result = await response.json();
    expect(result.unavailable).toEqual([]);
    expect(result.players[0]).toMatchObject({ id, goals: 7, assists: 0 });
    expect(result.players[0].photo).toBeUndefined();
    expect(result.players[0].error).toBeUndefined();
  });
  it('moves a saved identity in either direction without changing membership or mutating the original', () => {
    const original = DEFAULT_FOOTBALL_PLAYERS.map(p => ({ ...p }));
    const moved = moveFootballPlayer(original, original[4].id, original[0].id);
    expect(moved).toEqual([original[4], ...original.slice(0, 4)]);
    expect(moveFootballPlayer(moved, original[4].id, original[3].id)).toEqual(original);
    expect(original).toEqual(DEFAULT_FOOTBALL_PLAYERS);
    expect(moveFootballPlayer(original, 'missing', original[0].id)).toBe(original);
    expect(moveFootballPlayer(original, original[0].id, 'missing')).toBe(original);
    expect(moveFootballPlayer(original, original[0].id, original[0].id)).toBe(original);
    expect(moveFootballPlayer([], 'missing', 'also-missing')).toEqual([]);
  });
  it('keeps reported zeroes, joins stats by name and makes result scores relative to the player team', () => {
    const player = normalizeFootballPlayer(profile, roster, log, now)!;
    expect(player.goals).toBe(7); expect(player.assists).toBe(0); expect(player.photo).toBeUndefined(); expect(player.availability).toBeUndefined();
    expect(player.matches?.map(m => m.id)).toEqual(['a', 'b']);
    expect(player.matches?.[0]).toMatchObject({ goals: 1, assists: 0, score: '2–1', result: 'Won' });
    expect(isFootballPlayer(player)).toBe(true); expect(playerScoredRecently(player, now)).toBe(true);
  });
  it('never turns missing, invalid or mismatched stats into zeroes, form dots or a badge', () => {
    const player = normalizeFootballPlayer(profile, { ...roster, season: { year: 2025 } }, { ...log, names: ['goalAssists'] }, now)!;
    expect(player.goals).toBeUndefined(); expect(player.assists).toBeUndefined();
    expect(player.matches?.[0].goals).toBeUndefined(); expect(playerContribution(player.matches![0])).toBeUndefined();
    expect(playerScoredRecently(player, now)).toBe(false);
    expect(normalizePlayerMatches({ ...log, filters: [] }, '86', 2026, 'esp.1', now)).toBeUndefined();
    expect(normalizePlayerMatches({ ...log, events: { ...log.events, a: { ...log.events.a, gameDate: '2026-10-15T14:00Z' } } }, '86', 2026, 'esp.1', now)?.map(m => m.id)).toEqual(['b']);
    expect(playerContribution({ ...player.matches![0], goals: 0, assists: 0 })).toBe(false);
    expect(playerContribution({ ...player.matches![0], goals: 1, assists: undefined })).toBe(true);
  });
  it('uses explicit availability only, rejects unsafe links and handles the exact 24-hour badge boundary', () => {
    const player = normalizeFootballPlayer({ ...profile, athlete: { ...profile.athlete, headshot: { href: 'javascript:bad' }, status: { type: 'suspended' }, links: [{ rel: ['stats', 'desktop'], href: 'https://evil.test/' }] } }, roster, log, now)!;
    expect(player.availability).toBe('Suspended'); expect(player.link).toBeUndefined(); expect(player.photo).toBeUndefined();
    expect(normalizeFootballPlayer({ ...profile, athlete: { ...profile.athlete, status: { name: 'Injured' } } }, undefined, undefined, now)?.availability).toBe('Injured');
    expect(playerScoredRecently(player, Date.parse(log.events.a.gameDate) + 86400_000)).toBe(false);
    expect(playerScoredRecently(player, Date.parse(log.events.a.gameDate) - 1)).toBe(false);
  });
  it('preserves saved empty lists, removes duplicates, enforces eight and validates snapshots', () => {
    expect(normalizeFootballPlayers([])).toEqual([]); expect(normalizeFootballPlayers(null)).toEqual(DEFAULT_FOOTBALL_PLAYERS);
    expect(normalizeFootballPlayers([...DEFAULT_FOOTBALL_PLAYERS, ...DEFAULT_FOOTBALL_PLAYERS])).toHaveLength(5);
    expect(normalizeFootballPlayers(Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: `Player ${i}` })))).toHaveLength(8);
    expect(isFootballPlayersSnapshot({ source: 'ESPN', players: [{ ...normalizeFootballPlayer(profile, roster, log, now), goals: -1 }], unavailable: [] })).toBe(false);
  });
  it('round trips empty player choices in backups and leaves old backups unchanged', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, []);
    expect(parseLifeCalcBackup(backup).footballPlayers).toEqual([]);
    const old = { ...backup, schemaVersion: 10 } as Record<string, unknown>; delete old['lifecalc.football.favoritePlayers'];
    expect(parseLifeCalcBackup(old).footballPlayers).toBeNull();
  });
});

 describe('extended season player statistics',()=>{
  it('reads the season roster totals without inferring minutes from appearances',()=>{
    const extended={...roster,athletes:[{...roster.athletes[0],statistics:{splits:{categories:[{stats:[{name:'appearances',value:10},{name:'yellowCards',value:0},{name:'totalShots',value:35},{name:'shotsOnTarget',value:18}]}]}}}]};
    const p=normalizeFootballPlayer(profile,extended,log,now)!;
    expect(p).toMatchObject({appearances:10,yellowCards:0,totalShots:35,shotsOnTarget:18});expect(p.minutesPlayed).toBeUndefined();expect(isFootballPlayer(p)).toBe(true);
    expect(normalizeFootballPlayer(profile,{...extended,season:{year:2025}},log,now)?.appearances).toBeUndefined();
  });
  it('accepts old caches and rejects invalid new totals',()=>{
    const p=normalizeFootballPlayer(profile,roster,log,now)!;expect(isFootballPlayer(p)).toBe(true);
    for(const key of ['appearances','minutesPlayed','yellowCards','totalShots','shotsOnTarget']){expect(isFootballPlayer({...p,[key]:-1})).toBe(false);expect(isFootballPlayer({...p,[key]:1.5})).toBe(false);expect(isFootballPlayer({...p,[key]:0})).toBe(true);}
  });
});

it('selects the next club fixture by ID, excluding completed, live and past games',()=>{
 const p={...normalizeFootballPlayer(profile,roster,log,now)!,team:{id:'86',name:'Real Madrid'}};
 const fixture={id:'next',competition:'esp.1',date:'2026-10-14T17:00Z',timeConfirmed:true,home:{id:'86',name:'Real Madrid'},away:{id:'1',name:'Opponent'},state:'pre' as const,status:'Upcoming'};
 expect(nextFootballPlayerMatch(p,[{...fixture,id:'past',date:'2026-10-10T17:00Z'},{...fixture,id:'post',state:'post'},{...fixture,id:'live',state:'in'},fixture,{...fixture,id:'later',date:'2026-10-15T17:00Z'}],now)?.id).toBe('next');
 expect(nextFootballPlayerMatch({...p,team:{name:'Real Madrid'}},[fixture],now)).toBeUndefined();
});

it('collects yellow-card games from the full season log rather than only five recent matches',()=>{
 const cardLog={...log,names:['yellowCards','totalGoals','goalAssists'],events:Object.fromEntries(Array.from({length:7},(_,i)=>['card-'+i,{...log.events.a,gameDate:new Date(now-i*86400000-1000).toISOString(),opponent:{displayName:'Opponent '+i}}])),seasonTypes:[{categories:[{type:'event',events:Array.from({length:7},(_,i)=>({eventId:'card-'+i,stats:[i===6?'1':'0','0','0']}))}]}]};
 const cardRoster={...roster,athletes:[{...roster.athletes[0],statistics:{splits:{categories:[{stats:[{name:'yellowCards',value:1}]}]}}}]};const player=normalizeFootballPlayer(profile,cardRoster,cardLog,now)!;
 expect(player.matches).toHaveLength(5);expect(player.yellowCardMatches).toMatchObject([{id:'card-6',opponent:'Opponent 6',yellowCards:1}]);expect(player.yellowCardHistoryComplete).toBe(true);expect(isFootballPlayer(player)).toBe(true);
 const missing=normalizeFootballPlayer(profile,cardRoster,{...cardLog,names:['totalGoals','goalAssists']},now)!;expect(missing.yellowCardHistoryComplete).toBe(false);
 expect(normalizeFootballPlayer(profile,cardRoster,{...cardLog,filters:[{name:'season',value:'2025'}]},now)?.yellowCardMatches).toBeUndefined();
});

it('merges European club matches into recent form while keeping yellow-card history domestic-only', () => {
  const domesticLog = {
    ...log,
    filters: [...log.filters, { name: 'league', value: 'esp.1', options: [{ value: 'esp.1' }, { value: 'uefa.champions' }] }],
    events: {
      ...log.events,
      a: { ...log.events.a, leagueShortName: 'LALIGA' },
      b: { ...log.events.b, leagueShortName: 'LALIGA' },
    },
  };
  const uclLog = {
    names: ['totalGoals', 'goalAssists', 'yellowCards'],
    filters: [{ name: 'season', value: '2026' }, { name: 'team', value: '86' }, { name: 'league', value: 'esp.1', options: [{ value: 'esp.1' }, { value: 'uefa.champions' }] }],
    events: {
      ucl1: { gameDate: '2026-10-13T10:00Z', opponent: { displayName: 'PSV Eindhoven' }, team: { id: '86' }, homeTeamId: '86', homeTeamScore: '5', awayTeamScore: '1', gameResult: 'W', leagueAbbreviation: 'UEFA Champions League' },
    },
    seasonTypes: [{ categories: [{ type: 'event', events: [{ eventId: 'ucl1', stats: ['2', '1', '1'] }] }] }],
  };
  const cardRoster = { ...roster, athletes: [{ ...roster.athletes[0], statistics: { splits: { categories: [{ stats: [{ name: 'yellowCards', value: 0 }] }] } } }] };
  const merged = normalizeFootballPlayer(profile, cardRoster, domesticLog, now, [{ league: 'uefa.champions', log: uclLog }])!;
  expect(merged.matches?.map(m => [m.id, m.competition])).toEqual([
    ['ucl1', 'UEFA Champions League'],
    ['a', 'LALIGA'],
    ['b', 'LALIGA'],
  ]);
  expect(merged.yellowCardMatches).toEqual([]);
  expect(isFootballPlayer(merged)).toBe(true);
});

it('does not mark fresh cache hits as cached, bypasses cache on refresh=1, and marks fallback errors as cached', async () => {
  const id = '900000002';
  let fail = false;
  let profileCalls = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (fail) throw new Error('ESPN unavailable');
    if (url.includes('thesportsdb.com')) throw new Error('Photo service unavailable');
    if (url.includes('/roster')) return Response.json({ ...roster, athletes: [{ ...roster.athletes[0], id }] });
    if (url.includes('/gamelog')) return Response.json(log);
    profileCalls++;
    return Response.json({ ...profile, athlete: { ...profile.athlete, id } });
  }));

  const first = await (await handleFootballPlayersRequest(new Request(`http://localhost/api/football/players?ids=${id}`))).json();
  expect(first.players[0].cached).toBeUndefined();
  expect(profileCalls).toBe(1);

  const second = await (await handleFootballPlayersRequest(new Request(`http://localhost/api/football/players?ids=${id}`))).json();
  expect(second.players[0].cached).toBeUndefined();
  expect(profileCalls).toBe(1);

  const refreshed = await (await handleFootballPlayersRequest(new Request(`http://localhost/api/football/players?ids=${id}&refresh=1`))).json();
  expect(refreshed.players[0].cached).toBeUndefined();
  expect(profileCalls).toBe(2);

  fail = true;
  const fallback = await (await handleFootballPlayersRequest(new Request(`http://localhost/api/football/players?ids=${id}&refresh=1`))).json();
  expect(fallback.players[0].cached).toBe(true);
  expect(fallback.players[0].error).toContain('saved stats');
});
