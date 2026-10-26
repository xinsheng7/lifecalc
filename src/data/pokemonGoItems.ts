// Bag items from https://pokemongo.fandom.com/wiki/Items (reviewed 17 Oct 2026).
// Encounter-only balls, unused items and the retired EX Raid Pass are excluded.
export const POKEMON_GO_ITEMS_SOURCE = 'https://pokemongo.fandom.com/wiki/Items';

export const POKEMON_GO_ITEM_GROUPS = [
  { id: 'balls', name: 'Poké Balls', items: [
    ['poke-ball', 'Poké Ball'], ['great-ball', 'Great Ball'],
    ['ultra-ball', 'Ultra Ball'], ['master-ball', 'Master Ball'],
  ] },
  { id: 'healing', name: 'Potions & revives', items: [
    ['potion', 'Potion'], ['super-potion', 'Super Potion'],
    ['hyper-potion', 'Hyper Potion'], ['max-potion', 'Max Potion'],
    ['revive', 'Revive'], ['max-revive', 'Max Revive'],
  ] },
  { id: 'berries', name: 'Berries & buddy', items: [
    ['razz-berry', 'Razz Berry'], ['nanab-berry', 'Nanab Berry'],
    ['pinap-berry', 'Pinap Berry'], ['golden-razz-berry', 'Golden Razz Berry'],
    ['silver-pinap-berry', 'Silver Pinap Berry'], ['poffin', 'Poffin'],
  ] },
  { id: 'boosts', name: 'Incense, lures & boosts', items: [
    ['incense', 'Incense'], ['daily-adventure-incense', 'Daily Adventure Incense'],
    ['mystery-box', 'Mystery Box'], ['coin-bag', 'Coin Bag'],
    ['lucky-egg', 'Lucky Egg'], ['star-piece', 'Star Piece'],
    ['lure-module', 'Lure Module'], ['glacial-lure-module', 'Glacial Lure Module'],
    ['mossy-lure-module', 'Mossy Lure Module'], ['magnetic-lure-module', 'Magnetic Lure Module'],
    ['rainy-lure-module', 'Rainy Lure Module'], ['golden-lure-module', 'Golden Lure Module'],
  ] },
  { id: 'battle', name: 'Raids & battles', items: [
    ['raid-pass', 'Raid Pass'], ['premium-battle-pass', 'Premium Battle Pass'],
    ['remote-raid-pass', 'Remote Raid Pass'], ['max-particle-pack', 'Max Particle Pack'],
    ['max-mushroom', 'Max Mushroom'], ['fast-tm', 'Fast TM'],
    ['charged-tm', 'Charged TM'], ['elite-fast-tm', 'Elite Fast TM'],
    ['elite-charged-tm', 'Elite Charged TM'], ['meteorite', 'Meteorite'],
    ['mysterious-component', 'Mysterious Component'], ['rocket-radar', 'Rocket Radar'],
    ['super-rocket-radar', 'Super Rocket Radar'], ['shadow-shard', 'Shadow Shard'],
    ['purified-gem', 'Purified Gem'],
  ] },
  { id: 'evolution', name: 'Evolution & training', items: [
    ['rare-candy', 'Rare Candy'], ['rare-candy-xl', 'Rare Candy XL'],
    ['sun-stone', 'Sun Stone'], ['kings-rock', "King's Rock"],
    ['metal-coat', 'Metal Coat'], ['dragon-scale', 'Dragon Scale'],
    ['up-grade', 'Up-Grade'], ['sinnoh-stone', 'Sinnoh Stone'],
    ['unova-stone', 'Unova Stone'], ['gimmighoul-coins', 'Gimmighoul Coins'],
    ['sweet-apple', 'Sweet Apple'], ['tart-apple', 'Tart Apple'],
    ['syrupy-apple', 'Syrupy Apple'], ['silver-bottle-cap', 'Silver Bottle Cap'],
    ['gold-bottle-cap', 'Gold Bottle Cap'],
  ] },
  { id: 'incubators', name: 'Egg incubators', items: [
    ['infinite-incubator', 'Egg Incubator ∞'], ['egg-incubator', 'Egg Incubator'],
    ['super-incubator', 'Super Incubator'],
  ] },
  { id: 'other', name: 'Other items & key items', items: [
    ['gift', 'Gift'], ['sponsored-gift', 'Sponsored Gift'], ['stickers', 'Stickers'],
    ['camera', 'Camera'], ['zygarde-cube', 'Zygarde Cube'],
    ['explorer-gadget', 'Explorer Gadget'], ['link-holder', 'Link Holder'],
    ['team-medallion', 'Team Medallion'], ['tickets', 'Tickets'], ['lucky-trinket', 'Lucky Trinket'],
  ] },
] as const;
