'use client';

import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_WORK_LOG_STATE, isValidWorkLogDate, normalizeWorkLogState } from '@/src/state/defaults';
import type { WorkLogState, WorkVersion } from '@/src/types/work';

interface WorkVersionDraft {
  version: string;
  releaseDate: string;
  notes: string;
}

type SaveStatus = {
  tone: 'neutral' | 'success' | 'error';
  message: string;
};

function getTodayString() {
  const today = new Date();
  const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
}

function createEmptyDraft(): WorkVersionDraft {
  return { version: '', releaseDate: getTodayString(), notes: '' };
}

function createEntryId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `version-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatReleaseDate(value: string) {
  if (!isValidWorkLogDate(value)) return 'Date not set';
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function WorkLogPage() {
  const [workLog, setWorkLog] = useLocalStorage<WorkLogState>(
    'lifecalc.workLog',
    DEFAULT_WORK_LOG_STATE,
    normalizeWorkLogState,
  );
  const [draft, setDraft] = useState<WorkVersionDraft>(createEmptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({
    tone: 'neutral',
    message: 'Your version history stays private to this browser and is included in LifeCalc backups.',
  });

  const sortedEntries = useMemo(
    () => [...workLog.entries].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)),
    [workLog.entries],
  );
  const latestEntry = sortedEntries[0];

  const resetDraft = () => {
    setDraft(createEmptyDraft());
    setEditingId(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const version = draft.version.trim();
    if (!version || !isValidWorkLogDate(draft.releaseDate)) {
      setSaveStatus({ tone: 'error', message: 'Add a version name and a valid release date before saving.' });
      return;
    }

    const nextEntry: WorkVersion = {
      id: editingId ?? createEntryId(),
      version,
      releaseDate: draft.releaseDate,
      notes: draft.notes.trim(),
    };
    const entries = editingId
      ? workLog.entries.map((entry) => entry.id === editingId ? nextEntry : entry)
      : [nextEntry, ...workLog.entries];
    const persisted = setWorkLog({ entries });
    setSaveStatus({
      tone: persisted ? 'success' : 'neutral',
      message: persisted
        ? `${editingId ? 'Updated' : 'Added'} ${version}.`
        : `${editingId ? 'Updated' : 'Added'} ${version} for this session, but browser storage is unavailable.`,
    });
    resetDraft();
  };

  const handleEdit = (entry: WorkVersion) => {
    setEditingId(entry.id);
    setDraft({ version: entry.version, releaseDate: entry.releaseDate, notes: entry.notes });
    setSaveStatus({ tone: 'neutral', message: `Editing ${entry.version}.` });
    document.getElementById('work-log-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDelete = (entry: WorkVersion) => {
    const versionLabel = entry.version.trim() || 'this version';
    if (!window.confirm(`Delete ${versionLabel} from your version history?`)) return;
    const persisted = setWorkLog({ entries: workLog.entries.filter((item) => item.id !== entry.id) });
    if (editingId === entry.id) resetDraft();
    setSaveStatus({
      tone: persisted ? 'success' : 'neutral',
      message: persisted
        ? `Deleted ${versionLabel}.`
        : `Deleted ${versionLabel} for this session, but browser storage is unavailable.`,
    });
  };

  return (
    <div className="page-shell work-log-page">
      <PageHeader
        eyebrow="Work log"
        title="Remember what shipped, and when."
        description="Keep a simple release history for every version of your work, with the date and a short note about what changed."
        accent="green"
        control={(
          <div className="work-log-summary" aria-label={`${workLog.entries.length} versions logged`}>
            <span>Versions logged</span>
            <strong>{workLog.entries.length}</strong>
            <small>{latestEntry ? `Latest: ${formatReleaseDate(latestEntry.releaseDate)}` : 'Your first release starts here'}</small>
          </div>
        )}
      />

      <div className="work-log-layout">
        <section id="work-log-form" className="work-log-form-card" aria-labelledby="work-log-form-title">
          <div className="work-log-card-heading">
            <div>
              <p className="eyebrow">{editingId ? 'Update entry' : 'New entry'}</p>
              <h2 id="work-log-form-title">{editingId ? 'Edit this version' : 'Log a version'}</h2>
            </div>
            {editingId ? <button className="work-log-text-button" type="button" onClick={resetDraft}>Cancel</button> : null}
          </div>

          <form className="work-log-form" onSubmit={handleSubmit}>
            <label className="work-log-field" htmlFor="work-log-version">
              <span>Version</span>
              <input
                id="work-log-version"
                type="text"
                value={draft.version}
                maxLength={80}
                placeholder="e.g. v1.4.0"
                required
                onChange={(event) => setDraft({ ...draft, version: event.currentTarget.value })}
              />
            </label>
            <label className="work-log-field" htmlFor="work-log-release-date">
              <span>Release date</span>
              <input
                id="work-log-release-date"
                type="date"
                value={draft.releaseDate}
                min="0001-01-01"
                max="9999-12-31"
                required
                onChange={(event) => setDraft({ ...draft, releaseDate: event.currentTarget.value })}
              />
            </label>
            <label className="work-log-field work-log-field-wide" htmlFor="work-log-notes">
              <span>What changed <small>optional</small></span>
              <textarea
                id="work-log-notes"
                value={draft.notes}
                maxLength={2000}
                rows={5}
                placeholder="A quick note about the work in this version"
                onChange={(event) => setDraft({ ...draft, notes: event.currentTarget.value })}
              />
            </label>
            <button className="work-log-save-button" type="submit">{editingId ? 'Save changes' : 'Add version'}</button>
          </form>
          <p className={`work-log-status work-log-status-${saveStatus.tone}`} aria-live="polite">{saveStatus.message}</p>
        </section>

        <section className="work-log-history-card" aria-labelledby="work-log-history-title">
          <div className="work-log-card-heading">
            <div>
              <p className="eyebrow">Release history</p>
              <h2 id="work-log-history-title">Your versions</h2>
            </div>
            <span className="work-log-count">{workLog.entries.length}</span>
          </div>

          {sortedEntries.length === 0 ? (
            <div className="work-log-empty">
              <span aria-hidden="true">01</span>
              <h3>No versions recorded yet</h3>
              <p>Add a version and its release date. Your history will appear here, newest first.</p>
            </div>
          ) : (
            <ol className="work-log-list">
              {sortedEntries.map((entry) => (
                <li key={entry.id} className={editingId === entry.id ? 'work-log-entry work-log-entry-editing' : 'work-log-entry'}>
                  <div className="work-log-entry-date">
                    <time dateTime={entry.releaseDate}>{formatReleaseDate(entry.releaseDate)}</time>
                    <span aria-hidden="true" />
                  </div>
                  <div className="work-log-entry-body">
                    <div className="work-log-entry-heading">
                      <h3>{entry.version.trim() || 'Untitled version'}</h3>
                      <div className="work-log-entry-actions">
                        <button type="button" onClick={() => handleEdit(entry)}>Edit</button>
                        <button className="work-log-delete-button" type="button" onClick={() => handleDelete(entry)}>Delete</button>
                      </div>
                    </div>
                    <p className={entry.notes ? '' : 'work-log-entry-placeholder'}>{entry.notes || 'No notes for this version.'}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
