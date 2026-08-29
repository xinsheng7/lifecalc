interface UndoNoticeProps {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

export function UndoNotice({ message, onUndo, onDismiss }: UndoNoticeProps) {
  return (
    <div className="undo-notice" role="status" aria-live="polite">
      <span>{message}</span>
      <button type="button" onClick={onUndo}>Undo</button>
      <button type="button" className="undo-dismiss" onClick={onDismiss} aria-label="Dismiss notification">×</button>
    </div>
  );
}
