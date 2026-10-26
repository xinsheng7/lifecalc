import { afterEach, describe, expect, it } from 'vitest';
import { lockPageScroll } from '@/src/utils/scrollLock';

afterEach(() => { document.documentElement.style.overflow = ''; document.body.style.overflow = ''; });

describe('overlay scroll locking', () => {
  it('keeps the page locked until all overlays close, including out-of-order cleanup', () => {
    document.documentElement.style.overflow = 'auto';
    document.body.style.overflow = 'scroll';
    const closeFirst = lockPageScroll(), closeSecond = lockPageScroll();
    closeFirst();
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(document.body.style.overflow).toBe('hidden');
    closeFirst(); // Cleanup may run more than once; it must not release another lock.
    expect(document.body.style.overflow).toBe('hidden');
    closeSecond();
    expect(document.documentElement.style.overflow).toBe('auto');
    expect(document.body.style.overflow).toBe('scroll');
  });
  it('supports a fresh lock after restoring original inline styles', () => {
    const release = lockPageScroll();
    release();
    expect(document.body.style.overflow).toBe('');
    const releaseAgain = lockPageScroll();
    expect(document.documentElement.style.overflow).toBe('hidden');
    releaseAgain();
    expect(document.documentElement.style.overflow).toBe('');
  });
});
