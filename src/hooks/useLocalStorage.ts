'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

const STORAGE_EVENT = 'lifecalc-storage';
export const PERSISTENCE_EVENT = 'lifecalc-persistence';
const memoryFallback = new Map<string, string | null>();

export function useLocalStorage<T>(key: string, initialValue: T, normalize: (value: unknown) => T) {
  const subscribe = useCallback((onStoreChange: () => void) => {
    const handleChange = (event: Event) => {
      if (event instanceof StorageEvent) {
        if (event.key !== null && event.key !== key) return;
        memoryFallback.delete(key);
      }
      if (event instanceof CustomEvent && event.detail !== key) return;
      onStoreChange();
    };

    window.addEventListener('storage', handleChange);
    window.addEventListener(STORAGE_EVENT, handleChange);
    return () => {
      window.removeEventListener('storage', handleChange);
      window.removeEventListener(STORAGE_EVENT, handleChange);
    };
  }, [key]);

  const getSnapshot = useCallback(() => {
    if (memoryFallback.has(key)) return memoryFallback.get(key) ?? null;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memoryFallback.get(key) ?? null;
    }
  }, [key]);

  const getServerSnapshot = useCallback(() => null, []);
  const storedValue = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const value = useMemo(() => {
    if (storedValue === null) return initialValue;
    try {
      return normalize(JSON.parse(storedValue));
    } catch {
      return initialValue;
    }
  }, [initialValue, normalize, storedValue]);

  const setValue = useCallback((nextValue: T) => {
    const serialized = JSON.stringify(nextValue);
    let persisted = true;
    try {
      window.localStorage.setItem(key, serialized);
      memoryFallback.delete(key);
    } catch {
      persisted = false;
      memoryFallback.set(key, serialized);
    }
    window.dispatchEvent(new CustomEvent(STORAGE_EVENT, { detail: key }));
    window.dispatchEvent(new CustomEvent(PERSISTENCE_EVENT, {
      detail: { key, persisted, timestamp: Date.now() },
    }));
    return persisted;
  }, [key]);

  const resetValue = useCallback(() => {
    let persisted = true;
    try {
      window.localStorage.removeItem(key);
      memoryFallback.delete(key);
    } catch {
      persisted = false;
      memoryFallback.set(key, null);
    }
    window.dispatchEvent(new CustomEvent(STORAGE_EVENT, { detail: key }));
    window.dispatchEvent(new CustomEvent(PERSISTENCE_EVENT, {
      detail: { key, persisted, timestamp: Date.now() },
    }));
    return persisted;
  }, [key]);

  return [value, setValue, resetValue] as const;
}
