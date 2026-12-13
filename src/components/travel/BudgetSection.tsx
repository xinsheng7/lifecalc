import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { openModalWithScrollLock } from '@/src/utils/scrollLock';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';

const icons = {
  details: 'M12 21s7-6 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12ZM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  currency: 'M9 7h8a4 4 0 0 1 0 8h-2M15 17H7a4 4 0 0 1 0-8h2M9 12h6',
  flights: 'm3 10 7 2 7-8 3 1-5 9 4 4-1 2-6-3-4 4-2-1 2-6-6-2Z',
  daily: 'M5 3v7M9 3v7M3 3v5a4 4 0 0 0 8 0V3M7 12v9M19 3c-4 3-4 9 0 9V3Zm0 9v9',
  shopping: 'M4 7h16l1 14H3L4 7Zm4 0V5a4 4 0 0 1 8 0v2',
  buffer: 'M12 3 3 7v5c0 5 9 9 9 9s9-4 9-9V7l-9-4ZM8 12l3 3 5-6',
};

function SectionIcon({ icon }: { icon: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[icon]} /></svg>;
}

export function BudgetDialog({
  title,
  icon,
  summary,
  onClose,
  children,
}: {
  title: string;
  icon: keyof typeof icons;
  summary?: string;
  onClose: () => void;
  children: ReactNode;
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

  return (
    <dialog
      ref={dialogRef}
      className="budget-expense-dialog scrollbar-subtle"
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      {...backdropDismiss}
    >
      <div className="budget-dialog-header">
        <div className="budget-dialog-title">
          <span className="budget-dialog-icon"><SectionIcon icon={icon} /></span>
          <div>
            <h2 id={titleId}>{title}</h2>
            {summary ? <span className="budget-dialog-summary">{summary}</span> : null}
          </div>
        </div>
        <button type="button" className="budget-dialog-close" autoFocus aria-label={`Close ${title}`} onClick={onClose}>×</button>
      </div>
      <div className="budget-dialog-body">{children}</div>
      <div className="budget-dialog-footer">
        <button type="button" className="budget-dialog-done" onClick={onClose}>Done</button>
      </div>
    </dialog>
  );
}

export function BudgetSection({ title, icon, summary, description, defaultOpen = false, dialog = false, children }: {
  title: string; icon: keyof typeof icons; summary?: string; description?: string; defaultOpen?: boolean; dialog?: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);

  if (dialog) {
    const closeDialog = () => {
      setOpen(false);
      requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
    };

    return (
      <div className="budget-section budget-section-modal">
        <button
          ref={triggerRef}
          type="button"
          className="budget-section-trigger"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <SectionIcon icon={icon} />
          <span>{title}{description ? <small className="budget-section-description">{description}</small> : null}</span>
          {summary ? <small>{summary}</small> : null}
          <svg className="budget-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
        </button>
        {open ? (
          <BudgetDialog title={title} icon={icon} summary={summary ?? description} onClose={closeDialog}>
            {children}
          </BudgetDialog>
        ) : null}
      </div>
    );
  }

  return <details className="budget-section" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><SectionIcon icon={icon} /><span>{title}{description ? <small className="budget-section-description">{description}</small> : null}</span>{summary ? <small>{summary}</small> : null}<svg className="budget-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></summary>
    <div className="budget-section-content">{children}</div>
  </details>;
}
