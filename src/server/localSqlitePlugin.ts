import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Connect, Plugin, PreviewServer, ViteDevServer } from 'vite';

const MAX_REQUEST_BYTES = 10 * 1024 * 1024;
const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024;
const BACKUP_FILENAME_PATTERN = /^lifecalc-backup-\d{4}-\d{2}-\d{2}\.json$/;
const STORAGE_PREFIX = 'lifecalc.';

interface StoredRow {
  value: string;
  updated_at: string;
}

interface CountRow {
  count: number;
}

interface MetadataRow {
  value: string;
}

export interface SqliteStorage {
  applyBatch: (changes: Record<string, { value: string | null; expected: string | null }>) => void;
  close: () => void;
  delete: (key: string) => void;
  get: (key: string) => { value: string; updatedAt: string } | null;
  importEntries: (entries: Record<string, string>, deletedKeys?: string[]) => void;
  status: () => { initialized: boolean; keyCount: number; databasePath: string };
  set: (key: string, value: string) => void;
}

function isStorageKey(key: string) {
  return key.startsWith(STORAGE_PREFIX) && key.length <= 200;
}

export function createSqliteStorage(databasePath: string): SqliteStorage {
  const absolutePath = resolve(databasePath);
  mkdirSync(dirname(absolutePath), { recursive: true });

  const database = new DatabaseSync(absolutePath);
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS app_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    ) STRICT;
  `);

  const getStatement = database.prepare(
    'SELECT value, updated_at FROM app_state WHERE key = ?',
  );
  const setStatement = database.prepare(`
    INSERT INTO app_state (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at
  `);
  const deleteStatement = database.prepare('DELETE FROM app_state WHERE key = ?');
  const countStatement = database.prepare('SELECT COUNT(*) AS count FROM app_state');
  const metadataStatement = database.prepare(
    "SELECT value FROM app_metadata WHERE key = 'browser_import_completed'",
  );
  const markInitializedStatement = database.prepare(`
    INSERT INTO app_metadata (key, value)
    VALUES ('browser_import_completed', 'true')
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);

  return {
    applyBatch: (changes) => {
      const entries = Object.entries(changes);
      if (entries.length === 0 || entries.length > 200) throw new Error('Invalid batch size.');
      for (const [key, change] of entries) {
        if (!isStorageKey(key) || !change || typeof change !== 'object'
          || !(change.value === null || typeof change.value === 'string')
          || !(change.expected === null || typeof change.expected === 'string')) {
          throw new Error('Invalid storage change.');
        }
      }
      database.exec('BEGIN IMMEDIATE');
      try {
        for (const [key, change] of entries) {
          const row = getStatement.get(key) as unknown as StoredRow | undefined;
          const current = row?.value ?? null;
          // Repeating an acknowledged write is safe after a lost HTTP response.
          if (current !== change.expected && current !== change.value) {
            throw new Error('Conflict: saved data changed in another browser.');
          }
        }
        const updatedAt = new Date().toISOString();
        for (const [key, change] of entries) {
          if (change.value === null) deleteStatement.run(key);
          else setStatement.run(key, change.value, updatedAt);
        }
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => {
      database.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      database.close();
    },
    delete: (key) => {
      if (!isStorageKey(key)) throw new Error('Invalid LifeCalc storage key.');
      deleteStatement.run(key);
    },
    get: (key) => {
      if (!isStorageKey(key)) throw new Error('Invalid LifeCalc storage key.');
      const row = getStatement.get(key) as unknown as StoredRow | undefined;
      return row ? { value: row.value, updatedAt: row.updated_at } : null;
    },
    importEntries: (entries, deletedKeys = []) => {
      const normalizedEntries = Object.entries(entries);
      if (normalizedEntries.length > 200) throw new Error('Too many storage entries.');
      for (const [key, value] of normalizedEntries) {
        if (!isStorageKey(key) || typeof value !== 'string') {
          throw new Error('The import contains an invalid storage entry.');
        }
      }
      if (!Array.isArray(deletedKeys) || deletedKeys.length > 200
        || deletedKeys.some((key) => typeof key !== 'string' || !isStorageKey(key))) {
        throw new Error('Invalid deleted storage keys.');
      }

      database.exec('BEGIN IMMEDIATE');
      try {
        if ((metadataStatement.get() as unknown as MetadataRow | undefined)?.value === 'true') {
          throw new Error('Conflict: SQLite has already been initialized.');
        }
        const updatedAt = new Date().toISOString();
        for (const [key, value] of normalizedEntries) {
          setStatement.run(key, value, updatedAt);
        }
        for (const key of deletedKeys) deleteStatement.run(key);
        markInitializedStatement.run();
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    status: () => {
      const countRow = countStatement.get() as unknown as CountRow;
      const metadataRow = metadataStatement.get() as unknown as MetadataRow | undefined;
      return {
        initialized: metadataRow?.value === 'true',
        keyCount: Number(countRow.count),
        databasePath: absolutePath,
      };
    },
    set: (key, value) => {
      if (!isStorageKey(key)) throw new Error('Invalid LifeCalc storage key.');
      if (typeof value !== 'string') throw new Error('Storage value must be a string.');
      setStatement.run(key, value, new Date().toISOString());
    },
  };
}

async function readJsonBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buffer.length;
    if (totalBytes > MAX_REQUEST_BYTES) throw new Error('Request is too large.');
    chunks.push(buffer);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) as unknown : {};
}

function sendJson(response: ServerResponse, statusCode: number, payload: unknown) {
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.end(JSON.stringify(payload));
}

const ALLOWED_LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

function isAllowedLocalHostname(hostname: string): boolean {
  return ALLOWED_LOCAL_HOSTS.has(hostname.toLowerCase());
}

function isAllowedLocalOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:' && isAllowedLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function parseHostHeaderHostname(host: string): string | null {
  try {
    return new URL(`http://${host}`).hostname;
  } catch {
    return null;
  }
}

