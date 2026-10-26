import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('shared loading activity', () => {
  it('keeps loading until every concurrent operation finishes and finishes only once', async () => {
    const { beginNetworkActivity, networkActivity } = await import('../../src/state/networkActivity');
    const listener = vi.fn();
    const unsubscribe = networkActivity.subscribe(listener);
    const first = beginNetworkActivity(), second = beginNetworkActivity();
    expect(networkActivity.getSnapshot()).toBe(2);
    first(); first();
    expect(networkActivity.getSnapshot()).toBe(1);
    second();
    expect(networkActivity.getSnapshot()).toBe(0);
    expect(listener).toHaveBeenCalledTimes(4);
    unsubscribe();
    beginNetworkActivity()();
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it('preserves fetch arguments, response identity, failures and aborts without double installation', async () => {
    let resolve!: (response: Response) => void;
    const fetch = vi.fn(() => new Promise<Response>(done => { resolve = done; }));
    vi.stubGlobal('window', { fetch });
    const { installNetworkActivityTracker, networkActivity } = await import('../../src/state/networkActivity');
    installNetworkActivityTracker(); installNetworkActivityTracker();
    const options = { cache: 'no-store' as const };
    const pending = window.fetch('/api/example', options);
    expect(networkActivity.getSnapshot()).toBe(1);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/example', options);
    const response = new Response('{}'); resolve(response);
    expect(await pending).toBe(response);
    expect(networkActivity.getSnapshot()).toBe(0);
    for (const error of [new Error('Offline'), new DOMException('Cancelled', 'AbortError')]) {
      fetch.mockImplementationOnce(() => Promise.reject(error));
      await expect(window.fetch('/api/example')).rejects.toBe(error);
      expect(networkActivity.getSnapshot()).toBe(0);
    }
  });
});
