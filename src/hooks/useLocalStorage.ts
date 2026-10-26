'use client';

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

export type LocalStorageUpdate<T> = T | ((currentValue: T) => T);

import { getStorageClient, STORAGE_EVENT } from '@/src/state/storageClient';
export { PERSISTENCE_EVENT } from '@/src/state/storageClient';

export function useLocalStorage<T>(key: string, initialValue: T, normalize: (value: unknown) => T) {
  useEffect(() => {
    const client = getStorageClient();
    const synchronize = () => { void client.synchronize(key); };
    synchronize();
    window.addEventListener('online', synchronize);
    window.addEventListener('focus', synchronize);
    const retry = window.setInterval(() => { void client.flush(); }, 15_000);
    return () => {
      window.removeEventListener('online', synchronize);
      window.removeEventListener('focus', synchronize);
      window.clearInterval(retry);
    };
  }, [key]);

  const subscribe = useCallback((onStoreChange: () => void) => {
    const handleChange = (event: Event) => {
      if (event instanceof StorageEvent) {
        if (event.key !== null && event.key !== key) return;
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

  const getSnapshot = useCallback(() => getStorageClient().read(key), [key]);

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

  const setValue = useCallback((update: LocalStorageUpdate<T>): Promise<boolean> => {
    let currentValue = initialValue;
    if (typeof update === 'function') {
      const currentStoredValue = getSnapshot();
      if (currentStoredValue !== null) {
        try {
          currentValue = normalize(JSON.parse(currentStoredValue));
        } catch {
          currentValue = initialValue;
        }
      }
    }
    const nextValue = typeof update === 'function'
      ? (update as (currentValue: T) => T)(currentValue)
      : update;
    const serialized = JSON.stringify(nextValue);
    return getStorageClient().write({ [key]: serialized });
  }, [getSnapshot, initialValue, key, normalize]);

  const resetValue = useCallback(() => getStorageClient().write({ [key]: null }), [key]);

  return [value, setValue, resetValue] as const;
}
