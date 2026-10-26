import { useEffect, useRef } from 'react';
import type { ScenarioRecord } from '@/src/types/scenarios';
import type { TravelState } from '@/src/types/travel';

interface TripManagerProps {
  items: ScenarioRecord<TravelState>[];
  activeId: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDuplicate: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
}

export function TripManager({ items, activeId, onSelect, onNew, onDuplicate, onRename, onDelete }: TripManagerProps) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const active = items.find(item => item.id === activeId) ?? items[0];
  const close = () => { if (disclosure.current) disclosure.current.open = false; };
  const runAction = (action: () => void) => {
    close();
    disclosure.current?.querySelector('summary')?.focus();
    action();
  };

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!disclosure.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  return (
    <section className="trip-manager" aria-label="Travel scenarios">
      <label htmlFor="Travel-scenario-select">Saved trip
        <select id="Travel-scenario-select" value={activeId} onChange={event => onSelect(event.currentTarget.value)}>
          {items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <button type="button" className="trip-new-button" onClick={onNew}>+ New trip</button>
      <details ref={disclosure} className="trip-actions" onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); close(); event.currentTarget.querySelector('summary')?.focus(); }
      }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
        <summary aria-label="Trip actions" title="Trip actions"><span aria-hidden="true">⋯</span></summary>
        <div className="trip-actions-popover">
      <span className="trip-updated">Updated {new Date(active.updatedAt).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          <button type="button" onClick={() => runAction(onDuplicate)}>Duplicate trip</button>
          <button type="button" onClick={() => runAction(() => {
            const name = window.prompt('Trip name', active.name);
            if (name?.trim()) onRename(name.trim().slice(0, 80));
          })}>Rename trip</button>
          <button type="button" className="trip-delete-button" disabled={items.length <= 1} onClick={() => runAction(() => {
            if (window.confirm(`Delete “${active.name}”? You can undo this for 8 seconds.`)) onDelete();
          })}>Delete trip</button>
          {items.length <= 1 ? <small>Keep at least one saved trip.</small> : null}
        </div>
      </details>
    </section>
  );
}
