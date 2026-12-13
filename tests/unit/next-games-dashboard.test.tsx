import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  NextGamesDashboardCard,
  selectNextFootballClubMatch,
  selectNextNbaTeamGame,
} from '@/src/components/dashboard/NextGamesDashboardCard';
import { DashboardPage } from '@/src/views/DashboardPage';
import { fetchF1Resource } from '@/src/utils/f1Api';
import { formatCompactCountdown } from '@/src/utils/countdown';
import { useNbaScores } from '@/src/hooks/useNbaScores';
import { readFootballCache, refreshFootballSnapshot } from '@/src/state/footballCache';
import type { FootballMatch, FootballSnapshot } from '@/src/types/football';
import type { NbaGame, NbaSnapshot } from '@/src/types/nba';

vi.mock('@/src/utils/f1Api', () => ({ fetchF1Resource: vi.fn() }));
vi.mock('@/src/hooks/useNbaScores', () => ({ useNbaScores: vi.fn() }));
vi.mock('@/src/state/footballCache', () => ({
  readFootballCache: vi.fn(),
  cachedFootballSnapshot: vi.fn((snapshot: FootballSnapshot) => snapshot),
  refreshFootballSnapshot: vi.fn(),
}));

const mockFetchF1 = vi.mocked(fetchF1Resource);
const mockUseNbaScores = vi.mocked(useNbaScores);
const mockReadFootballCache = vi.mocked(readFootballCache);
const mockRefreshFootballSnapshot = vi.mocked(refreshFootballSnapshot);

function makeNbaGame(overrides: Partial<NbaGame> = {}): NbaGame {
  return {
    id: 'nba-1',
    date: '2026-11-22T01:00:00Z', // 9:00 am MYT
    timeConfirmed: true,
    home: { id: '20', name: 'Philadelphia 76ers', abbreviation: 'PHI' },
    away: { id: '2', name: 'Boston Celtics', abbreviation: 'BOS' },
    state: 'pre',
    status: 'Scheduled',
    statusCode: 'STATUS_SCHEDULED',
    ...overrides,
  };
}

function makeFootballMatch(overrides: Partial<FootballMatch> = {}): FootballMatch {
  return {
    id: 'esp.1:1001',
    competition: 'esp.1',
    date: '2026-11-22T20:00:00Z', // 4:00 am MYT on 23 Nov (late night)
    timeConfirmed: true,
    home: { id: '86', name: 'Real Madrid' },
    away: { id: '83', name: 'FC Barcelona' },
    state: 'pre',
    status: 'Upcoming',
    verification: 'reported',
    ...overrides,
  };
}

function makeFootballSnapshot(matches: FootballMatch[]): FootballSnapshot {
  return {
    source: 'ESPN',
    checkedAt: '2026-11-21T15:00:00Z',
    windowStart: '2026-11-14T16:00:00Z',
    windowEnd: '2026-12-22T16:00:00Z',
    competitions: [
      {
        id: 'esp.1',
        fetchedAt: '2026-11-21T15:00:00Z',
        validation: 'passed',
        cached: false,
        stale: false,
        matches: matches.filter((m) => m.competition === 'esp.1'),
      },
      {
        id: 'uefa.champions',
        fetchedAt: '2026-11-21T15:00:00Z',
        validation: 'passed',
        cached: false,
        stale: false,
        matches: matches.filter((m) => m.competition === 'uefa.champions'),
      },
    ],
  };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  window.localStorage.clear();
});

describe('NextGamesDashboardCard selectors', () => {
  it('picks live NBA game before upcoming games and ignores other teams', () => {
    const now = Date.parse('2026-11-21T15:00:00Z');
    const otherTeam = makeNbaGame({
      id: 'other',
      date: '2026-11-21T16:00:00Z',
      home: { id: '13', name: 'Los Angeles Lakers', abbreviation: 'LAL' },
    });
    const upcoming = makeNbaGame({ id: 'upcoming', date: '2026-11-22T01:00:00Z' });
    const live = makeNbaGame({
      id: 'live',
      date: '2026-11-21T13:30:00Z',
      state: 'in',
      status: 'Q3 04:10',
      home: { id: '14', name: 'Miami Heat', abbreviation: 'MIA', score: 82 },
      away: { id: '20', name: 'Philadelphia 76ers', abbreviation: 'PHI', score: 86 },
    });

    expect(selectNextNbaTeamGame([otherTeam, upcoming], '20', now)?.id).toBe('upcoming');
    expect(selectNextNbaTeamGame([otherTeam, upcoming, live], '20', now)?.id).toBe('live');
  });

  it('picks Real Madrid earliest match across La Liga and Champions League', () => {
    const now = Date.parse('2026-11-21T15:00:00Z');
    const laLiga = makeFootballMatch({ id: 'esp.1:1', competition: 'esp.1', date: '2026-11-25T20:00:00Z' });
    const ucl = makeFootballMatch({
      id: 'uefa.champions:2',
      competition: 'uefa.champions',
      date: '2026-11-23T20:00:00Z',
      home: { id: '382', name: 'Manchester City' },
      away: { id: '86', name: 'Real Madrid' },
    });
    expect(selectNextFootballClubMatch([laLiga, ucl], '86', 'Real Madrid', now)?.id).toBe('uefa.champions:2');
  });
});

