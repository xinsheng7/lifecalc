import { describe, expect, it } from 'vitest';
import { officialDriverUrl, officialTeamUrl } from '../../src/utils/f1OfficialProfiles';

describe('official profile destinations', () => {
  it('handles shortened names, accents and provider IDs', () => {
    expect(officialDriverUrl('Andrea Kimi Antonelli')).toBe('https://www.formula1.com/en/drivers/kimi-antonelli');
    expect(officialDriverUrl('Sergio Pérez')).toBe('https://www.formula1.com/en/drivers/sergio-perez');
    expect(officialDriverUrl('Nico Hülkenberg')).toBe('https://www.formula1.com/en/drivers/nico-hulkenberg');
    expect(officialDriverUrl('Max', 'max_verstappen')).toBe('https://www.formula1.com/en/drivers/max-verstappen');
    expect(officialDriverUrl('Alex Albon')).toBe('https://www.formula1.com/en/drivers/alexander-albon');
  });
  it('maps provider team aliases to the right official team', () => {
    expect(officialTeamUrl('RB F1 Team')).toBe('https://www.formula1.com/en/teams/racing-bulls');
    expect(officialTeamUrl('Red Bull')).toBe('https://www.formula1.com/en/teams/red-bull-racing');
    expect(officialTeamUrl('Haas F1 Team')).toBe('https://www.formula1.com/en/teams/haas');
    expect(officialTeamUrl('Aston Martin', 'aston_martin')).toBe('https://www.formula1.com/en/teams/aston-martin');
  });
  it('uses the directory for entries without a verified current profile', () => {
    expect(officialDriverUrl('Yuki Tsunoda', 'tsunoda')).toBe('https://www.formula1.com/en/drivers');
    expect(officialTeamUrl('Sauber', 'sauber')).toBe('https://www.formula1.com/en/teams');
    expect(officialDriverUrl('Unknown Driver')).toBe('https://www.formula1.com/en/drivers');
  });
});
