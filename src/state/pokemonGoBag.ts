import { POKEMON_GO_ITEM_GROUPS } from '@/src/data/pokemonGoItems';
import { POKEMON_GO_NO_SPACE_ITEMS } from '@/src/data/pokemonGoBagRules';

export const POKEMON_GO_BAG_KEY = 'lifecalc.pokemonGoBag';
type PokemonGoItemId = (typeof POKEMON_GO_ITEM_GROUPS)[number]['items'][number][0];
export type PokemonGoBag = Partial<Record<PokemonGoItemId, number>> & { capacity?: number };
export const DEFAULT_POKEMON_GO_BAG: PokemonGoBag = {};
const itemIds = new Set<string>(POKEMON_GO_ITEM_GROUPS.flatMap(group => group.items.map(([id]) => id)));
const noSpaceItems = new Set<string>(POKEMON_GO_NO_SPACE_ITEMS);

function isValidBagEntry([id, quantity]: [string, unknown]) {
  return (itemIds.has(id) || id === 'capacity') && typeof quantity === 'number'
    && Number.isSafeInteger(quantity) && quantity >= (id === 'capacity' ? 1 : 0);
}

export function isPokemonGoBag(value: unknown): value is PokemonGoBag {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.entries(value).every(isValidBagEntry);
}

export function normalizePokemonGoBag(value: unknown): PokemonGoBag {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(isValidBagEntry));
}

export function calculatePokemonGoBagSummary(bag: PokemonGoBag) {
  const quantities = normalizePokemonGoBag(bag);
  // Sum exact integers even when several individually valid quantities exceed
  // Number.MAX_SAFE_INTEGER in total. Only the saved inputs remain numbers.
  let totalItems = 0n;
  let usedSpace = 0n;
  for (const group of POKEMON_GO_ITEM_GROUPS) {
    for (const [id] of group.items) {
      const quantity = BigInt(quantities[id] ?? 0);
      totalItems += quantity;
      if (!noSpaceItems.has(id)) usedSpace += quantity;
    }
  }
  const remaining = quantities.capacity === undefined ? null : BigInt(quantities.capacity) - usedSpace;
  return { totalItems, usedSpace,
    spaceLeft: remaining === null ? null : remaining > 0n ? remaining : 0n,
    overCapacity: remaining !== null && remaining < 0n ? -remaining : 0n };
}

export function formatPokemonGoBag(bag: PokemonGoBag): string {
  const quantities = normalizePokemonGoBag(bag);
  const summary = calculatePokemonGoBagSummary(quantities);
  const heading = ['Pokémon GO item bag', ...(quantities.capacity ? [`Bag size: ${quantities.capacity}`] : []),
    `Total items: ${summary.totalItems}`, `Bag space used: ${summary.usedSpace}`,
    ...(summary.spaceLeft === null ? [] : [`Bag space left: ${summary.spaceLeft}`]),
    ...(summary.overCapacity > 0n ? [`Over capacity by: ${summary.overCapacity}`] : []),
  ].join('\n');
  return [heading, ...POKEMON_GO_ITEM_GROUPS.map(group =>
    `${group.name}\n${group.items.map(([id, name]) => `${name}: ${quantities[id] ?? 0}`).join('\n')}`,
  )].join('\n\n');
}