describe('NextGamesDashboardCard', () => {
  it('formats compact countdown without leading zeros or seconds until under 1 hour', () => {
    expect(formatCompactCountdown(86400 + 4 * 3600 + 125)).toEqual([
      { value: '1', unit: 'd', label: 'Days' },
      { value: '4', unit: 'h', label: 'Hours' },
    ]);
    expect(formatCompactCountdown(2 * 3600 + 5 * 60 + 2)).toEqual([
      { value: '2', unit: 'h', label: 'Hours' },
      { value: '5', unit: 'm', label: 'Minutes' },
    ]);
    expect(formatCompactCountdown(42 * 60 + 9)).toEqual([
      { value: '42', unit: 'm', label: 'Minutes' },
      { value: '9', unit: 's', label: 'Seconds' },
    ]);
  });

  it('renders 76ers and Real Madrid next game times, countdowns, and navigation buttons', async () => {
    vi.useFakeTimers();
    const now = Date.parse('2026-11-21T15:46:00Z'); // 23:46:00 MYT
    vi.setSystemTime(now);

    const nbaSnapshot: NbaSnapshot = {
      version: 1,
      source: 'ESPN',
      fetchedAt: '2026-11-21T15:45:00Z',
      refreshAt: '2026-11-21T15:50:00Z',
      windowStart: '2026-10-22T16:00:00Z',
      windowEnd: '2026-12-22T16:00:00Z',
      games: [makeNbaGame()],
      cached: false,
    };
    mockUseNbaScores.mockReturnValue({
      snapshot: nbaSnapshot,
      loading: false,
      error: undefined,
      now,
      refresh: vi.fn(),
      retryAt: 0,
    });

    const footballSnap = makeFootballSnapshot([makeFootballMatch()]);
    mockReadFootballCache.mockReturnValue(footballSnap);
    mockRefreshFootballSnapshot.mockResolvedValue(footballSnap);

    const onOpenNba = vi.fn();
    const onOpenFootball = vi.fn();
    render(<NextGamesDashboardCard onOpenNba={onOpenNba} onOpenFootball={onOpenFootball} />);
    await act(async () => {});

    const nbaRow = within(screen.getByText('Basketball · NBA').closest('article')!);
    expect(nbaRow.getByText('76ers')).toBeVisible();
    expect(nbaRow.getByText('Boston Celtics')).toBeVisible();
    expect(nbaRow.getByText('Home')).toBeVisible();
    expect(nbaRow.getByText(/22 Nov · 9:00 am/)).toBeVisible();
    expect(nbaRow.getByRole('timer')).toHaveTextContent('9h14m');
    expect(nbaRow.getByRole('button', { name: 'Open NBA details' })).toHaveTextContent('View NBA');

    const footballRow = within(screen.getByText('Football · La Liga').closest('article')!);
    expect(footballRow.getByText('Real Madrid')).toBeVisible();
    expect(footballRow.getByText('FC Barcelona')).toBeVisible();
    expect(footballRow.getByText('Home')).toBeVisible();
    expect(footballRow.getByText(/23 Nov · 4:00 am/)).toBeVisible();
    expect(footballRow.getByRole('img', { name: 'Late night' })).toBeVisible();
    expect(footballRow.getByRole('timer')).toHaveTextContent('1d4h');
    expect(footballRow.getByRole('button', { name: 'Open Football details' })).toHaveTextContent('View Football');

    fireEvent.click(nbaRow.getByRole('button', { name: 'Open NBA details' }));
    expect(onOpenNba).toHaveBeenCalledTimes(1);
    fireEvent.click(footballRow.getByRole('button', { name: 'Open Football details' }));
    expect(onOpenFootball).toHaveBeenCalledTimes(1);
  });

  it('replaces Quick what-if on DashboardPage', async () => {
    mockFetchF1.mockResolvedValue({
      fetchedAt: '2026-11-21T15:00:00Z',
      saved: false,
      data: { season: '2026', standings: [], races: [] },
    });
    mockUseNbaScores.mockReturnValue({
      snapshot: undefined,
      loading: false,
      error: 'Offline',
      now: Date.now(),
      refresh: vi.fn(),
      retryAt: 0,
    });
    mockReadFootballCache.mockReturnValue(undefined);
    mockRefreshFootballSnapshot.mockRejectedValue(new Error('Offline'));

    const onNavigate = vi.fn();
    render(<DashboardPage onNavigate={onNavigate} />);
    await act(async () => {});

    expect(screen.queryByRole('region', { name: /Quick what-if/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Try a quick what-if/i })).not.toBeInTheDocument();
    const gamesCard = within(screen.getByRole('region', { name: 'Next games' }));
    expect(gamesCard.getByText('76ers schedule unavailable')).toBeVisible();
    expect(gamesCard.getByText('Real Madrid schedule unavailable')).toBeVisible();
  });
});
