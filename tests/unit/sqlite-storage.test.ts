// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { createSqliteStorage, saveLocalBackupFile, validateLocalStorageRequest, type SqliteStorage } from '@/src/server/localSqlitePlugin';

const temporaryDirectories: string[] = [];
const openStores: SqliteStorage[] = [];

function makeStore() {
  const directory = mkdtempSync(join(tmpdir(), 'lifecalc-sqlite-test-'));
  temporaryDirectories.push(directory);
  const databasePath = join(directory, 'lifecalc.db');
  const storage = createSqliteStorage(databasePath);
  openStores.push(storage);
  return { databasePath, storage };
}

afterEach(() => {
  while (openStores.length > 0) openStores.pop()?.close();
  while (temporaryDirectories.length > 0) {
    const directory = temporaryDirectories.pop();
    if (directory) rmSync(directory, { recursive: true, force: true });
  }
});

describe('local SQLite storage', () => {
  it('includes pre-setup deletions in migration and rejects a second migration', () => {
    const { storage } = makeStore();
    storage.set('lifecalc.finance', 'old');
    storage.importEntries({ 'lifecalc.parkingSaman': 'parking' }, ['lifecalc.finance']);
    expect(storage.get('lifecalc.finance')).toBeNull();
    expect(() => storage.importEntries({ 'lifecalc.parkingSaman': 'overwrite' })).toThrow('already been initialized');
    expect(storage.get('lifecalc.parkingSaman')?.value).toBe('parking');
  });

  it('commits an import or reset as one transaction and accepts retries', () => {
    const { storage } = makeStore();
    const changes = {
      'lifecalc.finance': { expected: null, value: 'finance' },
      'lifecalc.parkingSaman': { expected: null, value: 'parking' },
    };
    storage.applyBatch(changes);
    storage.applyBatch(changes);
    expect(storage.status().keyCount).toBe(2);
    storage.applyBatch({
      'lifecalc.finance': { expected: 'finance', value: null },
      'lifecalc.parkingSaman': { expected: 'parking', value: null },
    });
    expect(storage.status().keyCount).toBe(0);
  });

  it('rejects an entire batch when one record changed in another browser', () => {
    const { storage } = makeStore();
    storage.set('lifecalc.finance', 'other browser');
    expect(() => storage.applyBatch({
      'lifecalc.parkingSaman': { expected: null, value: 'new parking' },
      'lifecalc.finance': { expected: 'old', value: 'new finance' },
    })).toThrow('Conflict');
    expect(storage.get('lifecalc.parkingSaman')).toBeNull();
    expect(storage.get('lifecalc.finance')?.value).toBe('other browser');
  });

  it('rolls back earlier writes if SQLite fails midway through a batch', () => {
    const { databasePath, storage } = makeStore();
    const connection = new DatabaseSync(databasePath);
    connection.exec(`CREATE TRIGGER fail_parking BEFORE INSERT ON app_state
      WHEN NEW.key = 'lifecalc.parkingSaman' BEGIN SELECT RAISE(ABORT, 'simulated disk failure'); END;`);
    connection.close();
    expect(() => storage.applyBatch({
      'lifecalc.finance': { expected: null, value: 'new finance' },
      'lifecalc.parkingSaman': { expected: null, value: 'new parking' },
    })).toThrow('simulated disk failure');
    expect(storage.status().keyCount).toBe(0);
  });

  it('creates a database and saves, loads, and deletes a LifeCalc value', () => {
    const { databasePath, storage } = makeStore();

    expect(storage.status()).toMatchObject({ initialized: false, keyCount: 0 });
    storage.set('lifecalc.parkingSaman', '{"records":[]}');

    expect(existsSync(databasePath)).toBe(true);
    expect(storage.get('lifecalc.parkingSaman')?.value).toBe('{"records":[]}');
    expect(storage.status().keyCount).toBe(1);

    storage.delete('lifecalc.parkingSaman');
    expect(storage.get('lifecalc.parkingSaman')).toBeNull();
  });

  it('imports the existing browser data as one transaction and marks setup complete', () => {
    const { databasePath, storage } = makeStore();
    storage.set('lifecalc.stale', 'remove me');

    storage.importEntries({
      'lifecalc.parkingSaman': '{"records":[{"amount":10}]}',
      'lifecalc.theme': 'dark',
    });

    expect(storage.status()).toMatchObject({ initialized: true, keyCount: 3 });
    expect(storage.get('lifecalc.stale')?.value).toBe('remove me');
    expect(storage.get('lifecalc.parkingSaman')?.value).toContain('"amount":10');
    expect(storage.get('lifecalc.theme')?.value).toBe('dark');

    openStores.pop()?.close();
    const reopenedStorage = createSqliteStorage(databasePath);
    openStores.push(reopenedStorage);
    expect(reopenedStorage.status()).toMatchObject({ initialized: true, keyCount: 3 });
    expect(reopenedStorage.get('lifecalc.parkingSaman')?.value).toContain('"amount":10');
  });

  it('rejects unrelated or malformed storage keys', () => {
    const { storage } = makeStore();

    expect(() => storage.set('other-app.data', 'x')).toThrow('Invalid LifeCalc storage key');
    expect(() => storage.importEntries({ 'not-lifecalc': 'x' })).toThrow('invalid storage entry');
  });

  it('saves valid LifeCalc JSON backups atomically into a local backups folder', () => {
    const { databasePath } = makeStore();
    const backupDir = join(dirname(databasePath), 'backups', 'json');
    const payload = JSON.stringify({ format: 'lifecalc-backup', schemaVersion: 16 });

    const saved = saveLocalBackupFile(backupDir, 'lifecalc-backup-2026-12-12.json', payload);

    expect(saved.filename).toBe('lifecalc-backup-2026-12-12.json');
    expect(existsSync(saved.path)).toBe(true);
    expect(readFileSync(saved.path, 'utf8')).toBe(payload);
  });

  it('rejects path traversal filenames and non-backup JSON payloads when saving local backups', () => {
    const { databasePath } = makeStore();
    const backupDir = join(dirname(databasePath), 'backups', 'json');
    const payload = JSON.stringify({ format: 'lifecalc-backup', schemaVersion: 16 });

    expect(() => saveLocalBackupFile(backupDir, '../evil.json', payload)).toThrow('Invalid backup filename.');
    expect(() => saveLocalBackupFile(backupDir, 'other.json', payload)).toThrow('Invalid backup filename.');
    expect(() => saveLocalBackupFile(backupDir, 'lifecalc-backup-2026-12-12.json', '{bad json')).toThrow('Invalid LifeCalc backup JSON.');
    expect(() => saveLocalBackupFile(backupDir, 'lifecalc-backup-2026-12-12.json', '{"format":"other"}')).toThrow('Invalid LifeCalc backup JSON.');
  });

  it('blocks cross-origin, DNS-rebinding, and non-JSON mutating requests to local storage API', () => {
    expect(validateLocalStorageRequest({
      method: 'POST',
      headers: { host: '127.0.0.1:3000', origin: 'https://evil.example', 'content-type': 'application/json' },
    })).toMatchObject({ ok: false, statusCode: 403 });

    expect(validateLocalStorageRequest({
      method: 'POST',
      headers: { host: '127.0.0.1:3000', 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' },
    })).toMatchObject({ ok: false, statusCode: 403 });

    expect(validateLocalStorageRequest({
      method: 'GET',
      headers: { host: 'evil.example:3000' },
    })).toMatchObject({ ok: false, statusCode: 403 });

    expect(validateLocalStorageRequest({
      method: 'POST',
      headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000', 'content-type': 'text/plain' },
    })).toMatchObject({ ok: false, statusCode: 415 });

    expect(validateLocalStorageRequest({
      method: 'POST',
      headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json; charset=utf-8' },
    })).toEqual({ ok: true });

    expect(validateLocalStorageRequest({
      method: 'GET',
      headers: { host: 'localhost:3000', 'sec-fetch-site': 'same-origin' },
    })).toEqual({ ok: true });
  });
});
