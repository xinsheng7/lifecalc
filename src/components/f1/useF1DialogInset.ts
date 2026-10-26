import { useEffect, type RefObject } from 'react';

// Keep focused controls and expanded sections clear of a wrapping sticky title.
export function useF1DialogInset(ref: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const dialog = ref.current;
    const heading = dialog?.querySelector<HTMLElement>('.f1-profile-heading');
    if (!dialog || !heading) return;
    const update = () => dialog.style.setProperty('--f1-dialog-heading-inset', `${heading.offsetHeight + 16}px`);
    const observer = new ResizeObserver(update);
    observer.observe(heading);
    update();
    return () => observer.disconnect();
  }, [ref]);
}
