import '@testing-library/jest-dom/vitest';

// jsdom does not implement native modal dialogs. Browser tests cover real focus,
// top-layer behavior, Escape, scroll locking and visible alignment.
if (typeof HTMLDialogElement !== 'undefined') {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable:true, writable:true, value:function(this:HTMLDialogElement) { this.open=true; } },
    close: { configurable:true, writable:true, value:function(this:HTMLDialogElement) { if(this.open){this.open=false;this.dispatchEvent(new Event('close'));} } },
  });
}
