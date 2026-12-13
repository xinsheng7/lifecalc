export interface TypeWeakness {
  type: string;
  multiplier: number;
  isDouble: boolean;
}

const SE = 1.6;
const NVE = 0.625;
const IMMUNE = 0.390625;

// Pokémon GO defensive type matchups: defender -> { weak, resist, immune }
const DEFENSIVE_CHART: Record<string, { weak: string[]; resist: string[]; immune?: string[] }> = {
  normal: { weak: ['fighting'], resist: [], immune: ['ghost'] },
  fire: { weak: ['water', 'ground', 'rock'], resist: ['fire', 'grass', 'ice', 'bug', 'steel', 'fairy'] },
  water: { weak: ['electric', 'grass'], resist: ['fire', 'water', 'ice', 'steel'] },
  electric: { weak: ['ground'], resist: ['electric', 'flying', 'steel'] },
  grass: { weak: ['fire', 'ice', 'poison', 'flying', 'bug'], resist: ['water', 'electric', 'grass', 'ground'] },
  ice: { weak: ['fire', 'fighting', 'rock', 'steel'], resist: ['ice'] },
  fighting: { weak: ['flying', 'psychic', 'fairy'], resist: ['bug', 'rock', 'dark'] },
  poison: { weak: ['ground', 'psychic'], resist: ['grass', 'fighting', 'poison', 'bug', 'fairy'] },
  ground: { weak: ['water', 'grass', 'ice'], resist: ['poison', 'rock'], immune: ['electric'] },
  flying: { weak: ['electric', 'ice', 'rock'], resist: ['grass', 'fighting', 'bug'], immune: ['ground'] },
  psychic: { weak: ['bug', 'ghost', 'dark'], resist: ['fighting', 'psychic'] },
  bug: { weak: ['fire', 'flying', 'rock'], resist: ['grass', 'fighting', 'ground'] },
  rock: { weak: ['water', 'grass', 'fighting', 'ground', 'steel'], resist: ['normal', 'fire', 'poison', 'flying'] },
  ghost: { weak: ['ghost', 'dark'], resist: ['poison', 'bug'], immune: ['normal', 'fighting'] },
  dragon: { weak: ['ice', 'dragon', 'fairy'], resist: ['fire', 'water', 'electric', 'grass'] },
  dark: { weak: ['fighting', 'bug', 'fairy'], resist: ['ghost', 'dark'], immune: ['psychic'] },
  steel: { weak: ['fire', 'fighting', 'ground'], resist: ['normal', 'grass', 'ice', 'flying', 'psychic', 'bug', 'rock', 'dragon', 'steel', 'fairy'], immune: ['poison'] },
  fairy: { weak: ['poison', 'steel'], resist: ['fighting', 'bug', 'dark'], immune: ['dragon'] },
};

const ALL_TYPES = Object.keys(DEFENSIVE_CHART);

export function getPokemonWeaknesses(defenderTypes: string[]): TypeWeakness[] {
  const normalized = defenderTypes.map(t => t.toLowerCase().trim()).filter(t => t in DEFENSIVE_CHART);
  if (normalized.length === 0) return [];

  const weaknesses: TypeWeakness[] = [];
  for (const attackType of ALL_TYPES) {
    let multiplier = 1;
    for (const defType of normalized) {
      const entry = DEFENSIVE_CHART[defType];
      if (entry.weak.includes(attackType)) multiplier *= SE;
      else if (entry.immune?.includes(attackType)) multiplier *= IMMUNE;
      else if (entry.resist.includes(attackType)) multiplier *= NVE;
    }
    if (multiplier > 1.1) {
      weaknesses.push({
        type: attackType,
        multiplier: Number(multiplier.toFixed(2)),
        isDouble: multiplier > 2,
      });
    }
  }

  return weaknesses.sort((a, b) => b.multiplier - a.multiplier || a.type.localeCompare(b.type));
}
