// Reviewed 17 Oct 2026. Gifts/stickers are excluded by the Help Center;
// other exclusions follow the game's ignoreInventorySpace flags. The Zygarde
// Cube is a virtual holder for cells, rather than a counted inventory item.
// Camera uses the current game flag, which supersedes older wiki descriptions.
// https://niantic.helpshift.com/hc/en/6-pokemon-go/faq/3049-available-items-your-bag/
// https://github.com/PokeMiners/game_masters/blob/master/latest/latest.json
// https://gaming.stackexchange.com/questions/345727/what-items-in-pok%C3%A9mon-go-count-against-item-storage-limit
export const POKEMON_GO_NO_SPACE_ITEMS = [
  'gift', 'sponsored-gift', 'stickers', 'daily-adventure-incense',
  'gimmighoul-coins', 'zygarde-cube', 'explorer-gadget', 'link-holder',
  'meteorite', 'sweet-apple', 'tart-apple', 'syrupy-apple',
  'silver-bottle-cap', 'gold-bottle-cap', 'camera',
] as const;

export const POKEMON_GO_BAG_RULES_SOURCE = 'https://github.com/PokeMiners/game_masters/blob/master/latest/latest.json';
