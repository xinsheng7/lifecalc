let locks = 0;
let restore: (() => void) | undefined;

/** Shared by overlays so closing one cannot unlock another still-open overlay. */
export function lockPageScroll() {
  if (locks++ === 0) {
    const root = document.documentElement, body = document.body;
    const rootOverflow = root.style.overflow, bodyOverflow = body.style.overflow;
    const padding = body.style.paddingRight;
    const position = { top: window.scrollY, left: window.scrollX };
    const location = window.location.href;
    // Compensate only for an actual classic gutter that will disappear on lock.
    // CSS support alone does not imply that this document reserves a gutter.
    const gap = window.innerWidth - root.clientWidth;
    if (!getComputedStyle(root).scrollbarGutter.includes('stable') && gap > 0) {
      body.style.paddingRight = `${(parseFloat(getComputedStyle(body).paddingRight) || 0) + gap}px`;
    }
    root.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    restore = () => {
      root.style.overflow = rootOverflow; body.style.overflow = bodyOverflow; body.style.paddingRight = padding;
      // Native dialog focus restoration can scroll its trigger into view before
      // React cleanup. Preserve the page position unless navigation changed it.
      if (window.location.href === location && (window.scrollY !== position.top || window.scrollX !== position.left)) {
        window.scrollTo({ ...position, behavior: 'instant' });
      }
    };
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--locks === 0) { restore?.(); restore = undefined; }
  };
}

/** Run native autofocus before paint, without letting it reposition the page. */
export function openModalWithScrollLock(dialog: HTMLDialogElement) {
  const position = { top: window.scrollY, left: window.scrollX };
  const unlock = lockPageScroll();
  try { dialog.showModal(); }
  catch (error) { unlock(); throw error; }
  if (window.scrollY !== position.top || window.scrollX !== position.left) window.scrollTo({ ...position, behavior: 'instant' });
  return unlock;
}
