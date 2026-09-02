import { useMemo, useState } from 'react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';

interface ParkingSamanRecord {
  id: string;
  occurredAt: string;
  amount: number | null;
  note: string;
  createdAt: string;
}

interface ParkingSamanState {
  records: ParkingSamanRecord[];
}

interface RecordDraft {
  occurredAt: string;
  amount: string;
  note: string;
}

const STORAGE_KEY = 'lifecalc.parkingSaman';
const EMPTY_STATE: ParkingSamanState = { records: [] };

function normalizeState(value: unknown): ParkingSamanState {
  if (!value || typeof value !== 'object' || !Array.isArray((value as ParkingSamanState).records)) {
    return EMPTY_STATE;
  }

  const records = (value as ParkingSamanState).records.flatMap((record) => {
    if (!record || typeof record !== 'object') return [];
    const candidate = record as Partial<ParkingSamanRecord>;
    if (typeof candidate.id !== 'string' || typeof candidate.occurredAt !== 'string') return [];
    if (Number.isNaN(new Date(candidate.occurredAt).getTime())) return [];
    return [{
      id: candidate.id,
      occurredAt: candidate.occurredAt,
      amount: typeof candidate.amount === 'number' && Number.isFinite(candidate.amount)
        ? Math.max(0, candidate.amount)
        : null,
      note: typeof candidate.note === 'string' ? candidate.note : '',
      createdAt: typeof candidate.createdAt === 'string' ? candidate.createdAt : candidate.occurredAt,
    }];
  });

  return { records };
}

