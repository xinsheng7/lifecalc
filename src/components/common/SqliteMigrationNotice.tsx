import { LoadingLabel } from './LoadingIndicator';
import { useEffect, useState } from 'react';
import { getStorageClient } from '@/src/state/storageClient';

type MigrationState = 'checking' | 'ready' | 'importing' | 'error' | 'hidden';

function isLocalLifeCalc() {
  if (import.meta.env.MODE === 'test') return false;
  return window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
}

function readLifeCalcEntries() {
  const entries: Record<string, string> = {};
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key?.startsWith('lifecalc.')) continue;
    const value = window.localStorage.getItem(key);
    if (value !== null) entries[key] = value;
  }
  return entries;
}

export function SqliteMigrationNotice({ onSetupChange }: { onSetupChange?: (required: boolean) => void }) {
  const [state, setState] = useState<MigrationState>(() => isLocalLifeCalc() ? 'checking' : 'hidden');
  const [entryCount, setEntryCount] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    onSetupChange?.(state === 'ready' || state === 'importing' || state === 'error');
  }, [state, onSetupChange]);

  useEffect(() => {
    if (!isLocalLifeCalc()) return;

    const checkStatus = async () => {
      try {
        const response = await fetch('/api/storage/status', { cache: 'no-store' });
        if (!response.ok) throw new Error('The local SQLite service is not available.');
        const status = await response.json() as { initialized?: boolean };
        if (status.initialized) {
          setState('hidden');
          return;
        }
        setEntryCount(Object.keys(readLifeCalcEntries()).length);
        setState('ready');
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : 'Could not check SQLite.');
        setState('error');
      }
    };

    void checkStatus();
  }, []);

  const migrate = async () => {
    setState('importing');
    setErrorMessage('');
    try {
      const entries = readLifeCalcEntries();
      await getStorageClient().migrate(entries);
      window.location.reload();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not move the browser data.');
      setState('error');
    }
  };

  if (state === 'checking' || state === 'hidden') return null;

  return (
    <section className="sqlite-migration-notice" role="status" aria-live="polite">
      <div>
        <strong>Finish local storage setup</strong>
        <p>
          {entryCount > 0
            ? `Move this browser's ${entryCount} saved data group${entryCount === 1 ? '' : 's'} into the local SQLite file.`
            : 'Start this browser with the local SQLite database.'}
        </p>
        <p>Changes are not confirmed saved until setup completes. Keep this browser open.</p>
        {state === 'error' ? <small>{errorMessage}</small> : null}
      </div>
      <button type="button" onClick={() => void migrate()} disabled={state === 'importing'} aria-busy={state === 'importing'}>
        {state === 'importing' ? <LoadingLabel>Moving data…</LoadingLabel> : 'Move data to SQLite'}
      </button>
    </section>
  );
}
