import { DEFAULT_COMMUTE_STATE, DEFAULT_TRAVEL_STATE, normalizeCommuteState, normalizeTravelState } from '@/src/state/defaults';
import type { CommuteState } from '@/src/types/commute';
import type { ScenarioCollection } from '@/src/types/scenarios';
import type { TravelState } from '@/src/types/travel';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createScenarioId(prefix: 'commute' | 'travel') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function cloneScenarioState<T>(state: T): T {
  if (typeof structuredClone === 'function') return structuredClone(state);
  return JSON.parse(JSON.stringify(state)) as T;
}

export function createCommuteScenarioCollection(state: CommuteState): ScenarioCollection<CommuteState> {
  return {
    activeId: 'commute-primary',
    items: [{ id: 'commute-primary', name: 'Current commute', updatedAt: new Date().toISOString(), state }],
  };
}

export function createTravelScenarioCollection(state: TravelState): ScenarioCollection<TravelState> {
  return {
    activeId: 'travel-primary',
    items: [{ id: 'travel-primary', name: 'Current trip', updatedAt: new Date().toISOString(), state }],
  };
}

function normalizeCollection<T>(
  value: unknown,
  fallback: ScenarioCollection<T>,
  normalizeState: (value: unknown) => T,
): ScenarioCollection<T> {
  if (!isRecord(value) || !Array.isArray(value.items)) return fallback;
  const items = value.items.flatMap((item) => {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id || typeof item.name !== 'string') return [];
    return [{
      id: item.id,
      name: item.name.trim().slice(0, 80) || 'Untitled scenario',
      updatedAt: typeof item.updatedAt === 'string' && Number.isFinite(Date.parse(item.updatedAt))
        ? item.updatedAt
        : new Date().toISOString(),
      state: normalizeState(item.state),
    }];
  });
  if (items.length === 0 || new Set(items.map((item) => item.id)).size !== items.length) return fallback;
  const requestedActiveId = typeof value.activeId === 'string' ? value.activeId : '';
  return {
    activeId: items.some((item) => item.id === requestedActiveId) ? requestedActiveId : items[0].id,
    items,
  };
}

export function normalizeCommuteScenarioCollection(value: unknown) {
  return normalizeCollection(
    value,
    createCommuteScenarioCollection(DEFAULT_COMMUTE_STATE),
    normalizeCommuteState,
  );
}

export function normalizeTravelScenarioCollection(value: unknown) {
  return normalizeCollection(
    value,
    createTravelScenarioCollection(DEFAULT_TRAVEL_STATE),
    normalizeTravelState,
  );
}
