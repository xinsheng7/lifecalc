import { useCallback, useEffect, useState } from 'react';
import type { BadmintonSnapshot } from '../types/badminton';
import { BADMINTON_REFRESH_MS, badmintonSnapshotValid } from '../utils/badminton';
import seed from '../data/badmintonCalendar.json';

const BADMINTON_CACHE = 'lifecalc.badminton.v1';
let memory: BadmintonSnapshot | undefined;
let pending: Promise<BadmintonSnapshot> | undefined;
let retryAt = 0;

function readBadminton() {
  if (memory) return memory;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(BADMINTON_CACHE) ?? 'null');
    if (badmintonSnapshotValid(saved)) memory = saved;
  } catch { /* Public calendar storage is optional. */ }
  if (!memory && badmintonSnapshotValid(seed)) memory = { ...seed, cached: true };
  return memory;
}

async function loadBadminton(force: boolean) {
  if (pending) return pending;
  if (Date.now() < retryAt) throw new Error('Calendar refresh unavailable. Please try again shortly.');
  // Always revalidate on opening the page. Only simultaneous requests share a fetch.
  pending = (async () => {
    const response = await fetch(`/api/badminton${force ? '?refresh=1' : ''}`, { cache: 'no-store', signal: AbortSignal.timeout(60_000) });
    const delay = Number(response.headers.get('Retry-After'));
    if (delay > 0) retryAt = Date.now() + Math.min(Math.max(delay * 1000, 60_000), 3_600_000);
    if (!response.ok) throw new Error('Calendar refresh unavailable. Check the official event site for changes.');
    const value: unknown = await response.json();
    if (!badmintonSnapshotValid(value)) throw new Error('The calendar could not be verified. Keeping the last saved calendar.');
    const previous = readBadminton();
    if (previous && Date.parse(value.fetchedAt) < Date.parse(previous.fetchedAt)) throw new Error('An older calendar was returned. Keeping the saved calendar.');
    if (previous?.tournaments.some(event => event.startDate <= value.windowEnd && event.endDate >= value.windowStart && !value.tournaments.some(current => current.id === event.id))) throw new Error('The calendar omitted previously listed events. Keeping the saved calendar.');
    memory = value;
    try { localStorage.setItem(BADMINTON_CACHE, JSON.stringify(value)); } catch { /* Keep in memory when storage is full. */ }
    return value;
  })().catch(error => {
    retryAt = Math.max(retryAt, Date.now() + 60_000);
    if (error instanceof TypeError || error instanceof DOMException) throw new Error('Calendar refresh unavailable. Check your connection and try again shortly.');
    throw error;
  }).finally(() => { pending = undefined; });
  return pending;
}

export function useBadminton() {
  const [snapshot, setSnapshot] = useState(readBadminton);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(Date.now);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    let active = true, busy = false;
    const update = async (force = false) => {
      if (busy || document.hidden && !force) return;
      busy = true;
      setLoading(true);
      try {
        const result = await loadBadminton(force);
        if (active) { setSnapshot(result); setError(result.warning); }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'The calendar is unavailable.');
      } finally { busy = false; if (active) { setLoading(false); setNow(Date.now()); } }
    };
    void update(revision > 0);
    const check = () => {
      setNow(Date.now());
      if (!document.hidden && Date.now() >= retryAt && (!memory || Date.now() - Date.parse(memory.fetchedAt) >= BADMINTON_REFRESH_MS)) void update();
    };
    const timer = window.setInterval(check, 60_000);
    window.addEventListener('focus', check); window.addEventListener('online', check); document.addEventListener('visibilitychange', check);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', check); window.removeEventListener('online', check); document.removeEventListener('visibilitychange', check); };
  }, [revision]);
  return { snapshot, loading, error, now, refresh, retryAt };
}