function createId() {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `saman-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function toLocalDateTimeValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function makeDraft(record?: ParkingSamanRecord): RecordDraft {
  if (!record) return { occurredAt: toLocalDateTimeValue(new Date()), amount: '', note: '' };
  return {
    occurredAt: toLocalDateTimeValue(new Date(record.occurredAt)),
    amount: record.amount === null ? '' : String(record.amount),
    note: record.note,
  };
}

function formatRecordDate(isoDate: string) {
  return new Intl.DateTimeFormat('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(isoDate));
}

function formatRecordTime(isoDate: string) {
  return new Intl.DateTimeFormat('en-MY', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(isoDate));
}

function formatAmount(amount: number | null) {
  if (amount === null) return 'Not set';
  return new Intl.NumberFormat('en-MY', {
    style: 'currency',
    currency: 'MYR',
    minimumFractionDigits: 2,
  }).format(amount);
}

export function ParkingSamanPage() {
  const [state, setState] = useLocalStorage(STORAGE_KEY, EMPTY_STATE, normalizeState);
  const [editorMode, setEditorMode] = useState<'manual' | 'edit' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RecordDraft>(() => makeDraft());
  const [status, setStatus] = useState('Ready when you need it.');

  const records = useMemo(
    () => [...state.records].sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()),
    [state.records],
  );

  const handleQuickAdd = () => {
    const now = new Date();
    const record: ParkingSamanRecord = {
      id: createId(),
      occurredAt: now.toISOString(),
      amount: null,
      note: '',
      createdAt: now.toISOString(),
    };
    setState((current) => ({ records: [record, ...current.records] }));
    setStatus(`Recorded at ${formatRecordTime(record.occurredAt)}. You can add the amount or a note anytime.`);
  };

  const openManualEditor = () => {
    setEditorMode('manual');
    setEditingId(null);
    setDraft(makeDraft());
    setStatus('Choose the date and time, then save the record.');
  };

  const openRecordEditor = (record: ParkingSamanRecord) => {
    setEditorMode('edit');
    setEditingId(record.id);
    setDraft(makeDraft(record));
    setStatus('Editing saved record.');
    window.requestAnimationFrame(() => document.querySelector<HTMLElement>('.parking-editor-card')?.focus());
  };

  const closeEditor = () => {
    setEditorMode(null);
    setEditingId(null);
    setStatus('No changes made.');
  };

  const handleSave = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedDate = new Date(draft.occurredAt);
    if (Number.isNaN(parsedDate.getTime())) {
      setStatus('Please enter a valid date and time.');
      return;
    }
    const parsedAmount = draft.amount.trim() === '' ? null : Number(draft.amount);
    if (parsedAmount !== null && (!Number.isFinite(parsedAmount) || parsedAmount < 0)) {
      setStatus('Please enter a valid amount, or leave it blank.');
      return;
    }

    if (editorMode === 'edit' && editingId) {
      setState((current) => ({
        records: current.records.map((record) => record.id === editingId
          ? { ...record, occurredAt: parsedDate.toISOString(), amount: parsedAmount, note: draft.note.trim() }
          : record),
      }));
      setStatus('Record updated.');
    } else {
      const now = new Date().toISOString();
      setState((current) => ({
        records: [{
          id: createId(),
          occurredAt: parsedDate.toISOString(),
          amount: parsedAmount,
          note: draft.note.trim(),
          createdAt: now,
        }, ...current.records],
      }));
      setStatus('Manual record added.');
    }

    setEditorMode(null);
    setEditingId(null);
  };

  const handleDelete = (record: ParkingSamanRecord) => {
    if (!window.confirm(`Delete the parking saman record from ${formatRecordDate(record.occurredAt)}?`)) return;
    setState((current) => ({ records: current.records.filter((item) => item.id !== record.id) }));
    if (editingId === record.id) {
      setEditorMode(null);
      setEditingId(null);
    }
    setStatus('Record deleted.');
  };

  return (
    <div className="page-shell parking-saman-page">
      <PageHeader
        eyebrow="Personal record"
        title="Parking saman, kept simple."
        description="Capture the moment in one click, or add an older record manually. This log stays separate from Finance."
        control={(
          <div className="parking-record-count" aria-label={`${records.length} parking saman records`}>
            <span>Records</span>
            <strong>{records.length}</strong>
            <small>Saved on this device</small>
          </div>
        )}
      />

      <section className="parking-quick-card" aria-labelledby="parking-quick-title">
        <div>
          <p className="eyebrow">Quick capture</p>
          <h2 id="parking-quick-title">Got a parking saman?</h2>
          <p>Tap once and the current date and time are recorded immediately.</p>
        </div>
        <div className="parking-quick-actions">
          <button type="button" className="parking-add-now" onClick={handleQuickAdd}>
            <span aria-hidden="true">＋</span> Add now
          </button>
          <button type="button" className="parking-add-manual" onClick={openManualEditor}>
            Add manually
          </button>
        </div>
      </section>

      {editorMode ? (
        <section className="parking-editor-card" aria-labelledby="parking-editor-title" tabIndex={-1}>
          <div className="parking-section-heading">
            <div>
              <p className="eyebrow">{editorMode === 'edit' ? 'Edit record' : 'Manual entry'}</p>
              <h2 id="parking-editor-title">{editorMode === 'edit' ? 'Update this saman' : 'Add a past saman'}</h2>
            </div>
            <button type="button" className="parking-close-editor" onClick={closeEditor} aria-label="Close record editor">×</button>
          </div>
          <form className="parking-editor-form" onSubmit={handleSave}>
            <label className="parking-field">
              <span>Date and time</span>
              <input
                type="datetime-local"
                required
                value={draft.occurredAt}
                onChange={(event) => {
                  const occurredAt = event.currentTarget.value;
                  setDraft((current) => ({ ...current, occurredAt }));
                }}
              />
            </label>
            <label className="parking-field">
              <span>Amount <small>optional</small></span>
              <div className="parking-amount-input">
                <span>RM</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={draft.amount}
                  onChange={(event) => {
                    const amount = event.currentTarget.value;
                    setDraft((current) => ({ ...current, amount }));
                  }}
                />
              </div>
            </label>
            <label className="parking-field parking-field-wide">
              <span>Note <small>optional</small></span>
              <input
                type="text"
                maxLength={160}
                placeholder="Location, car plate, or anything useful"
                value={draft.note}
                onChange={(event) => {
                  const note = event.currentTarget.value;
                  setDraft((current) => ({ ...current, note }));
                }}
              />
            </label>
            <div className="parking-editor-actions">
              <button type="submit" className="parking-save-button">{editorMode === 'edit' ? 'Save changes' : 'Save record'}</button>
              <button type="button" className="parking-cancel-button" onClick={closeEditor}>Cancel</button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="parking-history-card" aria-labelledby="parking-history-title">
        <div className="parking-section-heading">
          <div>
            <p className="eyebrow">History</p>
            <h2 id="parking-history-title">Your records</h2>
          </div>
          <p className="parking-status" role="status" aria-live="polite">{status}</p>
        </div>

        {records.length === 0 ? (
          <div className="parking-empty-state">
            <span aria-hidden="true">P</span>
            <h3>No parking saman recorded</h3>
            <p>Use “Add now” the next time it happens. The exact click time will be saved here.</p>
          </div>
        ) : (
          <ol className="parking-record-list">
            {records.map((record) => (
              <li key={record.id} className={editingId === record.id ? 'parking-record parking-record-editing' : 'parking-record'}>
                <div className="parking-record-when">
                  <strong>{formatRecordDate(record.occurredAt)}</strong>
                  <time dateTime={record.occurredAt}>{formatRecordTime(record.occurredAt)}</time>
                </div>
                <div className="parking-record-detail">
                  <span>Amount</span>
                  <strong className={record.amount === null ? 'parking-amount-missing' : ''}>{formatAmount(record.amount)}</strong>
                </div>
                <div className="parking-record-note">
                  <span>Note</span>
                  <p>{record.note || 'No note added'}</p>
                </div>
                <div className="parking-record-actions">
                  <button type="button" onClick={() => openRecordEditor(record)}>Edit</button>
                  <button type="button" className="parking-delete-button" onClick={() => handleDelete(record)}>Delete</button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
