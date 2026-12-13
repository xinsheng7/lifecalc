'use client';

import { guardLinkedListEdit } from '@/src/utils/financeWorkflows';
import { normalizeFinanceState } from '@/src/state/defaults';
import type { ListItem } from '@/src/state/lists';

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

export type LocalStorageUpdate<T> = T | ((currentValue: T) => T);

import { prepareFinanceWrite } from '@/src/utils/transactionLedger';
import type { FinanceState } from '@/src/types/finance';
import { getLocalDateIso } from '@/src/utils/formatters';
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
    const commit = () => {
      let currentValue = initialValue;
      const currentStoredValue = getSnapshot();
      if (currentStoredValue !== null) {
        try { currentValue = normalize(JSON.parse(currentStoredValue)); }
        catch { if (key === 'lifecalc.finance') throw new Error('Finance data could not be read. Restore a backup before editing.'); }
      }
      const nextValue = typeof update === 'function' ? (update as (currentValue: T) => T)(currentValue) : update;
      if(key==='lifecalc.lists'){const rawFinance=getStorageClient().read('lifecalc.finance');if(rawFinance)guardLinkedListEdit(currentValue as ListItem[],nextValue as ListItem[],normalizeFinanceState(JSON.parse(rawFinance)));}
      const prepared = key === 'lifecalc.finance'
        ? prepareFinanceWrite(currentValue as FinanceState, nextValue as FinanceState, getLocalDateIso())
        : nextValue;
      return getStorageClient().write({ [key]: JSON.stringify(prepared) });
    };
    // Serialize finance edits across tabs; SQLite also checks the saved revision.
    return (key === 'lifecalc.finance' || key === 'lifecalc.lists') && navigator.locks
      ? navigator.locks.request('lifecalc-finance-edits', commit).then(result => result)
      : commit();
  }, [getSnapshot, initialValue, key, normalize]);

  const resetValue = useCallback(() => getStorageClient().write({ [key]: null }), [key]);

  return [value, setValue, resetValue] as const;
}
