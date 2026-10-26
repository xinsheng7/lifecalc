import { describe, expect, it } from 'vitest';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE } from '@/src/state/defaults';
import { createLifeCalcBackup, LIFECALC_BACKUP_VERSION, parseLifeCalcBackup } from '@/src/utils/backup';

const parking = {
  records: [{ id: 'ticket-1', occurredAt: '2026-09-02T10:30:00+08:00', amount: 15,
    note: 'Original note', createdAt: '2026-09-02T11:00:00+08:00' }],
  workDays: [1, 3, 5], benchmarkDailyRate: 12, pictureDateImportVersion: 1,
};

describe('parking backup v8', () => {
  it('round-trips records, dates, notes, workdays, and the benchmark', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE,
      undefined, undefined, undefined, undefined, undefined, undefined, parking);
    expect(backup.schemaVersion).toBe(LIFECALC_BACKUP_VERSION);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).parkingSaman).toEqual(parking);
  });

  it('leaves parking unspecified when importing an older backup', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE);
    for (const schemaVersion of [1, 2, 3, 4, 5, 6, 7]) {
      expect(parseLifeCalcBackup({ ...backup, schemaVersion, 'lifecalc.parkingSaman': undefined }).parkingSaman).toBeNull();
    }
  });

  it('requires valid parking data in version 8 instead of silently dropping it', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE);
    for (const invalid of [undefined, { records: [parking.records[0], parking.records[0]] },
      { ...parking, workDays: [7] }, { ...parking, benchmarkDailyRate: -1 },
      { ...parking, records: [{ ...parking.records[0], occurredAt: 'invalid' }] }]) {
      expect(() => parseLifeCalcBackup({ ...backup, 'lifecalc.parkingSaman': invalid })).toThrow('parking saman');
    }
  });
});
