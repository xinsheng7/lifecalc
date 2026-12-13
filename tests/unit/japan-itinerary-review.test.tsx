import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { JapanItineraryPlanner } from '@/src/components/travel/JapanItineraryPlanner';
import { CITY_BY_ID } from '@/src/data/japanTravel';
import { isJapanDestination, japanPlaceName, JAPANESE_CITY_NAMES } from '@/src/data/japanPlaceNames';
import { ALL_JAPAN_VIEW, fitJapanRoute, layoutJapanLabels, lineInJapanView, pointInJapanView, projectJapanPoint } from '@/src/utils/japanMapLayout';
import { suggestJapanJourney } from '@/src/utils/japanItinerary';
import type { JapanItinerary } from '@/src/types/travel';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const itinerary: JapanItinerary = { departureAirport: '', arrivalAirport: '', exitAirport: '', returnAirport: '', stops: [{ id: 'a', cityId: 'tokyo', nights: 0, notes: 'Keep this note' }] };

it('uses plain field labels, reveals search explicitly, and never syncs budget nights without confirmation', () => {
  const sync = vi.fn();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  function Planner() {
    const [plan, setPlan] = useState(itinerary);
    return <JapanItineraryPlanner itinerary={plan} budgetNights={6} destinationName="Japan" onChange={setPlan} onSyncBudgetNights={sync} />;
  }
  render(<Planner />);
  expect(screen.getByLabelText('Nights', { exact: true })).toHaveValue(0);
  expect(screen.getByLabelText('Plans', { exact: true })).toHaveValue('Keep this note');
  expect(screen.queryByLabelText('Find a place in Japan')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '+ Add stop', exact: true }));
  expect(screen.getByLabelText('Find a place in Japan')).toHaveFocus();
  fireEvent.keyDown(screen.getByLabelText('Find a place in Japan'), { key: 'Escape' });
  expect(screen.getByRole('button', { name: '+ Add stop', exact: true })).toHaveFocus();
  fireEvent.change(screen.getByLabelText('Nights', { exact: true }), { target: { value: '3' } });
  const drawer = document.querySelector<HTMLDialogElement>('.japan-stop-drawer')!;
  drawer.close = vi.fn();
  fireEvent.submit(drawer.querySelector('form')!);
  expect(sync).not.toHaveBeenCalled();
  expect(screen.getByText('Planned 3 of 6 budgeted nights')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Use itinerary nights in budget' }));
  expect(confirm).toHaveBeenCalledOnce();
  expect(sync).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Use itinerary nights in budget' }));
  expect(sync).toHaveBeenCalledExactlyOnceWith(3);
});

it('explains the Japan-only context without discarding saved stops for other destinations', () => {
  render(<JapanItineraryPlanner itinerary={itinerary} budgetNights={6} destinationName="Penang, Malaysia" onChange={vi.fn()} onSyncBudgetNights={vi.fn()} />);
  expect(screen.getByRole('note')).toHaveTextContent('Japan-only planner');
  expect(screen.getByLabelText('Plans', { exact: true })).toHaveValue('Keep this note');
  expect(screen.getByRole('button', { name: 'Use itinerary nights in budget' })).toBeDisabled();
  expect(japanPlaceName('tokyo')).toBe('Tokyo · 東京');
  expect(japanPlaceName('kanazawa')).toBe('Kanazawa · 金沢');
  expect(isJapanDestination('Tokyo and Kyoto')).toBe(true);
  expect(isJapanDestination('日本')).toBe(true);
  expect(isJapanDestination('Penang')).toBe(false);
});

it('maps each ordered connection to its own line name in either direction', () => {
  const journey = suggestJapanJourney('hiroshima', 'kyoto');
  expect(journey.steps).toEqual([
    { from: 'hiroshima', to: 'okayama', service: 'Sanyo Shinkansen' },
    { from: 'okayama', to: 'osaka', service: 'Sanyo Shinkansen via Shin-Osaka' },
    { from: 'osaka', to: 'kyoto', service: 'JR Kyoto Line rapid service' },
  ]);
  expect(journey.steps.map(step => step.from).concat(journey.steps.at(-1)!.to)).toEqual(journey.via);
});

