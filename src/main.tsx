import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import './components/goals/goals.css';
import './components/parking/parking.css';
import './components/f1/championship.css';
import './components/f1/summary.css';
import './components/f1/calendar.css';
import './components/common/scrolling.css';
import './components/common/ui-system.css';
import './components/finance/finance-system.css';
import './components/common/application-layout.css';
import { installNetworkActivityTracker } from './state/networkActivity';

installNetworkActivityTracker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Offline support is progressive; the calculators remain available online.
    });
  });
}

if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.getRegistrations().then((registrations) =>
      Promise.all(registrations.map((registration) => registration.unregister())),
    );
    void caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith('lifecalc-')).map((key) => caches.delete(key))),
    );
  });
}
