// Descriptions are educational content; editions, stages and fixtures come from the provider.
export const FOOTBALL_COMPETITIONS = [
  { id: 'eng.1', name: 'Premier League', region: 'England', kind: 'Domestic league', guide: "England's top club league.", description: 'England’s top club league. Teams earn points across a season; the team with the most points wins the title.' },
  { id: 'esp.1', name: 'La Liga', region: 'Spain', kind: 'Domestic league', guide: "Spain's top club league.", description: 'Spain’s top club league. Clubs play home and away through a season and compete for the most points.' },
  { id: 'ita.1', name: 'Serie A', region: 'Italy', kind: 'Domestic league', guide: "Italy's top club league.", description: 'Italy’s top club league. Teams collect points through the season to compete for the Italian title.' },
  { id: 'ger.1', name: 'Bundesliga', region: 'Germany', kind: 'Domestic league', guide: "Germany's top club league.", description: 'Germany’s top club league. Teams play a season of home and away matches; the points table decides the champion.' },
  { id: 'fra.1', name: 'Ligue 1', region: 'France', kind: 'Domestic league', guide: "France's top club league.", description: 'France’s top club league. Clubs compete throughout a season for the French league title.' },
  { id: 'uefa.champions', name: 'UEFA Champions League', region: 'Europe', kind: 'Club tournament', guide: "Europe's biggest club tournament.", description: 'A tournament for leading clubs from across Europe. Unlike the Premier League, it brings together clubs from different countries, with a league phase followed by knockout rounds.' },
  { id: 'uefa.europa', name: 'UEFA Europa League', region: 'Europe', kind: 'Club tournament', guide: "A European tournament for clubs that qualify from their home leagues.", description: 'Another major European club tournament. Qualifying clubs from different domestic leagues compete through a league phase and knockout rounds.' },
  { id: 'uefa.nations', name: 'UEFA Nations League', region: 'Europe', kind: 'International competition', guide: "A competition between European national teams grouped by level.", description: 'European national teams, rather than clubs, compete in leagues grouped by level, with promotion, relegation and a finals tournament.' },
  { id: 'uefa.euro', name: 'UEFA EURO', region: 'Europe', kind: 'International competition', guide: "Europe's main national-team tournament, held every four years.", description: 'The European Championship is a tournament for national teams, normally held every four years. Countries qualify to play in the finals.' },
  { id: 'fifa.world', name: 'FIFA World Cup', region: 'Worldwide', kind: 'International competition', guide: "The world's biggest national-team tournament, held every four years.", description: 'National teams from around the world qualify for this tournament, normally held every four years, to compete for the world title.' },
] as const;

export function footballCompetition(id: string) {
  return FOOTBALL_COMPETITIONS.find(competition => competition.id === id);
}
