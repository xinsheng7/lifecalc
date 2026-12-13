import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { F1Page } from '@/src/views/F1Page';
import type { F1Resource, F1ResourceTab } from '@/src/types/f1';
import { fetchF1Resource } from '@/src/utils/f1Api';

vi.mock('@/src/utils/f1Api', () => ({ fetchF1Resource: vi.fn() }));
const fetchResource = vi.mocked(fetchF1Resource);

function completedSeasonResource(tab: F1ResourceTab): F1Resource {
  return {
    fetchedAt: '2026-12-07T00:01:00Z',
    saved: false,
    data: {
      season: '2026',
      round: '23',
      raceName: 'Abu Dhabi Grand Prix',
      resultDate: '2026-12-06T13:00:00Z',
      standings: tab === 'calendar' ? [] : tab === 'drivers' ? [
        { id: 'antonelli', position: '1', name: 'Andrea Kimi Antonelli', familyName: 'Antonelli', team: 'Mercedes', teamId: 'mercedes', nationality: 'Italian', points: 442, wins: 10 },
        { id: 'verstappen', position: '2', name: 'Max Verstappen', familyName: 'Verstappen', team: 'Red Bull Racing', teamId: 'red_bull', nationality: 'Dutch', points: 341, wins: 5 },
      ] : [
        { id: 'mercedes', position: '1', name: 'Mercedes', team: 'Mercedes', nationality: 'German', points: 734, wins: 13 },
        { id: 'ferrari', position: '2', name: 'Ferrari', team: 'Ferrari', nationality: 'Italian', points: 545, wins: 4 },
      ],
      races: tab !== 'calendar' ? [] : [
        {
          round: '1', name: 'Australian Grand Prix', circuit: 'Albert Park', circuitId: 'albert_park', country: 'Australia',
          date: '2026-03-08', time: '04:00:00Z',
          sprint: { date: '2026-03-07', time: '04:00:00Z', winner: { id: 'verstappen', name: 'Max Verstappen', team: 'Red Bull Racing', source: 'Jolpica', laps: 19, time: '0:34:12.000' } },
          winner: { id: 'antonelli', name: 'Andrea Kimi Antonelli', team: 'Mercedes', source: 'Jolpica', laps: 58, time: '1:23:06.801' },
        },
        {
          round: '23', name: 'Abu Dhabi Grand Prix', circuit: 'Yas Marina Circuit', circuitId: 'yas_marina', country: 'UAE',
          date: '2026-12-06', time: '13:00:00Z',
          winner: { id: 'antonelli', name: 'Andrea Kimi Antonelli', team: 'Mercedes', source: 'Jolpica', laps: 58, time: '1:25:11.400' },
        },
      ],
    },
  };
}

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-07T00:02:00Z'));
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe('F1Page season-complete summary card', () => {
  it('renders a rich season-complete summary card when no upcoming races remain', async () => {
    fetchResource.mockImplementation(async (_, tab) => completedSeasonResource(tab));
    render(<F1Page routeTab="drivers" onRouteTabChange={vi.fn()} />);

    const card = await screen.findByRole('link', { name: /2026 F1 season complete/ });
    expect(card).toHaveClass('f1-summary-complete');
    const summary = within(card);
    expect(summary.getByText('Season calendar')).toBeVisible();
    expect(summary.getByText('Season complete')).toBeVisible();
    expect(summary.getByText('No upcoming races')).toBeVisible();
    expect(summary.getByText('1 sprint')).toBeVisible();
    expect(summary.getByText(/Concluded 6 Dec 2026/)).toBeVisible();
    expect(summary.getByText('Final round')).toBeVisible();
    expect(summary.getByText('Abu Dhabi GP')).toBeVisible();
    expect(summary.getByText('Finale winner')).toBeVisible();
    expect(summary.getByText('Kimi Antonelli')).toBeVisible();
  });

  it('renders refined calendar race cards without completed badges and supports sprint toggle', async () => {
    fetchResource.mockImplementation(async (_, tab) => completedSeasonResource(tab));
    const { container } = render(<F1Page routeTab="calendar" onRouteTabChange={vi.fn()} />);

    expect(await screen.findByRole('heading', { name: 'Australian Grand Prix' })).toBeVisible();
    expect(screen.getByText('2 rounds')).toBeVisible();
    expect(screen.getByText('Albert Park, Australia')).toBeVisible();
    expect(screen.queryByText('Completed')).not.toBeInTheDocument();
    expect(container.querySelectorAll('.f1-race-result-sprint')).toHaveLength(0);

    fireEvent.click(screen.getByRole('switch', { name: 'Show sprints' }));
    const sprintStrip = container.querySelector('.f1-race-result-sprint') as HTMLElement;
    expect(sprintStrip).toBeInTheDocument();
    expect(within(sprintStrip).getByText(/Sprint winner/)).toBeVisible();
    expect(within(sprintStrip).getByText('Max Verstappen')).toBeVisible();
    expect(within(sprintStrip).getByText('19')).toBeVisible();
  });
});
