import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { F1DashboardCard } from '@/src/components/f1/F1DashboardCard';
import { DashboardPage } from '@/src/views/DashboardPage';
import type { F1Resource, F1ResourceTab } from '@/src/types/f1';
import { fetchF1Resource } from '@/src/utils/f1Api';

vi.mock('@/src/utils/f1Api', () => ({ fetchF1Resource: vi.fn() }));
const fetchResource = vi.mocked(fetchF1Resource);

function resource(tab: F1ResourceTab): F1Resource {
  return {
    fetchedAt: '2026-10-05T12:00:00Z', saved: false,
    data: {
      season: '2026', round: '17', raceName: 'Last completed Grand Prix',
      standings: tab === 'calendar' ? [] : [{
        id: tab === 'drivers' ? 'test_driver' : 'test_team', position: '1',
        name: tab === 'drivers' ? 'Test Driver' : 'Test Racing',
        team: 'Test Racing', nationality: 'British', points: tab === 'drivers' ? 250 : 480, wins: 4,
      }],
      races: tab !== 'calendar' ? [] : [
        { round: '18', name: 'First Grand Prix', circuit: 'Circuit One', country: 'Japan', date: '2026-10-05', time: '12:00:02Z' },
        { round: '19', name: 'Second Grand Prix', circuit: 'Circuit Two', country: 'USA', date: '2026-10-25', time: '19:00:00Z' },
      ],
    },
  };
}

afterEach(() => {
  cleanup(); vi.useRealTimers(); vi.resetAllMocks(); window.localStorage.clear();
});

describe('Home F1 snapshot', () => {
  it('replaces the commute card and opens F1 standings and the calendar', async () => {
    vi.setSystemTime(new Date('2026-10-05T12:00:00Z'));
    fetchResource.mockImplementation(async (_, tab) => resource(tab));
    const onNavigate = vi.fn();
    render(<DashboardPage onNavigate={onNavigate} />);
    expect(screen.queryByRole('heading', { name: 'Your monthly route snapshot' })).not.toBeInTheDocument();
    const card = within(screen.getByRole('region', { name: 'Your F1 snapshot' }));
    expect(await card.findByText('Test Driver')).toBeVisible();
    expect(card.getByText('250 pts')).toBeVisible();
    expect(card.getByText('Test Racing')).toBeVisible();
    expect(card.getByText('480 pts')).toBeVisible();
    fireEvent.click(card.getByRole('button', { name: 'Open F1 details' }));
    expect(onNavigate).toHaveBeenLastCalledWith('f1', 'drivers');
    fireEvent.click(card.getByRole('button', { name: /Grand Prix/ }));
    expect(onNavigate).toHaveBeenLastCalledWith('f1', 'calendar');
  });

  it('labels saved data and warnings while other resources fail independently', async () => {
    fetchResource.mockImplementation(async (_, tab) => {
      if (tab === 'drivers') throw new Error('Driver data unavailable');
      if (tab === 'calendar') return { ...resource(tab), saved: true, error: 'Calendar offline' };
      return { ...resource(tab), data: { ...resource(tab).data, warning: 'Standings pending verification' } };
    });
    render(<F1DashboardCard onOpen={vi.fn()} />);
    expect(await screen.findByText('Limited')).toBeVisible();
    expect(screen.getByText('Calendar offline')).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'F1 data status' }));
    expect(screen.getByText('Calendar offline')).toBeVisible();
    expect(screen.getByText(/Saved data/)).toBeVisible();
    expect(screen.getByText('Driver data unavailable')).toBeVisible();
    expect(screen.getByText('Test Racing')).toBeVisible();
    expect(screen.getByText('Standings pending verification')).toBeVisible();
  });

  it('advances the next race and refreshes on the minute and return to the page', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-05T12:00:00Z'));
    fetchResource.mockImplementation(async (_, tab) => resource(tab));
    render(<F1DashboardCard onOpen={vi.fn()} />);
    await act(async () => {});
    expect(screen.getByRole('button', { name: /First Grand Prix/ })).toBeVisible();
    expect(fetchResource).toHaveBeenCalledTimes(3);
    await act(async () => vi.advanceTimersByTime(2000));
    expect(screen.getByRole('button', { name: /Second Grand Prix/ })).toBeVisible();
    expect(fetchResource).toHaveBeenCalledTimes(3);
    await act(async () => vi.advanceTimersByTime(58_000));
    expect(fetchResource).toHaveBeenCalledTimes(6);
    await act(async () => fireEvent(window, new Event('focus')));
    expect(fetchResource).toHaveBeenCalledTimes(9);
  });

  it('keeps an active scheduled session visible, then advances when its window ends', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-05T12:00:00Z'));
    fetchResource.mockImplementation(async (_, tab) => {
      const result = resource(tab);
      if (tab === 'calendar') result.data.races[0].session = {
        start: '2026-10-05T12:00:02Z', end: '2026-10-05T12:00:05Z', cancelled: false,
      };
      return result;
    });
    render(<F1DashboardCard onOpen={vi.fn()} />);
    await act(async () => {});
    expect(screen.getByText('Data connected')).toBeVisible();
    expect(screen.queryByText('Live')).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTime(2000));
    expect(screen.getByRole('button', { name: /First Grand Prix/ })).toBeVisible();
    expect(screen.getByText(/Within the scheduled session/)).toBeVisible();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTime(3000));
    expect(screen.getByRole('button', { name: /Second Grand Prix/ })).toBeVisible();
    expect(screen.getByRole('timer')).toBeVisible();
    expect(fetchResource).toHaveBeenCalledTimes(3);
  });
});
