import { describe, expect, it } from 'vitest';
import {
  buildPokemonGoRotations,
  findOverlappingRotations,
  formatOverlapWindow,
  getNextUpcomingRotations,
  getOverlapSpanPct,
  getPeakUpcomingOverlap,
  getRotationStatus,
  getTimelineWindow,
  packTimelineRows,
  parseRotationTime,
  shortenRotationName,
} from '@/src/utils/pokemonGoRotations';
import { getPokemonWeaknesses } from '@/src/utils/pokemonGoTypeChart';
import { createPokemonGoRotationsService } from '@/src/server/pokemonGoProxy';

const SAMPLE_EVENTS = [
  {
    eventID: 'cresselia-darkrai-5star',
    name: 'Cresselia and Darkrai in 5-star Raid Battles',
    eventType: 'raid-battles',
    start: '2026-11-16T06:00:00.000',
    end: '2026-11-24T22:00:00.000',
    link: 'https://leekduck.com/events/cresselia-darkrai/',
    extraData: {
      raidbattles: {
        bosses: [],
        shinies: [
          { name: 'Cresselia', image: 'https://cdn.leekduck.com/assets/img/pokemon_icons/pm488.s.png' },
          { name: 'Darkrai', image: 'https://cdn.leekduck.com/assets/img/pokemon_icons/pm491.s.png' },
        ],
      },
    },
  },
  {
    eventID: 'shadow-tornadus',
    name: 'Shadow Tornadus (Incarnate Forme) in Shadow Raids',
    eventType: 'raid-battles',
    start: '2026-11-16T06:00:00.000',
    end: '2026-12-01T22:00:00.000',
    link: 'https://leekduck.com/events/shadow-tornadus/',
    extraData: {
      raidbattles: {
        bosses: [{ name: 'Tornadus (Incarnate)', image: 'https://cdn.leekduck.com/assets/img/pokemon_icons/pm641.png', canBeShiny: false }],
        shinies: [],
      },
    },
  },
  {
    eventID: 'deoxys-5star',
    name: 'Deoxys (Normal, Defense, Attack, and Speed Formes) in 5-star Raid Battles',
    eventType: 'raid-battles',
    start: '2026-11-25T06:00:00.000',
    end: '2026-12-01T22:00:00.000',
    link: 'https://leekduck.com/events/deoxys/',
    extraData: {
      raidbattles: {
        bosses: [{ name: 'Deoxys (Normal)', image: 'https://cdn.leekduck.com/assets/img/pokemon_icons/pm386.png', canBeShiny: true }],
      },
    },
  },
  {
    eventID: 'deoxys-raid-hour',
    name: 'Deoxys (Normal, Defense, Attack, and Speed Formes) Raid Hour',
    eventType: 'raid-hour',
    start: '2026-11-25T18:00:00.000',
    end: '2026-11-25T19:00:00.000',
    link: 'https://leekduck.com/events/deoxys-raid-hour/',
  },
  {
    eventID: 'mega-banette',
    name: 'Mega Banette in Mega Raids',
    eventType: 'raid-battles',
    start: '2026-11-16T06:00:00.000',
    end: '2026-11-24T22:00:00.000',
    link: 'https://leekduck.com/events/mega-banette/',
    extraData: {
      raidbattles: {
        bosses: [{ name: 'Mega Banette', image: 'https://cdn.leekduck.com/assets/img/pokemon_icons/pm354.fMEGA.png', canBeShiny: true }],
      },
    },
  },
  {
    eventID: 'clefable-super-mega',
    name: 'Clefable Super Mega Raid Day',
    eventType: 'raid-day',
    start: '2026-11-28T14:00:00.000',
    end: '2026-11-28T17:00:00.000',
    link: 'https://leekduck.com/events/clefable-super-mega/',
  },
  {
    eventID: 'max-monday-espurr',
    name: 'Dynamax Espurr during Max Monday',
    eventType: 'max-mondays',
    start: '2026-11-23T06:00:00.000',
    end: '2026-11-23T21:00:00.000',
    link: 'https://leekduck.com/events/max-monday-espurr/',
  },
  {
    eventID: 'dynamax-trails',
    name: 'Dynamax Trails',
    eventType: 'event',
    start: '2026-11-16T10:00:00.000',
    end: '2026-11-23T20:00:00.000',
    link: 'https://leekduck.com/events/dynamax-trails/',
  },
  {
    eventID: 'spotlight-excluded',
    name: 'Noibat Spotlight Hour',
    eventType: 'pokemon-spotlight-hour',
    start: '2026-11-26T18:00:00.000',
    end: '2026-11-26T19:00:00.000',
    link: 'https://leekduck.com/events/noibat/',
  },
  {
    eventID: 'null-dates-excluded',
    name: 'Mystery Max Battle',
    eventType: 'max-battles',
    start: null,
    end: null,
  },
];

