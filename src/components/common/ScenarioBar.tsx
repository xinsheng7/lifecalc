import type { ScenarioRecord } from '@/src/types/scenarios';

interface ScenarioBarProps<T> {
  label: string;
  icon: string;
  items: Array<ScenarioRecord<T>>;
  activeId: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDuplicate: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
}

export function ScenarioBar<T>({
  label,
  icon,
  items,
  activeId,
  onSelect,
  onNew,
  onDuplicate,
  onRename,
  onDelete,
}: ScenarioBarProps<T>) {
  const active = items.find((item) => item.id === activeId) ?? items[0];
  const requestRename = () => {
    const name = window.prompt('Scenario name', active?.name ?? '');
    if (name?.trim()) onRename(name.trim().slice(0, 80));
  };

  return (
    <section className="scenario-bar" aria-label={`${label} scenarios`}>
      <label htmlFor={`${label}-scenario-select`}>
        <span className="scenario-label">
          <span className="scenario-icon" aria-hidden="true">{icon}</span>
          <span>{label}</span>
        </span>
        <select id={`${label}-scenario-select`} value={activeId} onChange={(event) => onSelect(event.currentTarget.value)}>
          {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <div className="scenario-meta">
        <span>{active ? `Updated ${new Date(active.updatedAt).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</span>
      </div>
      <div className="scenario-actions">
        <button type="button" onClick={onNew}>New</button>
        <button type="button" onClick={onDuplicate}>Duplicate</button>
        <button type="button" onClick={requestRename}>Rename</button>
        <button
          type="button"
          className="scenario-delete"
          onClick={onDelete}
          disabled={items.length <= 1}
          title={items.length <= 1 ? 'Keep at least one scenario' : 'Delete this scenario'}
          aria-label={items.length <= 1 ? 'Delete scenario (keep at least one scenario)' : 'Delete this scenario'}
        >
          Delete
        </button>
      </div>
    </section>
  );
}
