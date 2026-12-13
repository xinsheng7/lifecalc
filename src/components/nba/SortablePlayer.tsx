import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { ReactNode } from 'react';

type SortableProps = { id: string; name: string; disabled?: boolean };

function usePlayerSortable({ id, name, disabled }: SortableProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled, transition: { duration: 180, easing: 'ease' } });
  const handle = <button type="button" className="nba-player-drag-handle" ref={setActivatorNodeRef} {...attributes} {...listeners} disabled={disabled} aria-label={`Reorder ${name}`} title={disabled ? 'Restore saved order to reorder players' : `Reorder ${name}`}><span aria-hidden="true">⠿</span></button>;
  return { setNodeRef, isDragging, handle, style: { transform: CSS.Transform.toString(transform), transition } };
}

export function SortablePlayerCard({ id, name, children }: SortableProps & { children: ReactNode }) {
  const { setNodeRef, style, isDragging, handle } = usePlayerSortable({ id, name });
  return <article ref={setNodeRef} style={style} className={`nba-player-card nba-player-sortable-card${isDragging ? ' nba-player-drag-placeholder' : ''}`}>{handle}{children}</article>;
}

export function SortablePlayerRow({ id, name, disabled, children }: SortableProps & { children: (handle: ReactNode) => ReactNode }) {
  const { setNodeRef, style, isDragging, handle } = usePlayerSortable({ id, name, disabled });
  return <tr ref={setNodeRef} style={style} className={isDragging ? 'nba-player-drag-placeholder' : undefined}>{children(handle)}</tr>;
}
