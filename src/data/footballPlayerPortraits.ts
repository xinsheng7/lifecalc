// User-selected originals are served locally; Yamal retains the official portrait.
// ESPN remains the source of statistics. Unknown identities have no fallback.
export interface FootballPlayerPortrait { url: string; source: string; sourceUrl?: string; supplied?: boolean; scale?: number; origin?: string }
export const FOOTBALL_PLAYER_PORTRAITS: Readonly<Record<string, FootballPlayerPortrait>> = {
  '296395': { url: '/football/players/cole-palmer.png', source: 'Your selected photo', supplied: true, scale: 1.2, origin: 'center top' },
  '142200': { url: '/football/players/harry-kane.png', source: 'Your selected photo', supplied: true, scale: 2.7, origin: 'center top' },
  '231388': { url: '/football/players/kylian-mbappe.png', source: 'Your selected photo', supplied: true, scale: 1.7, origin: 'center top' },
  '362150': { url: 'https://www.fcbarcelona.com/photo-resources/2026/07/21/d8c055dc-f43e-4125-9789-34c86fb99a1c/10-Lamine.png?width=300&height=350', source: 'FC Barcelona', scale: 2.1, origin: 'center 2%', sourceUrl: 'https://www.fcbarcelona.com/en/futbol/primer-equipo/jugadores/129404/---------------lamine-yamal' },
  '291281': { url: '/football/players/jude-bellingham.png', source: 'Your selected photo', supplied: true, scale: 1.65 },
  '252107': { url: '/football/players/vinicius-junior.png', source: 'Your selected photo', supplied: true, scale: 1.45, origin: 'center 14%' },
  '253989': { url: '/football/players/erling-haaland.png', source: 'Your selected photo', supplied: true, scale: 2.5 },
  '286831': { url: '/football/players/michael-olise.png', source: 'Your selected photo', supplied: true, scale: 2.7, origin: 'center 2%' },
};
