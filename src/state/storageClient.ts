export const STORAGE_EVENT = 'lifecalc-storage';
export const PERSISTENCE_EVENT = 'lifecalc-persistence';
const OUTBOX_PREFIX = 'lifecalc-outbox:';

type Changes = Record<string, { value: string | null; expected: string | null }>;
interface PendingWrite { id: string; order: number; changes: Changes }

export function usesLocalSqlite() {
  return import.meta.env.MODE !== 'test'
    && (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');
}

/** The journal survives reloads; each entry is one atomic database transaction. */
export class StorageClient {
  private memory = new Map<string, string | null>();
  private journal = new Map<string, PendingWrite>();
  private revisions = new Map<string, number>();
  private flushing: Promise<boolean> | null = null;
  private syncing = new Map<string, Promise<void>>();

  constructor(
    private storage: Storage,
    private sqlite: boolean,
    private request: typeof fetch = (...args) => fetch(...args),
  ) {}

  private emit(key: string, persisted: boolean, message = '', pending = false) {
    window.dispatchEvent(new CustomEvent(PERSISTENCE_EVENT, {
      detail: { key, persisted, message, pending, timestamp: Date.now() },
    }));
  }

  private pending(): PendingWrite[] {
    const entries = new Map<string, PendingWrite>();
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (!key?.startsWith(OUTBOX_PREFIX)) continue;
      const entry = JSON.parse(this.storage.getItem(key) ?? 'null') as PendingWrite | null;
      if (!entry || typeof entry.id !== 'string' || !Number.isFinite(entry.order) || !entry.changes) {
        throw new Error('Pending saves could not be read. Keep this browser open and export your data.');
      }
      entries.set(entry.id, entry);
    }
    for (const [id, entry] of this.journal) entries.set(id, entry);
    return [...entries.values()].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  }

  private cacheRead(key: string) {
    if (this.memory.has(key)) return this.memory.get(key) ?? null;
    try { return this.storage.getItem(key); } catch { return null; }
  }

  read(key: string): string | null {
    if (this.sqlite) {
      try {
        const pending = this.pending().filter((entry) => Object.hasOwn(entry.changes, key));
        if (pending.length) return pending[pending.length - 1].changes[key].value;
      } catch { /* Keep the visible cache available if storage is inaccessible. */ }
    }
    return this.cacheRead(key);
  }

  private cacheWrite(key: string, value: string | null) {
    let stored = true;
    try {
      if (value === null) this.storage.removeItem(key);
      else this.storage.setItem(key, value);
      this.memory.delete(key);
    } catch {
      this.memory.set(key, value);
      stored = false;
    }
    this.revisions.set(key, (this.revisions.get(key) ?? 0) + 1);
    window.dispatchEvent(new CustomEvent(STORAGE_EVENT, { detail: key }));
    return stored;
  }

  write(values: Record<string, string | null>): Promise<boolean> {
    const changes: Changes = Object.fromEntries(Object.entries(values).map(([key, value]) => [
      key, { value, expected: this.read(key) },
    ]));
    if (!this.sqlite) {
      const saved = Object.entries(values).map(([key, value]) => this.cacheWrite(key, value));
      if (saved.length > 1 && !saved.every(Boolean)) {
        for (const [key, change] of Object.entries(changes)) this.cacheWrite(key, change.expected);
      }
      for (const key of Object.keys(values)) this.emit(key, saved.every(Boolean));
      return Promise.resolve(saved.every(Boolean));
    }

    let pending: PendingWrite[];
    try { pending = this.pending(); } catch {
      for (const key of Object.keys(values)) this.emit(key, false, 'Cannot read pending saves. Export your data before closing.');
      return Promise.resolve(false);
    }
    const entry: PendingWrite = {
      id: crypto.randomUUID(),
      order: Math.max(Date.now(), ...pending.map((item) => item.order + 1)),
      changes,
    };
    try { this.storage.setItem(`${OUTBOX_PREFIX}${entry.id}`, JSON.stringify(entry)); }
    catch { this.journal.set(entry.id, entry); }
    for (const [key, value] of Object.entries(values)) {
      this.cacheWrite(key, value);
      this.emit(key, false, 'Changes are waiting to be saved to SQLite.', true);
    }
    return this.flush().then(async (saved) => {
      // An edit can arrive as the previous drain is finishing.
      if (saved && this.pending().some((item) => item.id === entry.id)) return this.flush();
      return saved;
    });
  }

  private async json(url: string, init?: RequestInit) {
    const response = await this.request(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
      if (response.status === 409) throw new Error('Another browser changed these records. Choose which version to keep.');
      throw new Error('SQLite is unavailable. Pending changes will retry; keep this browser’s data.');
    }
    return response.json();
  }

  private async locked<T>(task: () => Promise<T>): Promise<T> {
    return navigator.locks ? navigator.locks.request('lifecalc-sqlite-writes', task) : task();
  }

  private remove(entry: PendingWrite) {
    if (this.journal.has(entry.id)) { this.journal.delete(entry.id); return; }
    this.storage.removeItem(`${OUTBOX_PREFIX}${entry.id}`);
  }

  flush(): Promise<boolean> {
    if (!this.sqlite) return Promise.resolve(true);
    if (this.flushing) return this.flushing;
    this.flushing = this.locked(async () => {
      try {
        if (!this.pending().length) return true;
        const status = await this.json('/api/storage/status');
        if (!status.initialized) throw new Error('Complete the one-time SQLite setup to save pending changes.');
        while (this.pending().length) {
          const entry = this.pending()[0];
          await this.json('/api/storage/batch', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ changes: entry.changes }),
          });
          // Cache acknowledged data before removing the journal, including after a reload.
          for (const [key, change] of Object.entries(entry.changes)) {
            if (!this.pending().some((other) => other.id !== entry.id && Object.hasOwn(other.changes, key))) {
              this.cacheWrite(key, change.value);
            }
          }
          this.remove(entry);
          for (const key of Object.keys(entry.changes)) {
            const more = this.pending().some((other) => Object.hasOwn(other.changes, key));
            this.emit(key, !more, more ? 'Changes are waiting to be saved to SQLite.' : '', more);
            window.dispatchEvent(new CustomEvent(STORAGE_EVENT, { detail: key }));
          }
        }
        return true;
      } catch (error) {
        const message = this.journal.size > 0
          ? 'Browser storage is full or blocked. Some pending edits only exist in this open page. Export your data before closing.'
          : error instanceof Error ? error.message : 'SQLite save failed.';
        let entries: PendingWrite[] = [];
        try { entries = this.pending(); } catch { /* Report the journal failure globally. */ }
        for (const key of new Set(entries.flatMap((entry) => Object.keys(entry.changes)))) this.emit(key, false, message);
        this.emit('sqlite.queue', false, message);
        return false;
      }
    }).then((saved) => {
      if (saved) this.emit('sqlite.queue', true);
      return saved;
    }).finally(() => { this.flushing = null; });
    return this.flushing;
  }

  synchronize(key: string): Promise<void> {
    if (!this.sqlite) return Promise.resolve();
    const existing = this.syncing.get(key);
    if (existing) return existing;
    const task = (async () => {
      const revision = this.revisions.get(key) ?? 0;
      const startingCache = this.cacheRead(key);
      try {
        if (!await this.flush()) return;
        if (this.pending().some((entry) => Object.hasOwn(entry.changes, key))) return;
        const status = await this.json('/api/storage/status');
        if (!status.initialized) { this.emit(key, false, 'Complete the one-time SQLite setup.'); return; }
        const result = await this.json(`/api/storage/${encodeURIComponent(key)}`);
        if ((this.revisions.get(key) ?? 0) !== revision
          || this.cacheRead(key) !== startingCache
          || this.pending().some((entry) => Object.hasOwn(entry.changes, key))) return;
        // A missing database key means deletion, never an implicit browser import.
        this.cacheWrite(key, result.found ? result.value : null);
        this.emit(key, true);
      } catch (error) {
        this.emit(key, false, error instanceof Error ? error.message : 'SQLite read failed.');
      }
    })().finally(() => this.syncing.delete(key));
    this.syncing.set(key, task);
    return task;
  }

  async migrate(entries: Record<string, string>) {
    if (this.flushing) await this.flushing;
    await this.locked(async () => {
      const captured = this.pending();
      const snapshot = { ...entries };
      const deletedKeys = new Set<string>();
      for (const entry of captured) {
        for (const [key, change] of Object.entries(entry.changes)) {
          if (change.value === null) { delete snapshot[key]; deletedKeys.add(key); }
          else { snapshot[key] = change.value; deletedKeys.delete(key); }
        }
      }
      await this.json('/api/storage/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: snapshot, deletedKeys: [...deletedKeys] }),
      });
      // The imported snapshot contains these edits; do not replay older values.
      for (const entry of captured) this.remove(entry);
    });
  }

  async resolvePending(keepLocal: boolean): Promise<boolean> {
    if (this.flushing) await this.flushing;
    try {
      await this.locked(async () => {
        const entries = this.pending();
        const latest = new Map<string, string | null>();
        for (const entry of entries) {
          for (const [key, change] of Object.entries(entry.changes)) {
            if (!latest.has(key)) {
              const result = await this.json(`/api/storage/${encodeURIComponent(key)}`);
              latest.set(key, result.found ? result.value : null);
            }
            change.expected = latest.get(key) ?? null;
            if (keepLocal) latest.set(key, change.value);
          }
          if (keepLocal) {
            this.storage.setItem(`${OUTBOX_PREFIX}${entry.id}`, JSON.stringify(entry));
            this.journal.delete(entry.id);
          }
        }
        if (!keepLocal) {
          for (const entry of entries) this.remove(entry);
          for (const [key, value] of latest) { this.cacheWrite(key, value); this.emit(key, true); }
        }
      });
      return this.flush();
    } catch { return false; }
  }
}

let client: StorageClient | undefined;
export function getStorageClient() {
  if (!client) {
    let storage: Storage;
    try { storage = window.localStorage; }
    catch {
      const unavailable = () => { throw new Error('Browser storage is blocked.'); };
      storage = { length: 0, key: () => null, getItem: () => null,
        setItem: unavailable, removeItem: unavailable, clear: unavailable };
    }
    client = new StorageClient(storage, usesLocalSqlite());
  }
  return client;
}

export function saveStorageBatch(values: Record<string, unknown | null>) {
  return getStorageClient().write(Object.fromEntries(Object.entries(values).map(([key, value]) => [
    key, value === null ? null : JSON.stringify(value),
  ])));
}