it('pads fitted route markers and does not advertise invisible or zero-length lines', () => {
  const points = ['tokyo', 'osaka', 'hiroshima', 'sapporo', 'naha'].map(id => CITY_BY_ID[id]);
  const view = fitJapanRoute(points);
  for (const point of points) {
    const [x, y] = projectJapanPoint(point);
    expect((x - view[0]) / view[2]).toBeGreaterThanOrEqual(.22);
    expect((x - view[0]) / view[2]).toBeLessThanOrEqual(.78);
    expect((y - view[1]) / view[3]).toBeGreaterThanOrEqual(.22);
    expect((y - view[1]) / view[3]).toBeLessThanOrEqual(.78);
  }
  const tokyoView = fitJapanRoute([CITY_BY_ID.tokyo]);
  expect(lineInJapanView([CITY_BY_ID.osaka, CITY_BY_ID.nara], tokyoView)).toBe(false);
  expect(lineInJapanView([CITY_BY_ID.tokyo, CITY_BY_ID.tokyo], tokyoView)).toBe(false);
  expect(pointInJapanView(CITY_BY_ID.naha, ALL_JAPAN_VIEW)).toBe(true);
});

it('keeps six dense route labels inside a 360px map without hiding city names', () => {
  const markers = ['osaka', 'kyoto', 'nara', 'kobe', 'nagoya', 'tokyo'].map((id, i) => ({ ...CITY_BY_ID[id], number: String(i + 1), localName: JAPANESE_CITY_NAMES[id] }));
  const width = 294;
  const labels = layoutJapanLabels(markers, fitJapanRoute(markers), width);
  expect(labels).toHaveLength(6);
  labels.forEach(label => {
    expect(label.x).toBeGreaterThanOrEqual(0);
    expect(label.y).toBeGreaterThanOrEqual(0);
    expect(label.x + label.width).toBeLessThanOrEqual(width);
    expect(label.y + label.height).toBeLessThanOrEqual(width / 1.4);
  });
});

it('separates eight city labels when the route also has airport markers', () => {
  const markers = ['tokyo', 'kyoto', 'osaka', 'nara', 'kobe', 'hiroshima', 'sapporo', 'naha'].map((id, i) => ({ ...CITY_BY_ID[id], number: String(i + 1), localName: JAPANESE_CITY_NAMES[id] }));
  const airports = [{ lon: 140.393, lat: 35.772 }, { lon: 135.244, lat: 34.435 }];
  const labels = layoutJapanLabels(markers, fitJapanRoute([...markers, ...airports]), 292, airports);
  for (let a = 0; a < labels.length; a++) for (let b = a + 1; b < labels.length; b++) {
    const left = labels[a], right = labels[b];
    expect(left.x < right.x + right.width && left.x + left.width > right.x && left.y < right.y + right.height && left.y + left.height > right.y, `${left.id} overlaps ${right.id}`).toBe(false);
  }
});

it('filters places by region, previews notes and steps nights directly on the stop card', () => {
  function Planner() {
    const [plan, setPlan] = useState<JapanItinerary>({
      ...itinerary,
      stops: [{ id: 'a', cityId: 'tokyo', nights: 1, notes: 'Stay near Ueno', highlights: 'Asakusa', arrivalMode: 'Narita Express' }],
    });
    return <JapanItineraryPlanner itinerary={plan} budgetNights={6} destinationName="Japan" onChange={setPlan} onSyncBudgetNights={vi.fn()} />;
  }
  render(<Planner />);

  // Notes and arrival method preview directly on the stop card.
  expect(screen.getByText('Stay near Ueno', { selector: '.japan-stop-notes-preview' })).toBeInTheDocument();
  expect(screen.getByText('Narita Express')).toBeInTheDocument();

  // Inline night stepper updates planned nights immediately.
  fireEvent.click(screen.getByRole('button', { name: 'Increase nights in Tokyo', exact: true }));
  expect(screen.getByText('Planned 2 of 6 budgeted nights')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Decrease nights in Tokyo', exact: true }));
  expect(screen.getByText('Planned 1 of 6 budgeted nights')).toBeInTheDocument();

  // Region filter narrows places when adding stops.
  fireEvent.click(screen.getByRole('button', { name: '+ Add stop', exact: true }));
  fireEvent.click(screen.getByRole('group', { name: 'Filter places by region' }).querySelector('button:nth-child(6)')!); // Kyushu
  expect(screen.getByRole('button', { name: 'Add Fukuoka to itinerary', exact: true })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add Kyoto to itinerary', exact: true })).not.toBeInTheDocument();
});
