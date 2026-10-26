import { describe, expect, it } from 'vitest';
import { POKEMON_GO_ITEM_GROUPS } from '@/src/data/pokemonGoItems';
import { calculatePokemonGoBagSummary, formatPokemonGoBag, normalizePokemonGoBag, POKEMON_GO_BAG_KEY } from '@/src/state/pokemonGoBag';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE } from '@/src/state/defaults';

describe('Pokémon GO bag data', () => {
  it('reproduces the reported inventory and counts omitted incubators without an arbitrary adjustment', () => {
    const bag = { capacity: 1250,
      'poke-ball': 6, 'great-ball': 26, 'ultra-ball': 42,
      'max-potion': 184, revive: 21, 'max-revive': 66,
      'nanab-berry': 1, 'pinap-berry': 99, 'golden-razz-berry': 253, 'silver-pinap-berry': 128,
      incense: 30, 'daily-adventure-incense': 1, 'lucky-egg': 16, 'star-piece': 23,
      'lure-module': 21, 'glacial-lure-module': 1, 'mossy-lure-module': 2, 'magnetic-lure-module': 1,
      'raid-pass': 1, 'premium-battle-pass': 8, 'fast-tm': 50, 'charged-tm': 34,
      'elite-fast-tm': 1, 'super-rocket-radar': 2, 'shadow-shard': 1, 'purified-gem': 10,
      'rare-candy': 84, 'rare-candy-xl': 48, 'sun-stone': 7, 'kings-rock': 8, 'metal-coat': 7,
      'dragon-scale': 6, 'up-grade': 10, 'sinnoh-stone': 10, 'unova-stone': 15,
      'gimmighoul-coins': 120, gift: 35,
    };
    expect(calculatePokemonGoBagSummary(bag)).toEqual({ totalItems: 1378n, usedSpace: 1222n, spaceLeft: 28n, overCapacity: 0n });
    // A hypothetical 29 counted incubators would explain the reported 1251.
    // Actual incubator quantities must still be supplied by the user.
    expect(calculatePokemonGoBagSummary({ ...bag, 'infinite-incubator': 1, 'egg-incubator': 28 }))
      .toEqual({ totalItems: 1407n, usedSpace: 1251n, spaceLeft: 0n, overCapacity: 1n });
  });

  it('shows unknown remaining space until capacity is entered and counts no unentered items', () => {
    expect(calculatePokemonGoBagSummary({})).toEqual({ totalItems: 0n, usedSpace: 0n, spaceLeft: null, overCapacity: 0n });
    expect(calculatePokemonGoBagSummary({ capacity: 350 }).spaceLeft).toBe(350n);
  });

  it('totals every entered quantity but excludes gifts, stickers and coins from space used', () => {
    const bag = { capacity: 100, 'poke-ball': 60, potion: 5, gift: 20, stickers: 4, 'gimmighoul-coins': 999 };
    expect(calculatePokemonGoBagSummary(bag)).toEqual({ totalItems: 1088n, usedSpace: 65n, spaceLeft: 35n, overCapacity: 0n });
    const text = formatPokemonGoBag(bag);
    expect(text).toContain('Total items: 1088\nBag space used: 65\nBag space left: 35');
    expect(text).toContain('Gift: 20');
  });

  it('applies current key item and evolution exceptions while counting incubators, boxes and passes', () => {
    expect(calculatePokemonGoBagSummary({ camera: 1, 'infinite-incubator': 1, 'mystery-box': 1,
      'coin-bag': 1, 'zygarde-cube': 1, 'link-holder': 1, 'explorer-gadget': 1, meteorite: 2,
      'sweet-apple': 3, 'tart-apple': 4, 'syrupy-apple': 5, 'silver-bottle-cap': 6,
      'gold-bottle-cap': 7, 'daily-adventure-incense': 1, tickets: 1, 'raid-pass': 1,
    })).toEqual({ totalItems: 37n, usedSpace: 5n, spaceLeft: null, overCapacity: 0n });
  });

  it('handles a full and overfilled bag without hiding how far it is over capacity', () => {
    expect(calculatePokemonGoBagSummary({ capacity: 50, 'poke-ball': 50 })).toEqual({ totalItems: 50n, usedSpace: 50n, spaceLeft: 0n, overCapacity: 0n });
    expect(calculatePokemonGoBagSummary({ capacity: 50, 'poke-ball': 55 })).toEqual({ totalItems: 55n, usedSpace: 55n, spaceLeft: 0n, overCapacity: 5n });
    expect(formatPokemonGoBag({ capacity: 50, 'poke-ball': 55 })).toContain('Over capacity by: 5');
  });

  it('keeps large integer totals exact and ignores invalid quantities', () => {
    expect(calculatePokemonGoBagSummary({ 'poke-ball': Number.MAX_SAFE_INTEGER, 'great-ball': 2 }).totalItems).toBe(9007199254740993n);
    expect(calculatePokemonGoBagSummary(normalizePokemonGoBag({ capacity: 100, 'poke-ball': -1, potion: 1.5, gift: '20' })).totalItems).toBe(0n);
  });

  it('rejects corrupt quantities and excludes unknown items without losing valid counts', () => {
    expect(normalizePokemonGoBag({ 'poke-ball': 120, 'great-ball': -5, 'potion': 1.5,
      'max-potion': Infinity, 'revive': '20', 'master-ball': Number.MAX_SAFE_INTEGER + 1, 'unknown': 99 })).toEqual({ 'poke-ball': 120 });
    const names = POKEMON_GO_ITEM_GROUPS.flatMap(group => group.items.map(([id]) => id));
    expect(new Set(names).size).toBe(names.length);
    expect(formatPokemonGoBag({ 'poke-ball': 120 })).toContain('Great Ball: 0');
  });

  it('backs up bag quantities and preserves them when importing older backups', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE);
    backup[POKEMON_GO_BAG_KEY] = { capacity: 2000, 'poke-ball': 321, 'rare-candy': 7 };
    expect(parseLifeCalcBackup(backup).pokemonGoBag).toEqual(backup[POKEMON_GO_BAG_KEY]);
    const oldBackup = { ...backup, schemaVersion: 11 } as Record<string, unknown>;
    delete oldBackup[POKEMON_GO_BAG_KEY];
    expect(parseLifeCalcBackup(oldBackup).pokemonGoBag).toBeNull();
    expect(() => parseLifeCalcBackup({ ...backup, [POKEMON_GO_BAG_KEY]: { 'poke-ball': -1 } })).toThrow('item bag');
  });

  it('preserves old quantities and only includes a valid bag size in shared text', () => {
    expect(normalizePokemonGoBag({ 'poke-ball': 120 })).toEqual({ 'poke-ball': 120 });
    expect(formatPokemonGoBag({ capacity: 2000, 'poke-ball': 120 })).toContain('Pokémon GO item bag\nBag size: 2000');
    for (const capacity of [0, -1, 1.5, Infinity, '2000']) {
      expect(normalizePokemonGoBag({ capacity, 'poke-ball': 120 })).toEqual({ 'poke-ball': 120 });
    }
    expect(formatPokemonGoBag({ 'poke-ball': 120 })).not.toContain('Bag size:');
  });
});
