import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MoreHorizontal, Pencil, Plus, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { ParkingAnalysisCard, type ParkingFilter } from '@/src/components/parking/ParkingAnalysisCard';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { PARKING_STORAGE_KEY, DEFAULT_PARKING_STATE, normalizeParkingState } from '@/src/state/parking';
import type { ParkingSamanRecord } from '@/src/types/parking';
import { calculateSamanAnalysis, getRecordTimePeriod } from '@/src/utils/samanCalculator';
import { handleTabListKeyDown } from '@/src/utils/accessibility';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';
import { formatCurrency } from '@/src/utils/formatters';
import { openModalWithScrollLock } from '@/src/utils/scrollLock';

type TimeStatus = NonNullable<ParkingSamanRecord['incidentTimeStatus']>;
interface RecordDraft { occurredAt: string; amount: string; note: string; timeStatus: TimeStatus }
function createId() { return crypto.randomUUID(); }
function localValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function makeDraft(record?: ParkingSamanRecord): RecordDraft {
  return { occurredAt: localValue(new Date(record?.occurredAt ?? Date.now())), amount: String(record?.amount ?? 10),
    note: record?.note ?? '', timeStatus: record ? record.incidentTimeStatus ?? 'unverified' : 'known' };
}
export function formatRecordDate(iso: string) {
  return new Intl.DateTimeFormat('en-MY', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(iso));
}
function formatTime(iso: string) {
  return new Intl.DateTimeFormat('en-MY', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}
function monthKey(iso: string) { return localValue(new Date(iso)).slice(0, 7); }

function ParkingRecordDialog({
  mode,
  draft,
  existingRecord,
  error,
  onChange,
  onSave,
  onClose,
}: {
  mode: 'manual' | 'edit';
  draft: RecordDraft;
  existingRecord?: ParkingSamanRecord;
  error: string;
  onChange: (next: RecordDraft) => void;
  onSave: (event: React.FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const backdropDismiss = useDialogBackdropDismiss(onClose);

  useLayoutEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    const unlock = openModalWithScrollLock(element);
    return () => {
      element.close();
      unlock();
    };
  }, []);

  const title = mode === 'edit' ? 'Edit record' : 'Manual entry';

  return (
    <dialog
      ref={dialogRef}
      className="parking-editor-dialog scrollbar-subtle"
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      {...backdropDismiss}
    >
      <form className="parking-dialog-frame" onSubmit={onSave}>
        <div className="parking-dialog-header">
          <div className="parking-dialog-title">
            <span className="parking-dialog-icon" aria-hidden="true">
              {mode === 'edit' ? <Pencil size={17} /> : <Plus size={18} />}
            </span>
            <div>
              <h2 id={titleId}>{title}</h2>
              {existingRecord ? (
                <span className="parking-dialog-summary">
                  {formatRecordDate(existingRecord.occurredAt)} · Added {formatRecordDate(existingRecord.createdAt)} at {formatTime(existingRecord.createdAt)}
                </span>
              ) : (
                <span className="parking-dialog-summary">Enter a past or confirmed parking ticket</span>
              )}
            </div>
          </div>
          <button type="button" className="parking-close-editor" autoFocus aria-label="Close record editor" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="parking-dialog-body">
          <div className="parking-editor-form">
            <label className="parking-field">
              <span>{draft.timeStatus === 'known' ? 'Incident date and time' : 'Stored date and time'}</span>
              <input type="datetime-local" required value={draft.occurredAt} onChange={event => onChange({ ...draft, occurredAt: event.target.value })} />
            </label>
            <label className="parking-field">
              <span>Amount (RM)</span>
              <input type="number" min="0" step="0.01" required value={draft.amount} onChange={event => onChange({ ...draft, amount: event.target.value })} />
            </label>
            <label className="parking-field parking-field-wide">
              <span>Incident time accuracy</span>
              <select value={draft.timeStatus} onChange={event => onChange({ ...draft, timeStatus: event.target.value as TimeStatus })}>
                <option value="known">Confirmed incident time</option>
                <option value="unknown">Incident time unknown</option>
                <option value="captured">Capture time only</option>
                <option value="unverified">Historical time unverified</option>
              </select>
            </label>
            <label className="parking-field parking-field-wide">
              <span>Location or note <small>optional</small></span>
              <input type="text" maxLength={160} placeholder="Location, car plate, or anything useful" value={draft.note} onChange={event => onChange({ ...draft, note: event.target.value })} />
            </label>
            {error ? <p className="parking-dialog-error" role="alert">{error}</p> : null}
            <p className="parking-editor-help">
              Only confirmed incident times enter time-of-day analysis. Stored dates still determine weekday and monthly totals.
            </p>
          </div>
        </div>
        <div className="parking-dialog-footer">
          <button type="button" className="parking-cancel-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="parking-save-button">{mode === 'edit' ? 'Save changes' : 'Save record'}</button>
        </div>
      </form>
    </dialog>
  );
}

export function ParkingSamanPage() {
  const [state, setState] = useLocalStorage(PARKING_STORAGE_KEY, DEFAULT_PARKING_STATE, normalizeParkingState);
  const [editorMode, setEditorMode] = useState<'manual' | 'edit' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RecordDraft>(() => makeDraft());
  const [dialogError, setDialogError] = useState('');
  const [status, setStatus] = useState('');
  const [lastAdded, setLastAdded] = useState<ParkingSamanRecord | null>(null);
  const [captureLocked, setCaptureLocked] = useState(false);
  const captureLock = useRef(false);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [activeFilter, setActiveFilter] = useState<ParkingFilter | null>(null);
  const [activeTab, setActiveTab] = useState<'records' | 'analysis'>('records');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState('newest');
  const [now, setNow] = useState(Date.now);
  const manualButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const update = () => { if (document.visibilityState === 'visible') setNow(Date.now()); };
    const closeMenus = (event: Event) => {
      const target = event.target;
      for (const node of document.querySelectorAll<HTMLDetailsElement>('.parking-record-actions[open]')) {
        if (!(target instanceof Node) || !node.contains(target)) {
          node.removeAttribute('open');
        }
      }
    };
    const timer = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    document.addEventListener('pointerdown', closeMenus);
    document.addEventListener('click', closeMenus);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      if (lockTimer.current) clearTimeout(lockTimer.current);
      document.removeEventListener('visibilitychange', update);
      document.removeEventListener('pointerdown', closeMenus);
      document.removeEventListener('click', closeMenus);
      window.removeEventListener('focus', update);
    };
  }, []);
  const records = useMemo(() => [...state.records].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)), [state.records]);
  const totalAmount = records.reduce((total, record) => total + record.amount, 0);
  const analysis = useMemo(() => calculateSamanAnalysis(records, new Date(now), state.workDays ?? [2, 3, 4], state.benchmarkDailyRate ?? 8.40),
    [records, now, state.workDays, state.benchmarkDailyRate]);
  const filtered = useMemo(() => records.filter(record => {
    const date = new Date(record.occurredAt);
    const day = localValue(date).slice(0, 10);
    if (query.trim() && !record.note.toLowerCase().includes(query.trim().toLowerCase())) return false;
    if ((from && day < from) || (to && day > to)) return false;
    if (!activeFilter) return true;
    if (activeFilter.type === 'day') return date.getDay() === activeFilter.value;
    if (activeFilter.type === 'period') return getRecordTimePeriod(record) === activeFilter.value;
    if (activeFilter.type === 'month') return monthKey(record.occurredAt) === activeFilter.value;
    return record.note.trim().toLowerCase() === String(activeFilter.value).trim().toLowerCase();
  }).sort((a, b) => (sort === 'oldest' ? 1 : -1) * (Date.parse(a.occurredAt) - Date.parse(b.occurredAt))), [records, query, from, to, sort, activeFilter]);
  const groups = useMemo(() => {
    const result = new Map<string, ParkingSamanRecord[]>();
    for (const record of filtered) {
      const key = monthKey(record.occurredAt);
      result.set(key, [...(result.get(key) ?? []), record]);
    }
    return [...result.entries()];
  }, [filtered]);
  const clearFilters = () => { setQuery(''); setFrom(''); setTo(''); setActiveFilter(null); };
  const restoreFocus = () => window.requestAnimationFrame(() => {
    const trigger = document.getElementById(`parking-actions-${editingId}`);
    (trigger ?? manualButton.current)?.focus();
  });
  const openEditor = (record?: ParkingSamanRecord) => {
    setDialogError('');
    setEditorMode(record ? 'edit' : 'manual'); setEditingId(record?.id ?? null); setDraft(makeDraft(record));
  };
  const closeEditor = () => {
    restoreFocus();
    setDialogError('');
    setEditorMode(null);
    setEditingId(null);
  };
  const handleQuickAdd = async () => {
    if (captureLock.current) return;
    captureLock.current = true; setCaptureLocked(true);
    lockTimer.current = setTimeout(() => { captureLock.current = false; setCaptureLocked(false); }, 2000);
    const stamp = new Date().toISOString();
    const record: ParkingSamanRecord = { id: createId(), occurredAt: stamp, createdAt: stamp, amount: 10, note: '', incidentTimeStatus: 'captured' };
    setLastAdded(record); clearFilters(); setSort('newest'); setStatus('Saving RM10.00 record…');
    const saved = await setState(current => ({ ...current, records: [record, ...current.records] }));
    setStatus(saved ? 'RM10.00 recorded. Capture time saved; confirm the incident time in Edit.' : 'Save is unconfirmed. Check the global save status before closing.');
  };
  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedDate = new Date(draft.occurredAt);
    const amount = Number(draft.amount);
    if (!Number.isFinite(parsedDate.getTime()) || !draft.amount.trim() || !Number.isFinite(amount) || amount < 0) {
      const message = 'Enter a valid date and a non-negative amount.';
      setDialogError(message);
      setStatus(message); return;
    }
    const existing = state.records.find(record => record.id === editingId);
    if (editorMode === 'edit' && !existing) {
      const message = 'This record is no longer available. Review History before saving.';
      setDialogError(message);
      setStatus(message); return;
    }
    // Keep original timestamp precision and offset when the user did not change the date/time input.
    const occurredAt = existing && draft.occurredAt === localValue(new Date(existing.occurredAt)) ? existing.occurredAt : parsedDate.toISOString();
    const record: ParkingSamanRecord = { id: existing?.id ?? createId(), occurredAt, amount, note: draft.note.trim(),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      ...(draft.timeStatus === 'unverified' && !existing?.incidentTimeStatus ? {} : { incidentTimeStatus: draft.timeStatus }) };
    restoreFocus(); setEditorMode(null); setEditingId(null); setLastAdded(null); setStatus('Saving record…');
    const saved = await setState(current => ({ ...current, records: existing
      ? current.records.map(item => item.id === record.id ? record : item) : [record, ...current.records] }));
    setStatus(saved ? (existing ? 'Record updated.' : 'Manual record added.') : 'Save is unconfirmed. Check the global save status.');
  };
  const handleDelete = async (record: ParkingSamanRecord) => {
    if (!window.confirm(`Delete the ${formatCurrency(record.amount)} parking saman from ${formatRecordDate(record.occurredAt)}?`)) return;
    if (editingId === record.id) { setEditorMode(null); setEditingId(null); }
    if (lastAdded?.id === record.id) setLastAdded(null);
    setStatus('Deleting record…');
    const saved = await setState(current => ({ ...current, records: current.records.filter(item => item.id !== record.id) }));
    setStatus(saved ? 'Record deleted.' : 'Deletion is unconfirmed. Check the global save status.');
    manualButton.current?.focus();
  };
  const undoCapture = async () => {
    if (!lastAdded) return;
    const captured = lastAdded;
    const currentRecord = state.records.find(record => record.id === captured.id);
    if (!currentRecord || (['occurredAt', 'createdAt', 'amount', 'note', 'incidentTimeStatus'] as const)
      .some(key => currentRecord[key] !== captured[key])) {
      setLastAdded(null); setStatus('This record changed. Use its actions to review it.'); return;
    }
    setLastAdded(null);
    const saved = await setState(current => ({ ...current, records: current.records.filter(record => record.id !== captured.id) }));
    setStatus(saved ? 'Quick capture undone.' : 'Undo is unconfirmed. Check the global save status.');
  };

  return (
    <div className="page-shell parking-saman-page">
      <PageHeader eyebrow="Personal record" title="Parking saman" description="Capture tickets, find past records, and understand your recorded costs."
        control={<dl className="parking-header-totals"><div><dt>Records</dt><dd>{records.length}</dd></div><div><dt>Recorded fines</dt><dd>{formatCurrency(totalAmount)}</dd></div></dl>} />
      <div className="parking-tab-bar" role="tablist" aria-label="Parking saman views" onKeyDown={handleTabListKeyDown}>
        {(['records', 'analysis'] as const).map(tab => <button key={tab} type="button" role="tab" id={`parking-tab-${tab}`}
          aria-controls={`parking-panel-${tab}`} aria-selected={activeTab === tab} tabIndex={activeTab === tab ? 0 : -1}
          onClick={() => setActiveTab(tab)}>{tab === 'records' ? 'Records' : 'Analysis'}</button>)}
      </div>
      <div className="parking-feedback"><p role="status" aria-live="polite">{status}</p>
        {lastAdded && state.records.some(record => record.id === lastAdded.id) && <div><button type="button" onClick={() => openEditor(lastAdded)}>Edit captured record</button><button type="button" onClick={() => void undoCapture()}>Undo capture</button></div>}
      </div>
      <div id="parking-panel-records" className="parking-tab-panel" role="tabpanel" aria-labelledby="parking-tab-records" hidden={activeTab !== 'records'} tabIndex={0}>
        <section className="parking-quick-card" aria-labelledby="parking-quick-title">
          <div><p className="eyebrow">Quick capture</p><h2 id="parking-quick-title">Record a ticket · RM10.00</h2><p>Saves the current capture time. Edit to confirm when the incident happened.</p></div>
          <div className="parking-quick-actions"><button type="button" className="parking-add-now" disabled={captureLocked} onClick={() => void handleQuickAdd()}>＋ Add now · RM10</button>
            <button ref={manualButton} type="button" className="parking-add-manual" onClick={() => openEditor()}>Add manually</button></div>
        </section>
        <section className="parking-history-card" aria-labelledby="parking-history-title">
          <div className="parking-section-heading"><h2 id="parking-history-title">Your records</h2><span className="parking-muted">{filtered.length} of {records.length} records</span></div>
          <div className="parking-history-tools">
            <label className="parking-field parking-search"><span>Search locations or notes</span><input type="search" value={query} placeholder="Find a record…" onChange={event => setQuery(event.target.value)} /></label>
            <label className="parking-field"><span>From date</span><input type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></label>
            <label className="parking-field"><span>To date</span><input type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></label>
            <label className="parking-field"><span>Sort by date</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
          </div>
          {(query || from || to || activeFilter) && <div className="parking-filter-notice"><span>{activeFilter ? `Analysis filter: ${activeFilter.label}` : 'History filters active'}</span><button type="button" onClick={clearFilters}>Clear filters</button></div>}
          <p className="parking-history-help">Dates and times use this device’s timezone. Unverified stored times are retained; added timestamps appear in record details.</p>
          {!filtered.length ? <div className="parking-empty-state"><h3>{records.length ? 'No matching records' : 'No parking saman recorded'}</h3><p>{records.length ? 'Try another search or clear your filters.' : 'Use Quick capture or add a past ticket manually.'}</p></div> : groups.map(([key, items]) =>
            <section className="parking-month-group" key={key} aria-label={key}><h3>{new Intl.DateTimeFormat('en-MY', { month: 'long', year: 'numeric' }).format(new Date(items[0].occurredAt))}<span>{items.length} {items.length === 1 ? 'record' : 'records'}</span></h3>
              <ol className="parking-record-list">{items.map(record => <li key={record.id} className={`parking-record${editingId === record.id ? ' parking-record-editing' : ''}`}>
                <div className="parking-record-when"><strong>{formatRecordDate(record.occurredAt)}</strong><time dateTime={record.occurredAt}>{record.incidentTimeStatus === 'known' ? formatTime(record.occurredAt) : record.incidentTimeStatus === 'unknown' ? 'Unknown incident time' : `${formatTime(record.occurredAt)} · ${record.incidentTimeStatus === 'captured' ? 'captured' : 'unverified'}`}</time></div>
                <div className="parking-record-note"><p>{record.note || <span className="parking-muted" aria-label="No location or note">—</span>}</p></div>
                <div className="parking-record-detail"><strong>{formatCurrency(record.amount)}</strong></div>
                <details
                  className="parking-record-actions"
                  onToggle={event => {
                    if (!event.currentTarget.open) return;
                    for (const node of document.querySelectorAll<HTMLDetailsElement>('.parking-record-actions[open]')) {
                      if (node !== event.currentTarget) node.removeAttribute('open');
                    }
                  }}
                  onKeyDown={event => { if (event.key === 'Escape') { event.currentTarget.removeAttribute('open'); event.currentTarget.querySelector('summary')?.focus(); } }}
                >
                  <summary id={`parking-actions-${record.id}`} aria-label={`Actions for record on ${formatRecordDate(record.occurredAt)}`} title="Record actions"><MoreHorizontal size={16} aria-hidden="true" /></summary>
                  <div className="parking-record-popover"><small>Added {formatRecordDate(record.createdAt)} · {formatTime(record.createdAt)}</small>
                    <button type="button" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); openEditor(record); }}><Pencil size={14} aria-hidden="true" /><span>Edit record</span></button>
                    <button type="button" className="parking-delete-button" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); void handleDelete(record); }}><Trash2 size={14} aria-hidden="true" /><span>Delete record</span></button></div>
                </details>
              </li>)}</ol>
            </section>)}
        </section>
      </div>
      <div id="parking-panel-analysis" className="parking-tab-panel" role="tabpanel" aria-labelledby="parking-tab-analysis" hidden={activeTab !== 'analysis'} tabIndex={0}>
        <ParkingAnalysisCard analysis={analysis} firstDate={records.at(-1)?.occurredAt} now={new Date(now)} activeFilter={activeFilter}
          onSelectFilter={filter => { setActiveFilter(filter); if (filter) { setQuery(''); setFrom(''); setTo(''); setActiveTab('records'); document.getElementById('parking-tab-records')?.focus(); } }}
          onToggleWorkDay={day => void setState(current => { const days = current.workDays ?? [2, 3, 4]; return { ...current, workDays: days.includes(day) ? days.filter(d => d !== day) : [...days, day] }; })}
          onChangeBenchmarkRate={rate => void setState(current => ({ ...current, benchmarkDailyRate: rate }))} />
      </div>
      {editorMode ? (
        <ParkingRecordDialog
          mode={editorMode}
          draft={draft}
          existingRecord={state.records.find(record => record.id === editingId)}
          error={dialogError}
          onChange={next => { setDialogError(''); setDraft(next); }}
          onSave={event => void handleSave(event)}
          onClose={closeEditor}
        />
      ) : null}
    </div>
  );
}
