'use client';

import { useDeferredValue, useMemo, useState } from 'react';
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

const WORK_LOG_PAGE_SIZE = 50;
const RELEASE_DATE_FORMATTER = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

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
  return RELEASE_DATE_FORMATTER.format(date);
}

export function WorkLogPage() {
  const [workLog, setWorkLog] = useLocalStorage<WorkLogState>(
    'lifecalc.workLog',
    DEFAULT_WORK_LOG_STATE,
    normalizeWorkLogState,
  );
  const [draft, setDraft] = useState<WorkVersionDraft>(createEmptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [currentPage, setCurrentPage] = useState(1);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({
    tone: 'neutral',
    message: 'Your version history stays private to this browser and is included in LifeCalc backups.',
  });

  const sortedAllEntries = useMemo(
    () => [...workLog.entries].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)),
    [workLog.entries],
  );
  const latestEntry = sortedAllEntries[0];

  const filteredEntries = useMemo(() => {
    const query = deferredSearchQuery.trim().toLowerCase();
    const sorted = sortOrder === 'newest' ? sortedAllEntries : [...sortedAllEntries].reverse();
    if (!query) return sorted;
    return sorted.filter((entry) =>
      entry.version.toLowerCase().includes(query) || entry.notes.toLowerCase().includes(query),
    );
  }, [deferredSearchQuery, sortOrder, sortedAllEntries]);
  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / WORK_LOG_PAGE_SIZE));
  const visiblePage = Math.min(currentPage, totalPages);
  const pageStart = (visiblePage - 1) * WORK_LOG_PAGE_SIZE;
  const visibleEntries = filteredEntries.slice(pageStart, pageStart + WORK_LOG_PAGE_SIZE);

  const resetDraft = () => {
    setDraft(createEmptyDraft());
    setEditingId(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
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
    const persisted = await setWorkLog((current) => ({
      entries: editingId
        ? current.entries.map((entry) => entry.id === editingId ? nextEntry : entry)
        : [nextEntry, ...current.entries],
    }));
    setSaveStatus({
      tone: persisted ? 'success' : 'neutral',
      message: persisted
        ? `${editingId ? 'Updated' : 'Added'} ${version}.`
        : `${editingId ? 'Updated' : 'Added'} ${version}, but saving is not confirmed. Check the storage notice before closing.`,
    });
    setCurrentPage(1);
    resetDraft();
  };

  const handleEdit = (entry: WorkVersion) => {
    setEditingId(entry.id);
    setDraft({ version: entry.version, releaseDate: entry.releaseDate, notes: entry.notes });
    setSaveStatus({ tone: 'neutral', message: `Editing ${entry.version}.` });
    document.getElementById('work-log-form')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  };

  const handleDelete = async (entry: WorkVersion) => {
    const versionLabel = entry.version.trim() || 'this version';
    if (!window.confirm(`Delete ${versionLabel} from your version history?`)) return;
    const persisted = await setWorkLog((current) => ({ entries: current.entries.filter((item) => item.id !== entry.id) }));
    if (editingId === entry.id) resetDraft();
    setSaveStatus({
      tone: persisted ? 'success' : 'neutral',
      message: persisted
        ? `Deleted ${versionLabel}.`
        : `Deletion of ${versionLabel} is not confirmed saved. Check the storage notice before closing.`,
    });
  };

  const copyChangelogMarkdown = async () => {
    if (filteredEntries.length === 0) return;
    const md = filteredEntries.map((entry) => {
      const dateFormatted = formatReleaseDate(entry.releaseDate);
      const notesText = entry.notes.trim() || 'No notes for this version.';
      return `### ${entry.version} (${dateFormatted})\n\n${notesText}\n`;
    }).join('\n');

    try {
      await navigator.clipboard.writeText(md);
      setSaveStatus({ tone: 'success', message: 'Copied changelog Markdown to clipboard!' });
    } catch {
      setSaveStatus({ tone: 'error', message: 'Could not copy to clipboard.' });
    }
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
            <div className="work-log-toolbar">
              {workLog.entries.length > 0 ? (
                <>
                  <button
                    type="button"
                    className="work-log-tool-button"
                    onClick={() => {
                      setSortOrder(sortOrder === 'newest' ? 'oldest' : 'newest');
                      setCurrentPage(1);
                    }}
                    title={`Sort order: ${sortOrder === 'newest' ? 'Newest first' : 'Oldest first'}`}
                  >
                    {sortOrder === 'newest' ? '↓ Newest' : '↑ Oldest'}
                  </button>
                  <button
                    type="button"
                    className="work-log-tool-button"
                    onClick={copyChangelogMarkdown}
                    title="Copy formatted Markdown changelog"
                  >
                    Copy Markdown
                  </button>
                </>
              ) : null}
              <span className="work-log-count">{filteredEntries.length}</span>
            </div>
          </div>

          {workLog.entries.length > 0 ? (
            <div className="work-log-search-container">
              <input
                type="search"
                className="work-log-search-input"
                placeholder="Search versions or release notes…"
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.currentTarget.value);
                  setCurrentPage(1);
                }}
                aria-label="Search versions or release notes"
              />
              {searchQuery ? (
                <button
                  type="button"
                  className="work-log-search-clear"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                  aria-label="Clear search"
                >×</button>
              ) : null}
            </div>
          ) : null}

          {filteredEntries.length === 0 ? (
            <div className="work-log-empty">
              <span aria-hidden="true">{searchQuery ? '?' : '01'}</span>
              <h3>{searchQuery ? 'No matching versions found' : 'No versions recorded yet'}</h3>
              <p>
                {searchQuery
                  ? 'Try a different search term or clear the filter.'
                  : 'Add a version and its release date. Your history will appear here, newest first.'}
              </p>
            </div>
          ) : (
            <ol className="work-log-list">
              {visibleEntries.map((entry) => (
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
          {filteredEntries.length > WORK_LOG_PAGE_SIZE ? (
            <nav className="work-log-pagination" aria-label="Work log pages">
              <button
                type="button"
                disabled={visiblePage === 1}
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
              >
                Previous
              </button>
              <span>
                Page {visiblePage} of {totalPages} · {pageStart + 1}–{Math.min(pageStart + WORK_LOG_PAGE_SIZE, filteredEntries.length)} of {filteredEntries.length}
              </span>
              <button
                type="button"
                disabled={visiblePage === totalPages}
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
              >
                Next
              </button>
            </nav>
          ) : null}
        </section>
      </div>
    </div>
  );
}
