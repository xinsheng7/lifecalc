import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { F1ChampionshipDashboard } from '@/src/components/f1/F1ChampionshipDashboard';
import type { F1Resource } from '@/src/types/f1';

function resources(points = 100): { standings: F1Resource; calendar: F1Resource } {
  const common = { fetchedAt: '2026-10-01T12:30:00Z', saved: false };
  return {
    standings: { ...common, data: { season: '2026', resultDate: '2026-10-01T12:00:00Z', races: [], standings: [
      { id: 'leader', name: 'Leader Driver', position: '1', points, wins: 2, team: 'Mercedes', nationality: '' },
      { id: 'rival', name: 'Rival Driver', position: '2', points: 90, wins: 1, team: 'Ferrari', nationality: '' },
      ...Array.from({ length: 18 }, (_, i) => ({ id: `other${i}`, name: `Other ${i}`, position: String(i + 3), points: 0, wins: 0, team: 'McLaren', nationality: '' })),
    ] } },
    calendar: { ...common, data: { season: '2026', standings: [], races: [
      { round: '20', date: '2026-11-01', name: 'First GP', country: 'Brazil', circuit: 'Circuit' },
      { round: '21', date: '2026-11-08', name: 'Final GP', country: 'USA', circuit: 'Circuit' },
    ] } },
  };
}
const now = Date.parse('2026-10-02T12:00:00Z');
beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value: function (this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value: function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); } },
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
});