export function validateLocalStorageRequest(
  request: Pick<IncomingMessage, 'method' | 'headers'>,
): { ok: true } | { ok: false; statusCode: number; error: string } {
  const secFetchSite = typeof request.headers['sec-fetch-site'] === 'string'
    ? request.headers['sec-fetch-site'].trim().toLowerCase()
    : '';
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return { ok: false, statusCode: 403, error: 'Cross-origin storage requests are forbidden.' };
  }

  const origin = typeof request.headers.origin === 'string' ? request.headers.origin.trim() : '';
  if (origin && !isAllowedLocalOrigin(origin)) {
    return { ok: false, statusCode: 403, error: 'Cross-origin storage requests are forbidden.' };
  }

  const host = typeof request.headers.host === 'string' ? request.headers.host.trim() : '';
  if (host) {
    const hostname = parseHostHeaderHostname(host);
    if (!hostname || !isAllowedLocalHostname(hostname)) {
      return { ok: false, statusCode: 403, error: 'Invalid host for local storage API.' };
    }
  }

  const method = (request.method ?? 'GET').toUpperCase();
  if (method === 'POST' || method === 'PUT') {
    const contentType = typeof request.headers['content-type'] === 'string'
      ? request.headers['content-type'].split(';')[0].trim().toLowerCase()
      : '';
    if (contentType !== 'application/json') {
      return { ok: false, statusCode: 415, error: 'Content-Type must be application/json.' };
    }
  }

  return { ok: true };
}

export function saveLocalBackupFile(
  backupDir: string,
  filename: string,
  content: string,
): { filename: string; path: string; directory: string } {
  if (typeof filename !== 'string' || !BACKUP_FILENAME_PATTERN.test(filename)) {
    throw new Error('Invalid backup filename.');
  }
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Invalid backup payload.');
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_BACKUP_FILE_BYTES) {
    throw new Error('Backup file is too large.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('Invalid LifeCalc backup JSON.');
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    (parsed as { format?: unknown }).format !== 'lifecalc-backup'
  ) {
    throw new Error('Invalid LifeCalc backup JSON.');
  }

  const resolvedDir = resolve(backupDir);
  mkdirSync(resolvedDir, { recursive: true });
  const targetPath = join(resolvedDir, filename);
  const tempPath = join(resolvedDir, `${filename}.${process.pid}.${Date.now()}.tmp`);
  writeFileSync(tempPath, content, 'utf8');
  renameSync(tempPath, targetPath);
  return { filename, path: targetPath, directory: resolvedDir };
}