const SAMPLE_RAIDS = [
  {
    name: 'Cresselia',
    tier: '5-Star Raids',
    canBeShiny: true,
    types: [{ name: 'psychic' }],
    combatPower: { normal: { min: 1555, max: 1633 }, boosted: { min: 1944, max: 2041 } },
    boostedWeather: [{ name: 'windy' }],
    image: 'https://cdn.leekduck.com/assets/img/pokemon_icons/pm488.icon.png',
  },
  {
    name: 'Mega Banette',
    tier: 'Mega Raids',
    canBeShiny: true,
    types: [{ name: 'ghost' }],
    combatPower: { normal: { min: 1249, max: 1313 }, boosted: { min: 1561, max: 1642 } },
    boostedWeather: [{ name: 'fog' }],
    image: 'https://cdn.leekduck.com/assets/img/pokemon_icons/pm354.fMEGA.icon.png',
  },
  {
    name: 'Alolan Meowth',
    tier: '1-Star Raids',
    canBeShiny: true,
    types: [{ name: 'dark' }],
  },
];

describe('Pokémon GO rotation timeline utilities', () => {
  it('classifies 5-Star, Mega, and Max Spot events while excluding unrelated or undated events', () => {
    const { rotations, currentBosses } = buildPokemonGoRotations(SAMPLE_EVENTS, SAMPLE_RAIDS);
    expect(currentBosses.map(b => b.name)).toEqual(['Cresselia', 'Mega Banette']);
    expect(rotations.map(r => [r.id, r.category, r.subType])).toEqual([
      ['cresselia-darkrai-5star', 'five-star', 'five-star-rotation'],
      ['mega-banette', 'mega', 'mega-rotation'],
      ['shadow-tornadus', 'five-star', 'shadow-raid'],
      ['dynamax-trails', 'max-spots', 'max-event'],
      ['max-monday-espurr', 'max-spots', 'max-monday'],
      ['deoxys-5star', 'five-star', 'five-star-rotation'],
      ['deoxys-raid-hour', 'five-star', 'raid-hour'],
      ['clefable-super-mega', 'mega', 'super-mega-day'],
    ]);
  });

  it('enriches 5-Star raid events with CP ranges and types from raids.json when event bosses[] is empty', () => {
    const { rotations } = buildPokemonGoRotations(SAMPLE_EVENTS, SAMPLE_RAIDS);
    const cresseliaEvent = rotations.find(r => r.id === 'cresselia-darkrai-5star')!;
    expect(cresseliaEvent.bosses).toHaveLength(2);
    expect(cresseliaEvent.bosses[0]).toMatchObject({
      name: 'Cresselia',
      canBeShiny: true,
      types: ['psychic'],
      combatPower: { normal: { min: 1555, max: 1633 }, boosted: { min: 1944, max: 2041 } },
    });
    expect(shortenRotationName('Deoxys (Normal, Defense, Attack, and Speed Formes) in 5-star Raid Battles')).toBe('Deoxys (All 4 Formes)');
    expect(shortenRotationName('Dynamax Espurr during Max Monday')).toBe('Dynamax Espurr (Max Mon)');
  });

  it('packs overlapping rotations into stacked sub-rows while reusing rows for sequential rotations', () => {
    const { rotations } = buildPokemonGoRotations(SAMPLE_EVENTS, SAMPLE_RAIDS);
    const fiveStar = rotations.filter(r => r.category === 'five-star');
    const nowMs = parseRotationTime('2026-11-22T14:00:00.000');
    const window = getTimelineWindow(nowMs, '2w', rotations);
    const packed = packTimelineRows(fiveStar, window.startMs, window.endMs);

    expect(packed.rowCount).toBe(3);
    const byId = new Map(packed.bars.map(b => [b.rotation.id, b]));
    // Cresselia (Nov 16-24) and Shadow Tornadus (Nov 16-Dec 1) overlap -> different rows
    expect(byId.get('cresselia-darkrai-5star')!.row).not.toBe(byId.get('shadow-tornadus')!.row);
    // Deoxys 5-Star (Nov 25-Dec 1) starts after Cresselia ends (Nov 24) -> can reuse Cresselia's row
    expect(byId.get('deoxys-5star')!.row).toBe(byId.get('cresselia-darkrai-5star')!.row);
    // Deoxys Raid Hour (Nov 25 18:00-19:00) overlaps both Deoxys 5-Star and Shadow Tornadus -> row 2
    expect(byId.get('deoxys-raid-hour')!.row).toBe(2);
    expect(byId.get('deoxys-raid-hour')!.isShort).toBe(true);
    expect(byId.get('cresselia-darkrai-5star')!.isShort).toBe(false);
    expect(byId.get('cresselia-darkrai-5star')!.clippedLeft).toBe(true);
  });

  it('ignores past days for peak overlap and sorts overlapping events by Live -> Upcoming -> Ended', () => {
    const withEndedEvent = [
      ...SAMPLE_EVENTS,
      {
        eventID: 'eternamax-ended',
        name: 'Eternamax Eternatus Returns',
        eventType: 'max-battles',
        start: '2026-11-21T11:00:00.000',
        end: '2026-11-21T14:00:00.000',
        link: 'https://leekduck.com/events/eternamax/',
      },
    ];
    const { rotations } = buildPokemonGoRotations(withEndedEvent, SAMPLE_RAIDS);
    const nowMs = parseRotationTime('2026-11-22T14:00:00.000');
    const window = getTimelineWindow(nowMs, '2w', rotations);

    // Both Sat 21 Nov (past) and Mon 23 Nov (upcoming) have 5 events; peak upcoming MUST pick Mon 23 Nov.
    expect(window.days[0].key).toBe('2026-11-21');
    expect(window.days[0].isPast).toBe(true);
    expect(window.days[0].overlapCount).toBe(5);
    const peak = getPeakUpcomingOverlap(window.days);
    expect(peak?.count).toBe(5);
    expect(peak?.day.key).toBe('2026-11-23');

    const cresselia = rotations.find(r => r.id === 'cresselia-darkrai-5star')!;
    const overlapping = findOverlappingRotations(cresselia, rotations, nowMs);
    const statuses = overlapping.map(r => getRotationStatus(r, nowMs));
    // Live items come first, then upcoming, then ended last
    expect(statuses).toEqual(['active', 'active', 'active', 'upcoming', 'ended']);
    expect(overlapping[overlapping.length - 1].id).toBe('eternamax-ended');

    const espurr = rotations.find(r => r.id === 'max-monday-espurr')!;
    expect(formatOverlapWindow(cresselia, espurr)).toContain('23 Nov');
    // Mega Banette overlaps 100% of Cresselia; Espurr overlaps only a short slice near the end
    const megaBanette = rotations.find(r => r.id === 'mega-banette')!;
    expect(getOverlapSpanPct(cresselia, megaBanette)).toEqual({ leftPct: 0, widthPct: 100 });
    const espurrSpan = getOverlapSpanPct(cresselia, espurr);
    expect(espurrSpan.leftPct).toBeGreaterThan(70);
    expect(espurrSpan.widthPct).toBeLessThan(20);
  });

  it('includes all rotations tied at the same upcoming start time in Next up', () => {
    const withTiedMega = [
      ...SAMPLE_EVENTS,
      {
        eventID: 'mega-metagross',
        name: 'Mega Metagross in Mega Raids',
        eventType: 'raid-battles',
        start: '2026-11-25T06:00:00.000',
        end: '2026-12-01T22:00:00.000',
        link: 'https://leekduck.com/events/mega-metagross/',
      },
    ];
    const { rotations } = buildPokemonGoRotations(withTiedMega, SAMPLE_RAIDS);
    const nowMs = parseRotationTime('2026-11-22T14:00:00.000');
    const nextUp = getNextUpcomingRotations(rotations, nowMs, 2);
    // 1st distinct start: 23 Nov (Espurr); 2nd distinct start: 25 Nov 6am (Deoxys AND Mega Metagross)
    expect(nextUp.map(r => r.id)).toEqual(['max-monday-espurr', 'deoxys-5star', 'mega-metagross']);
  });

  it('computes accurate Pokémon GO single and double type weaknesses', () => {
    expect(getPokemonWeaknesses(['psychic']).map(w => w.type)).toEqual(['bug', 'dark', 'ghost']);
    // Steel/Psychic (Mega Metagross): Poison is double-resisted by Steel, so NOT a weakness
    expect(getPokemonWeaknesses(['steel', 'psychic']).map(w => w.type)).toEqual(['dark', 'fire', 'ghost', 'ground']);
    // Rock/Dark (Tyranitar): Fighting is a 2x double weakness (2.56x in GO)
    const tyranitar = getPokemonWeaknesses(['rock', 'dark']);
    expect(tyranitar[0]).toEqual({ type: 'fighting', multiplier: 2.56, isDouble: true });
  });

  it('caches snapshots, supports refresh=1, rejects invalid requests, and falls back to cached data on error', async () => {
    let calls = 0;
    let shouldFail = false;
    let currentTime = Date.parse('2026-11-22T06:00:00.000Z');
    const fakeFetch = (async (input: string | URL | Request) => {
      calls++;
      if (shouldFail) return new Response('upstream error', { status: 503 });
      const url = String(input);
      if (url.includes('raids.json')) return Response.json(SAMPLE_RAIDS);
      return Response.json(SAMPLE_EVENTS);
    }) as typeof fetch;

    const handler = createPokemonGoRotationsService(fakeFetch, () => currentTime);

    expect((await handler(new Request('http://localhost/api/pokemon-go/rotations', { method: 'POST' }))).status).toBe(405);
    expect((await handler(new Request('http://localhost/api/pokemon-go/rotations?foo=bar'))).status).toBe(400);

    const first = await handler(new Request('http://localhost/api/pokemon-go/rotations'));
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson.cached).toBe(false);
    expect(firstJson.rotations).toHaveLength(8);
    expect(calls).toBe(2);

    // Within 15 min -> served from cache without refetching
    const second = await handler(new Request('http://localhost/api/pokemon-go/rotations'));
    expect((await second.json()).cached).toBe(true);
    expect(calls).toBe(2);

    // Force refresh while upstream fails -> returns cached snapshot with warning
    shouldFail = true;
    currentTime += 1000;
    const third = await handler(new Request('http://localhost/api/pokemon-go/rotations?refresh=1'));
    expect(third.status).toBe(200);
    const thirdJson = await third.json();
    expect(thirdJson.cached).toBe(true);
    expect(thirdJson.warning).toContain('Could not refresh');
  });
});
