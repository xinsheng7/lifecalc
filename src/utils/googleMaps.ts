/** This browser key is public by design; restrict it by website and API in Google Cloud. */
export const googleMapsKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? '';
export const googleMapsMapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID';

declare global {
  interface Window {
    lifecalcGoogleMapsReady?: () => void;
    gm_authFailure?: () => void;
  }
}

let loading: Promise<void> | undefined;
let authorizationFailed = false;
export function loadGoogleMaps(): Promise<void> {
  if (!googleMapsKey) return Promise.reject(new Error('Google Maps is not connected yet.'));
  if (authorizationFailed) return Promise.reject(new Error('Google Maps could not authorize this website.'));
  if (typeof google !== 'undefined' && typeof google.maps?.importLibrary === 'function') return Promise.resolve();
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.id = 'lifecalc-google-maps-sdk';
    const cleanup = () => { window.clearTimeout(timeout); delete window.lifecalcGoogleMapsReady; script.onerror = null; };
    const fail = () => { cleanup(); script.remove(); loading = undefined; reject(new Error('Google Maps could not connect. Use the route overview or try again.')); };
    const timeout = window.setTimeout(fail, 20000);
    window.gm_authFailure = () => { authorizationFailed = true; fail(); window.dispatchEvent(new Event('lifecalc.googlemaps.error')); };
    window.lifecalcGoogleMapsReady = () => { cleanup(); resolve(); };
    script.async = true;
    script.onerror = fail;
    script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key: googleMapsKey, v: 'weekly', loading: 'async', callback: 'lifecalcGoogleMapsReady', region: 'JP', language: 'en', auth_referrer_policy: 'origin' })}`;
    document.head.appendChild(script);
  });
  return loading;
}

export function googleMapsRequest<T>(request: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('Google Maps request timed out.')), 20000);
    request.then(resolve, reject).finally(() => window.clearTimeout(timeout));
  });
}