export function createApiMiddleware(storage: SqliteStorage, backupDir: string): Connect.NextHandleFunction {
  return async (request, response, next) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (!url.pathname.startsWith('/api/storage')) {
      next();
      return;
    }

    const requestCheck = validateLocalStorageRequest(request);
    if (!requestCheck.ok) {
      sendJson(response, requestCheck.statusCode, { error: requestCheck.error });
      return;
    }

    try {
      if (url.pathname === '/api/storage/status' && request.method === 'GET') {
        sendJson(response, 200, storage.status());
        return;
      }

      if (url.pathname === '/api/storage/batch' && request.method === 'POST') {
        const body = await readJsonBody(request) as { changes?: unknown };
        if (!body?.changes || typeof body.changes !== 'object' || Array.isArray(body.changes)) {
          sendJson(response, 400, { error: 'A storage change map is required.' });
          return;
        }
        storage.applyBatch(body.changes as Parameters<SqliteStorage['applyBatch']>[0]);
        sendJson(response, 200, { saved: true });
        return;
      }

      if (url.pathname === '/api/storage/import' && request.method === 'POST') {
        if (storage.status().initialized) {
          sendJson(response, 409, { error: 'SQLite has already been initialized.' });
          return;
        }
        const body = await readJsonBody(request) as { entries?: unknown; deletedKeys?: string[] };
        if (!body.entries || typeof body.entries !== 'object' || Array.isArray(body.entries)) {
          sendJson(response, 400, { error: 'A storage entry map is required.' });
          return;
        }
        storage.importEntries(body.entries as Record<string, string>, body.deletedKeys);
        sendJson(response, 200, storage.status());
        return;
      }

      if (url.pathname === '/api/storage/backups' && request.method === 'POST') {
        const body = await readJsonBody(request) as { filename?: unknown; content?: unknown };
        if (typeof body.filename !== 'string' || typeof body.content !== 'string') {
          sendJson(response, 400, { error: 'Backup filename and JSON content are required.' });
          return;
        }
        const saved = saveLocalBackupFile(backupDir, body.filename, body.content);
        sendJson(response, 200, {
          saved: true,
          filename: saved.filename,
          path: saved.path,
          directory: saved.directory,
          relativePath: `data/backups/json/${saved.filename}`,
        });
        return;
      }

      const encodedKey = url.pathname.slice('/api/storage/'.length);
      if (!encodedKey) {
        sendJson(response, 404, { error: 'Storage key not found.' });
        return;
      }
      const key = decodeURIComponent(encodedKey);

      if (request.method === 'GET') {
        const stored = storage.get(key);
        sendJson(response, 200, stored ? { found: true, ...stored } : { found: false });
        return;
      }

      if (request.method === 'PUT') {
        const body = await readJsonBody(request) as { value?: unknown };
        if (typeof body.value !== 'string') {
          sendJson(response, 400, { error: 'A string value is required.' });
          return;
        }
        storage.set(key, body.value);
        sendJson(response, 200, { saved: true });
        return;
      }

      if (request.method === 'DELETE') {
        storage.delete(key);
        sendJson(response, 200, { deleted: true });
        return;
      }

      sendJson(response, 405, { error: 'Method not allowed.' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'SQLite request failed.';
      const statusCode = message.startsWith('Conflict:') ? 409 : message.startsWith('Invalid') || message.includes('required')
        || message.includes('too large') || message.includes('Too many') ? 400 : 500;
      sendJson(response, statusCode, { error: message });
    }
  };
}

function attachSqliteApi(server: ViteDevServer | PreviewServer) {
  const databasePath = process.env.LIFECALC_DB_PATH ?? resolve(process.cwd(), 'data', 'lifecalc.db');
  const backupDir = process.env.LIFECALC_BACKUP_DIR ?? resolve(dirname(databasePath), 'backups', 'json');
  const storage = createSqliteStorage(databasePath);
  server.middlewares.use(createApiMiddleware(storage, backupDir));
  server.httpServer?.once('close', () => storage.close());
}

export function localSqlitePlugin(): Plugin {
  return {
    name: 'lifecalc-local-sqlite',
    apply: 'serve',
    configureServer: attachSqliteApi,
    configurePreviewServer: attachSqliteApi,
  };
}
