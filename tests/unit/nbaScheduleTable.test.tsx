import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NbaGameCard } from '../../src/components/nba/NbaGameCard';
import { NbaGameOverview } from '../../src/components/nba/NbaGameOverview';
import { NbaResultsList } from '../../src/components/nba/NbaResultsList';
import { NbaScheduleTable } from '../../src/components/nba/NbaScheduleTable';
import type { NbaGame, NbaSnapshot } from '../../src/types/nba';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const sampleGames: NbaGame[] = [
  {
    id: 'g1',
    date: '2026-11-24T00:00:00Z', // Tue, 24 Nov 2026 08:00 MYT
    timeConfirmed: true,
    state: 'pre',
    status: 'Scheduled',
    statusCode: 'STATUS_SCHEDULED',
    seasonType: 'regular',
    away: { id: '22', name: 'Portland Trail Blazers', abbreviation: 'POR' },
    home: { id: '20', name: 'Philadelphia 76ers', abbreviation: 'PHI' },
  },
  {
    id: 'g2',
    date: '2026-11-25T22:00:00Z', // Thu, 26 Nov 2026 06:00 MYT
    timeConfirmed: true,
    state: 'pre',
    status: 'Scheduled',
    statusCode: 'STATUS_SCHEDULED',
    seasonType: 'regular',
    away: { id: '14', name: 'Miami Heat', abbreviation: 'MIA' },
    home: { id: '20', name: 'Philadelphia 76ers', abbreviation: 'PHI' },
  },
];

const snapshot: NbaSnapshot = {
  version: 1,
  source: 'ESPN',
  fetchedAt: '2026-11-20T04:00:00Z',
  refreshAt: '2026-11-20T04:05:00Z',
  windowStart: '2026-11-13T00:00:00Z',
  windowEnd: '2026-12-20T00:00:00Z',
  cached: false,
  games: sampleGames,
};

describe('NbaScheduleTable off-day gap dates', () => {
  it('shows intervening dates with no games so rest days are not mistaken for back-to-backs', () => {
    render(
      <NbaScheduleTable
        games={sampleGames}
        snapshot={snapshot}
        now={Date.parse('2026-11-20T04:00:00Z')}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('Tue, 24 Nov 2026')).toBeInTheDocument();
    expect(screen.getByText('Wed, 25 Nov 2026')).toBeInTheDocument();
    expect(screen.getByText('Thu, 26 Nov 2026')).toBeInTheDocument();
    expect(screen.getByText('No games for your followed teams on this day')).toBeInTheDocument();
  });

  it('names the selected team on off days when filtered to one team', () => {
    render(
      <NbaScheduleTable
        games={sampleGames}
        snapshot={snapshot}
        now={Date.parse('2026-11-20T04:00:00Z')}
        teamId="20"
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('Wed, 25 Nov 2026')).toBeInTheDocument();
    expect(screen.getByText('No game for Philadelphia 76ers on this day')).toBeInTheDocument();
  });
});

describe('NBA Cup indicator badges', () => {
  const cupGame: NbaGame = {
    ...sampleGames[0],
    id: 'cup-1',
    nbaCup: 'NBA Cup - Quarterfinals',
  };
  const finalCupGame: NbaGame = {
    ...cupGame,
    id: 'cup-final-1',
    state: 'post',
    status: 'Final',
    statusCode: 'STATUS_FINAL',
    away: { ...cupGame.away, score: 102, winner: false },
    home: { ...cupGame.home, score: 114, winner: true },
  };
  const now = Date.parse('2026-11-20T04:00:00Z');

  it('shows the NBA Cup icon badge in schedule rows only for NBA Cup games', () => {
    const { rerender } = render(
      <NbaScheduleTable games={[cupGame, sampleGames[1]]} snapshot={snapshot} now={now} onOpen={vi.fn()} />,
    );
    expect(screen.getAllByRole('img', { name: 'NBA Cup - Quarterfinals' })).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'NBA Cup - Quarterfinals' })).toHaveAttribute('title', 'NBA Cup - Quarterfinals');

    rerender(
      <NbaScheduleTable games={[cupGame, sampleGames[1]]} snapshot={snapshot} now={now} teamId="20" onOpen={vi.fn()} />,
    );
    expect(screen.getAllByRole('img', { name: 'NBA Cup - Quarterfinals' })).toHaveLength(1);
  });

  it('shows the NBA Cup icon badge on today cards and result cards', () => {
    render(
      <>
        <NbaGameCard game={cupGame} snapshot={snapshot} now={now} onOpen={vi.fn()} />
        <NbaGameCard game={sampleGames[1]} snapshot={snapshot} now={now} onOpen={vi.fn()} />
        <NbaResultsList games={[finalCupGame]} onOpen={vi.fn()} />
      </>,
    );
    expect(screen.getAllByRole('img', { name: 'NBA Cup - Quarterfinals' })).toHaveLength(2);
  });

  it('shows the full NBA Cup stage chip inside the game overview dialog', () => {
    render(
      <NbaGameOverview game={cupGame} snapshot={snapshot} now={now} onClose={vi.fn()} />,
    );
    expect(screen.getByText('NBA Cup - Quarterfinals')).toBeInTheDocument();
  });
});
