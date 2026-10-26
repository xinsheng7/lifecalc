import type { ItineraryStop } from '@/src/types/travel';

/** Transition days include both cities and any zero-night visits between them. */
export function japanDayStops(stops: ItineraryStop[], day: number): ItineraryStop[] {
  if (day < 1 || !stops.some(stop => stop.nights > 0)) return [];
  let start = 1;
  return stops.filter(stop => {
    const active = day >= start && day <= start + stop.nights;
    start += stop.nights;
    return active;
  });
}
