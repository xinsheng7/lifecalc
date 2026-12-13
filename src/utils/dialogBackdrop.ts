import { useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';

function isOutsideDialog(dialog: HTMLDialogElement, clientX: number, clientY: number) {
  const rect = dialog.getBoundingClientRect();
  return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom;
}

/** Dismiss only when a backdrop click both starts and finishes outside the dialog box. */
export function useDialogBackdropDismiss(onDismiss: () => void, disabled = false) {
  const startedOnBackdrop = useRef(false);

  return {
    onPointerDown(event: PointerEvent<HTMLDialogElement>) {
      startedOnBackdrop.current =
        !disabled &&
        event.button === 0 &&
        event.target === event.currentTarget &&
        isOutsideDialog(event.currentTarget, event.clientX, event.clientY);
    },
    onPointerCancel() {
      startedOnBackdrop.current = false;
    },
    onClick(event: MouseEvent<HTMLDialogElement>) {
      const fromBackdrop = startedOnBackdrop.current;
      startedOnBackdrop.current = false;
      if (
        !disabled &&
        fromBackdrop &&
        event.target === event.currentTarget &&
        isOutsideDialog(event.currentTarget, event.clientX, event.clientY)
      ) {
        onDismiss();
      }
    },
  };
}
