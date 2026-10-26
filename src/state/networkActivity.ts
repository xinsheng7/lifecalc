let activeRequests = 0;
const activityListeners = new Set<() => void>();
export const networkActivity = {
  subscribe(listener: () => void) { activityListeners.add(listener); return () => { activityListeners.delete(listener); }; },
  getSnapshot: () => activeRequests,
};
export function beginNetworkActivity() {
  activeRequests++; activityListeners.forEach(listener => listener());
  let finished = false;
  return () => { if (!finished) { finished = true; activeRequests--; activityListeners.forEach(listener => listener()); } };
}
let installed = false;
/** Tracks all client fetches without changing requests, responses or error behavior. */
export function installNetworkActivityTracker() {
  if (installed) return;
  installed = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const finish = beginNetworkActivity();
    try { return await originalFetch(...args); } finally { finish(); }
  };
}
