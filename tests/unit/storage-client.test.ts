import { afterEach, describe, expect, it, vi } from 'vitest';
import { PERSISTENCE_EVENT, StorageClient } from '@/src/state/storageClient';

const KEY = 'lifecalc.finance';
function service(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const batches: Array<Record<string, { value: string | null; expected: string | null }>> = [];
  let offline = false;
  let loseResponse = false;
  let initialized = true;
  const request = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (offline) throw new Error('Offline');
    const path = String(url);
    if (path.endsWith('/status')) return new Response(JSON.stringify({ initialized }));
    if (path.endsWith('/import')) {
      const body = JSON.parse(String(init?.body));
      for (const [key, value] of Object.entries(body.entries)) data.set(key, value as string);
      for (const key of body.deletedKeys ?? []) data.delete(key);
      initialized = true;
      return new Response('{}');
    }
    if (path.endsWith('/batch')) {
      const changes = JSON.parse(String(init?.body)).changes;
      batches.push(changes);
      for (const [key, change] of Object.entries(changes) as Array<[string, {value: string | null; expected: string | null}]>) {
        const current = data.get(key) ?? null;
        if (current !== change.expected && current !== change.value) return new Response('{}', { status: 409 });
      }
      for (const [key, change] of Object.entries(changes) as Array<[string, {value: string | null}]>) {
        if (change.value === null) data.delete(key); else data.set(key, change.value);
      }
      if (loseResponse) { loseResponse = false; throw new Error('Response lost'); }
      return new Response('{}');
    }
    const key = decodeURIComponent(path.split('/').pop()!);
    return new Response(JSON.stringify({ found: data.has(key), value: data.get(key) }));
  });
  return {
    data, batches, request,
    client: () => new StorageClient(window.localStorage, true, request),
    setOffline: (value: boolean) => { offline = value; },
    loseNextResponse: () => { loseResponse = true; },
    setInitialized: (value: boolean) => { initialized = value; },
  };
}

afterEach(() => { window.localStorage.clear(); vi.restoreAllMocks(); });

