import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MyFootballTeams } from '../../src/components/football/FootballFavorites';
import { footballTeamStyle } from '../../src/components/football/FootballMotion';
import type { FootballClub } from '../../src/types/football';

afterEach(cleanup);

const teams: FootballClub[] = [
  { id: '86', name: 'Real Madrid', competitions: ['esp.1'] },
  { id: '83', name: 'FC Barcelona', competitions: ['esp.1'] },
  { id: '382', name: 'Manchester City', competitions: ['eng.1'] },
  { id: '160', name: 'Paris Saint-Germain', competitions: ['fra.1'] },
];

describe('Football favorites presentation', () => {
  it('assigns PSG a blue sideline accent and smooth gradient stripe', () => {
    expect(footballTeamStyle('160')).toEqual({
      '--football-team-accent': '#3b82f6',
      '--football-team-stripe': 'linear-gradient(to bottom, #60a5fa, #1d58d8)',
    });
  });

  it('marks the My Teams grid with the team count for balanced 2x2 layout at four teams', () => {
    const props = {
      ready: true,
      nextMatches: new Map(),
      data: new Map(),
      now: Date.parse('2026-11-27T13:00Z'),
      loading: false,
      available: true,
      incomplete: false,
      hasAnyMatches: true,
      totalMatches: 4,
      favoriteTeamIds: new Set(teams.map(team => team.id)),
      onManage: vi.fn(),
      onViewAll: vi.fn(),
      onOpenTeam: vi.fn(),
      onOpenMatch: vi.fn(),
      onToggle: vi.fn(),
    };

    const { container, rerender } = render(<MyFootballTeams teams={teams} {...props} />);
    const grid = container.querySelector('.football-my-team-grid');
    expect(grid?.getAttribute('data-team-count')).toBe('4');

    const psgCard = container.querySelectorAll('.football-my-team')[3] as HTMLElement | undefined;
    expect(psgCard?.style.getPropertyValue('--football-team-accent')).toBe('#3b82f6');
    expect(psgCard?.style.getPropertyValue('--football-team-stripe')).toBe('linear-gradient(to bottom, #60a5fa, #1d58d8)');

    rerender(<MyFootballTeams teams={teams.slice(0, 3)} {...props} />);
    expect(container.querySelector('.football-my-team-grid')?.getAttribute('data-team-count')).toBe('3');
  });
});
