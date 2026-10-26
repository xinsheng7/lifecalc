import type { ParkingSamanRecord, ParkingSamanState } from '@/src/types/parking';

export const PARKING_STORAGE_KEY = 'lifecalc.parkingSaman';
export const DEFAULT_PARKING_STATE: ParkingSamanState = {
  records: [], workDays: [2, 3, 4], benchmarkDailyRate: 8.40,
};

export function normalizeParkingState(value: unknown): ParkingSamanState {
  if (!value || typeof value !== 'object' || !Array.isArray((value as ParkingSamanState).records)) {
    return DEFAULT_PARKING_STATE;
  }
  const state = value as ParkingSamanState;
  const ids = new Set<string>();
  const records = state.records.flatMap((record): ParkingSamanRecord[] => {
    if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id
      || ids.has(record.id) || typeof record.occurredAt !== 'string'
      || !Number.isFinite(Date.parse(record.occurredAt))) return [];
    ids.add(record.id);
    return [{
      id: record.id,
      occurredAt: record.occurredAt,
      amount: Number.isFinite(record.amount) ? Math.max(0, record.amount) : 10,
      note: typeof record.note === 'string' ? record.note : '',
      createdAt: typeof record.createdAt === 'string' && Number.isFinite(Date.parse(record.createdAt))
        ? record.createdAt : record.occurredAt,
      ...(['known', 'captured', 'unknown', 'unverified'].includes(record.incidentTimeStatus ?? '')
        ? { incidentTimeStatus: record.incidentTimeStatus } : {}),
    }];
  });
  return {
    records,
    workDays: Array.isArray(state.workDays)
      ? [...new Set(state.workDays.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))]
      : [2, 3, 4],
    benchmarkDailyRate: typeof state.benchmarkDailyRate === 'number' && Number.isFinite(state.benchmarkDailyRate)
      ? Math.max(0, state.benchmarkDailyRate) : 8.40,
    ...(typeof state.pictureDateImportVersion === 'number'
      ? { pictureDateImportVersion: state.pictureDateImportVersion } : {}),
  };
}
