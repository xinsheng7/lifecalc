import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it('prioritizes interactive player requests while preserving the four-request limit and normal FIFO order', async () => {
  vi.resetModules();
  const started: string[] = [];
  const releases = new Map<string, () => void>();
  vi.stubGlobal('fetch', vi.fn((url: string) => new Promise<Response>(resolve => {
    started.push(url); releases.set(url, () => resolve(Response.json({})));
  })));
  const { fetchFootballProvider } = await import('../../src/server/footballProvider');
  const active = ['a', 'b', 'c', 'd'].map(url => fetchFootballProvider(url));
  const background1 = fetchFootballProvider('schedule-1');
  const background2 = fetchFootballProvider('schedule-2');
  const player1 = fetchFootballProvider('player-1', 'interactive');
  const player2 = fetchFootballProvider('player-2', 'interactive');
  expect(started).toEqual(['a', 'b', 'c', 'd']);
  releases.get('a')!(); await active[0]; await Promise.resolve();
  expect(started.at(-1)).toBe('player-1');
  releases.get('b')!(); await active[1]; await Promise.resolve();
  expect(started.at(-1)).toBe('player-2');
  releases.get('c')!(); await active[2]; await Promise.resolve();
  expect(started.at(-1)).toBe('schedule-1');
  releases.get('d')!(); await active[3]; await Promise.resolve();
  expect(started.at(-1)).toBe('schedule-2');
  for (const key of ['schedule-1', 'schedule-2', 'player-1', 'player-2']) releases.get(key)!();
  await Promise.all([background1, background2, player1, player2]);
});