function open(name = 'Rival Driver') {
  fireEvent.click(screen.getByRole('button', { name: `${name} WDC scenarios` }));
  return within(screen.getByRole('dialog'));
}
function editFirst(dialog: ReturnType<typeof within>) {
  fireEvent.click(dialog.getByText('First GP', { exact: true }));
}
describe('F1 championship workspace', () => {
  it('explains compact run-in thresholds and retains full contender status', () => {
    render(<F1ChampionshipDashboard {...resources()} now={now} />);
    const table = within(screen.getByRole('table', { name: /Remaining championship sessions/ }));
    expect(table.getAllByRole('columnheader').map(header => header.textContent)).toEqual(['Race', 'Points left', 'Lead needed']);
    expect(table.getAllByRole('cell').map(cell => cell.textContent)).toEqual(['25', '26+', '0', '1+']);
    expect(screen.getByText(/without relying on countback/)).toBeVisible();
    expect(screen.getByText('P2 · In contention')).toHaveAttribute('aria-label', 'P2 · Mathematically in contention');
  });
  it('expands important pending-result notices while general uncertainty stays compact', () => {
    const data = resources();
    data.standings.saved = true;
    const { rerender } = render(<F1ChampionshipDashboard {...data} now={now} />);
    expect(screen.getByText('Provisional championship snapshot').closest('details')).not.toHaveAttribute('open');
    rerender(<F1ChampionshipDashboard {...data} now={Date.parse('2026-11-02T12:00:00Z')} />);
    expect(screen.getByText('Results awaiting standings update').closest('details')).toHaveAttribute('open');
    expect(screen.getByText(/Their points remain available here/)).toBeVisible();
  });
  it('uses compact standings by default with a segmented toggle and keeps eliminated drivers collapsed', () => {
    render(<F1ChampionshipDashboard {...resources()} now={now} />);
    expect(screen.getByRole('img', { name: /100 earned; up to 50 more available; ceiling 150 on a shared 150-point scale/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /90 earned; up to 50 more available; ceiling 140 on a shared 150-point scale/ })).toBeInTheDocument();
    expect(screen.getByText('18 drivers mathematically eliminated').closest('details')).not.toHaveAttribute('open');
    expect(screen.getByRole('button', { name: 'Compact standings' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Compact standings' })).toHaveAttribute('aria-pressed', 'false');
  });
  it('explains a zero-point minimum as conditional and keeps requirements separate from presets', () => {
    render(<F1ChampionshipDashboard {...resources()} now={now} />);
    const dialog = open('Leader Driver');
    fireEvent.click(dialog.getByRole('tab', { name: 'Points Requirements' }));
    expect(dialog.getByText('Minimum points if rivals score zero')).toBeVisible();
    expect(dialog.getByText(/A zero-point target is conditional, not a guaranteed championship/)).toBeVisible();
    expect(dialog.getByRole('tab', { name: 'Points Requirements' })).toHaveAttribute('aria-selected', 'true');
  });
  it('recalculates swaps immediately, restores individual events, and confirms whole-scenario resets', () => {
    render(<F1ChampionshipDashboard {...resources()} now={now} />);
    const dialog = open();
    fireEvent.click(dialog.getByRole('button', { name: 'Rivals Score Too' }));
    editFirst(dialog);
    const selected = dialog.getByLabelText('Rival Driver at First GP');
    const leader = dialog.getByLabelText('Leader Driver at First GP');
    expect(leader).toHaveValue('2');
    fireEvent.change(selected, { target: { value: '2' } });
    expect(leader).toHaveValue('1');
    expect(dialog.getByText('Cannot win under the selected results', { selector: '.f1-wdc-verdict strong' })).toBeVisible();
    fireEvent.click(within(selected.closest('details')!).getByRole('button', { name: 'Reset this event' }));
    expect(selected).toHaveValue('1');
    expect(leader).toHaveValue('2');
    fireEvent.change(selected, { target: { value: '0' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Reset scenario' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Keep current scenario' }));
    expect(selected).toHaveValue('0');
    fireEvent.click(dialog.getByRole('button', { name: 'Reset scenario' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Confirm reset' }));
    expect(selected).toHaveValue('1');
    expect(leader).toHaveValue('0');
  });
  it('retains edits across new data, canceled rebuilds, and incomplete refreshes', () => {
    const original = resources();
    const { rerender } = render(<F1ChampionshipDashboard {...original} now={now} />);
    let dialog = open();
    editFirst(dialog);
    fireEvent.change(dialog.getByLabelText('Rival Driver at First GP'), { target: { value: '2' } });
    rerender(<F1ChampionshipDashboard {...resources(105)} now={now} />);
    expect(dialog.getByLabelText('Rival Driver at First GP')).toHaveValue('2');
    expect(dialog.getByText('Updated data available · snapshot retained')).toBeVisible();
    fireEvent.click(dialog.getByRole('button', { name: 'Rebuild with new data' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Keep current scenario' }));
    expect(dialog.getByLabelText('Rival Driver at First GP')).toHaveValue('2');
    rerender(<F1ChampionshipDashboard standings={resources(105).standings} now={now} />);
    expect(dialog.getByLabelText('Rival Driver at First GP')).toHaveValue('2');
    rerender(<F1ChampionshipDashboard {...resources(105)} now={now} />);
    fireEvent.click(dialog.getByRole('button', { name: 'Rebuild with new data' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Confirm rebuild' }));
    dialog = within(screen.getByRole('dialog'));
    editFirst(dialog);
    expect(dialog.getByLabelText('Rival Driver at First GP')).toHaveValue('1');
    const standings = within(dialog.getByRole('region', { name: 'Projected contender standings' }));
    expect(standings.getByRole('rowheader', { name: /Leader Driver/ }).closest('tr')).toHaveTextContent('105');
  });
  it('does not offer a rebuild when only the check timestamp changes', () => {
    const original = resources();
    const onRefresh = vi.fn();
    const { rerender } = render(<F1ChampionshipDashboard {...original} onRefresh={onRefresh} now={now} />);
    const dialog = open();
    fireEvent.click(dialog.getByRole('button', { name: 'Check for newer data' }));
    expect(onRefresh).toHaveBeenCalledOnce();
    rerender(<F1ChampionshipDashboard {...original} standings={{ ...original.standings, fetchedAt: '2026-10-02T12:30:00Z' }} onRefresh={onRefresh} now={now} />);
    expect(dialog.queryByRole('button', { name: 'Rebuild with new data' })).not.toBeInTheDocument();
  });
  it('celebrates a crowned champion when no races remain and respects reduced motion', () => {
    const common = { fetchedAt: '2026-12-07T00:01:00Z', saved: false };
    const finished = {
      standings: { ...common, data: { season: '2026', round: '23', raceName: 'Abu Dhabi Grand Prix', resultDate: '2026-12-06T13:00:00Z', races: [], standings: [
        { id: 'antonelli', name: 'Andrea Kimi Antonelli', familyName: 'Antonelli', position: '1', points: 442, wins: 10, team: 'Mercedes', teamId: 'mercedes', nationality: 'Italian' },
        { id: 'verstappen', name: 'Max Verstappen', familyName: 'Verstappen', position: '2', points: 341, wins: 5, team: 'Red Bull Racing', teamId: 'red_bull', nationality: 'Dutch' },
        { id: 'russell', name: 'George Russell', familyName: 'Russell', position: '3', points: 292, wins: 3, team: 'Mercedes', teamId: 'mercedes', nationality: 'British' },
      ] } },
      calendar: { ...common, data: { season: '2026', standings: [], races: [
        { round: '22', date: '2026-11-29', time: '16:00:00Z', name: 'Qatar Grand Prix', country: 'Qatar', circuit: 'Lusail', winner: { id: 'verstappen', name: 'Max Verstappen', team: 'Red Bull Racing', source: 'Jolpica' } },
        { round: '23', date: '2026-12-06', time: '13:00:00Z', name: 'Abu Dhabi Grand Prix', country: 'UAE', circuit: 'Yas Marina Circuit', circuitId: 'yas_marina', winner: { id: 'antonelli', name: 'Andrea Kimi Antonelli', team: 'Mercedes', source: 'Jolpica' } },
      ] } },
    };
    const afterSeason = Date.parse('2026-12-07T00:02:00Z');
    // Reduced motion hides animated confetti while keeping the congratulatory banner and stats.
    const { container, rerender } = render(<F1ChampionshipDashboard {...finished} now={afterSeason} />);
    expect(screen.getByText('2026 World Champion')).toBeVisible();
    expect(screen.getByRole('heading', { name: /Congratulations, Andrea Kimi Antonelli/ })).toBeVisible();
    expect(screen.getByText('Crowned after all 2 completed rounds')).toBeVisible();
    expect(screen.getByTestId('title-races')).toHaveTextContent('0');
    expect(screen.getByTestId('title-points')).toHaveTextContent('0');
    expect(screen.getByTestId('title-contenders')).toHaveTextContent('1');
    const summary = within(container.querySelector('.f1-champion-stats') as HTMLElement);
    expect(summary.getByText('442')).toBeVisible();
    expect(summary.getByText('10')).toBeVisible();
    expect(summary.getByText('+101')).toBeVisible();
    expect(container.querySelector('.f1-celebration-fx')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Replay championship celebration' })).not.toBeInTheDocument();

    // Standard motion renders confetti and allows replaying the celebration burst.
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
    rerender(<F1ChampionshipDashboard {...finished} now={afterSeason + 1000} />);
    const fxBefore = container.querySelector('.f1-celebration-fx');
    expect(fxBefore).toBeInTheDocument();
    expect(container.querySelectorAll('.f1-confetti').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Replay championship celebration' }));
    const fxAfter = container.querySelector('.f1-celebration-fx');
    expect(fxAfter).toBeInTheDocument();
    expect(fxAfter).not.toBe(fxBefore);
  });
});