describe('SQLite persistence client', () => {
  it('can save to SQLite even when browser storage is blocked', async () => {
    const api = service();
    const blocked = { length: 0, getItem: () => null, key: () => null,
      setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); }, clear: () => {} };
    const client = new StorageClient(blocked, true, api.request);
    expect(await client.write({ [KEY]: 'new' })).toBe(true);
    expect(api.data.get(KEY)).toBe('new');
    expect(client.read(KEY)).toBe('new');
  });

  it('imports the latest pending snapshot and deletions without replaying earlier edits', async () => {
    const api = service({ 'lifecalc.workLog': 'old log' });
    api.setInitialized(false);
    const client = api.client();
    await client.write({ [KEY]: 'first', 'lifecalc.workLog': null });
    await client.write({ [KEY]: 'latest' });
    await client.migrate({ [KEY]: 'stale snapshot' });
    expect(await client.flush()).toBe(true);
    expect(api.data.get(KEY)).toBe('latest');
    expect(api.data.has('lifecalc.workLog')).toBe(false);
    expect(api.batches).toHaveLength(0);
  });

  it('keeps an offline edit through reload and retries before reading SQLite', async () => {
    const api = service({ [KEY]: 'old' });
    window.localStorage.setItem(KEY, 'old');
    api.setOffline(true);
    expect(await api.client().write({ [KEY]: 'new' })).toBe(false);
    const reloaded = api.client();
    expect(reloaded.read(KEY)).toBe('new');
    api.setOffline(false);
    await reloaded.synchronize(KEY);
    expect(api.data.get(KEY)).toBe('new');
    expect(reloaded.read(KEY)).toBe('new');
  });

  it('clears stale cache for a deleted key without recreating the database record', async () => {
    const api = service();
    window.localStorage.setItem(KEY, 'stale');
    await api.client().synchronize(KEY);
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(api.batches).toHaveLength(0);
  });

  it('persists pending deletions through reload', async () => {
    const api = service({ [KEY]: 'old' });
    window.localStorage.setItem(KEY, 'old');
    api.setOffline(true);
    await api.client().write({ [KEY]: null });
    const reloaded = api.client();
    expect(reloaded.read(KEY)).toBeNull();
    api.setOffline(false);
    await reloaded.synchronize(KEY);
    expect(api.data.has(KEY)).toBe(false);
  });

  it('acknowledges saves only after the HTTP response and preserves rapid-write order', async () => {
    const api = service();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const request = vi.fn(async (...args: Parameters<typeof fetch>) => {
      if (String(args[0]).endsWith('/batch')) await gate;
      return api.request(...args);
    });
    const events: boolean[] = [];
    const listener = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail.key === KEY) events.push(detail.persisted);
    };
    window.addEventListener(PERSISTENCE_EVENT, listener);
    try {
      const client = new StorageClient(window.localStorage, true, request);
      let finished = false;
      const first = client.write({ [KEY]: 'first' }).then((saved) => { finished = true; return saved; });
      const second = client.write({ [KEY]: 'second' });
      await vi.waitFor(() => expect(request.mock.calls.some(([url]) => String(url).endsWith('/batch'))).toBe(true));
      expect(finished).toBe(false);
      expect(events).not.toContain(true);
      release();
      expect(await first).toBe(true);
      expect(await second).toBe(true);
      expect(api.batches.map((batch) => batch[KEY].value)).toEqual(['first', 'second']);
      expect(api.data.get(KEY)).toBe('second');
      expect(client.read(KEY)).toBe('second');
      expect(events.at(-1)).toBe(true);
    } finally { release(); window.removeEventListener(PERSISTENCE_EVENT, listener); }
  });

  it('retries idempotently when the database committed but the response was lost', async () => {
    const api = service();
    api.loseNextResponse();
    expect(await api.client().write({ [KEY]: 'new' })).toBe(false);
    expect(api.data.get(KEY)).toBe('new');
    expect(await api.client().flush()).toBe(true);
    expect(api.data.get(KEY)).toBe('new');
    expect(Object.keys(window.localStorage).filter((key) => key.startsWith('lifecalc-outbox:'))).toHaveLength(0);
  });

  it('preserves both versions on conflict until the user chooses local edits', async () => {
    const api = service({ [KEY]: 'other browser' });
    window.localStorage.setItem(KEY, 'old');
    const client = api.client();
    expect(await client.write({ [KEY]: 'my edit' })).toBe(false);
    await client.synchronize(KEY);
    expect(client.read(KEY)).toBe('my edit');
    expect(api.data.get(KEY)).toBe('other browser');
    expect(await client.resolvePending(true)).toBe(true);
    expect(api.data.get(KEY)).toBe('my edit');
  });

  it('can discard a conflicting edit without overwriting the saved version', async () => {
    const api = service({ [KEY]: 'other browser' });
    window.localStorage.setItem(KEY, 'old');
    const client = api.client();
    await client.write({ [KEY]: 'my edit' });
    expect(await client.resolvePending(false)).toBe(true);
    expect(client.read(KEY)).toBe('other browser');
    expect(api.data.get(KEY)).toBe('other browser');
  });

  it('keeps all keys in an offline import together through recovery', async () => {
    const api = service();
    api.setOffline(true);
    await api.client().write({ [KEY]: 'finance', 'lifecalc.parkingSaman': 'parking' });
    api.setOffline(false);
    expect(await api.client().flush()).toBe(true);
    expect(api.batches).toHaveLength(1);
    expect(Object.keys(api.batches[0])).toEqual([KEY, 'lifecalc.parkingSaman']);
  });

  it('does not erase browser records before one-time migration', async () => {
    const api = service();
    api.setInitialized(false);
    window.localStorage.setItem(KEY, 'browser records');
    await api.client().synchronize(KEY);
    expect(window.localStorage.getItem(KEY)).toBe('browser records');
  });

  it('does not replace an edit made while a SQLite read is in flight', async () => {
    const api = service({ [KEY]: 'old' });
    window.localStorage.setItem(KEY, 'old');
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const request = vi.fn(async (...args: Parameters<typeof fetch>) => {
      const response = await api.request(...args);
      if (String(args[0]).endsWith(encodeURIComponent(KEY))) await gate;
      return response;
    });
    const client = new StorageClient(window.localStorage, true, request);
    const sync = client.synchronize(KEY);
    await vi.waitFor(() => expect(request.mock.calls.some(([url]) => String(url).endsWith(KEY))).toBe(true));
    await client.write({ [KEY]: 'new' });
    release();
    await sync;
    expect(client.read(KEY)).toBe('new');
  });
});
