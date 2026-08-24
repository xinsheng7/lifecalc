import { useEffect, useState } from 'react';
import { CommutePage } from '@/src/views/CommutePage';
import { DashboardPage } from '@/src/views/DashboardPage';
import { FinancePage } from '@/src/views/FinancePage';
import { WorkLogPage } from '@/src/views/WorkLogPage';

type Theme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'lifecalc.theme';

function getInitialTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyDocumentTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content',
    theme === 'dark' ? '#101512' : '#f5f6f2',
  );
}

export default function Home() {
  const [activePage, setActivePage] = useState<'home' | 'commute' | 'finance' | 'work'>('home');
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const themeActionLabel = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const nextTheme = event.newValue === 'dark' || event.newValue === 'light'
        ? event.newValue
        : window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      setTheme(nextTheme);
      applyDocumentTheme(nextTheme);
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    applyDocumentTheme(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // The theme still applies for the current session when storage is unavailable.
    }
  };

  return (
    <main className="min-h-screen bg-canvas text-ink">
      <aside className="app-sidebar">
        <div>
          <a className="brand" href="#top" aria-label="LifeCalc home" onClick={() => setActivePage('home')}>
            <img className="brand-logo" src="/lifecalc-logo.png?v=2" alt="" aria-hidden="true" />
            <span>LifeCalc</span>
          </a>
          <p className="sidebar-label">Workspace</p>
          <nav className="sidebar-nav" aria-label="Main navigation">
            <button
              className={activePage === 'home' ? 'nav-item nav-item-active' : 'nav-item'}
              type="button"
              onClick={() => setActivePage('home')}
            >
              <span className="nav-dot nav-dot-home" aria-hidden="true" />
              <span><strong>Home</strong><small>Your useful numbers</small></span>
            </button>
            <button
              className={activePage === 'commute' ? 'nav-item nav-item-active' : 'nav-item'}
              type="button"
              onClick={() => setActivePage('commute')}
            >
              <span className="nav-dot nav-dot-coral" aria-hidden="true" />
              <span><strong>Commute</strong><small>Compare your routes</small></span>
            </button>
            <button
              className={activePage === 'finance' ? 'nav-item nav-item-active' : 'nav-item'}
              type="button"
              onClick={() => setActivePage('finance')}
            >
              <span className="nav-dot nav-dot-green" aria-hidden="true" />
              <span><strong>Finance</strong><small>Plan your cash</small></span>
            </button>
            <button
              className={activePage === 'work' ? 'nav-item nav-item-active' : 'nav-item'}
              type="button"
              onClick={() => setActivePage('work')}
            >
              <span className="nav-dot nav-dot-work" aria-hidden="true" />
              <span><strong>Work Log</strong><small>Track version dates</small></span>
            </button>
          </nav>
        </div>
        <div className="sidebar-footer">
          <button className="theme-toggle" type="button" onClick={toggleTheme} aria-label={themeActionLabel} aria-pressed={theme === 'dark'} title={themeActionLabel}>
            <span className="theme-toggle-icon" aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
          <p className="sidebar-note">Private by design<br />Your numbers stay on this device.</p>
        </div>
      </aside>

      <div className="mobile-header">
        <a className="brand" href="#top" aria-label="LifeCalc home" onClick={() => setActivePage('home')}>
          <img className="brand-logo" src="/lifecalc-logo.png?v=2" alt="" aria-hidden="true" />
          <span>LifeCalc</span>
        </a>
        <div className="mobile-header-tools">
          <nav className="mobile-tabs" aria-label="Workspace">
            <button type="button" aria-current={activePage === 'home' ? 'page' : undefined} className={activePage === 'home' ? 'mobile-tab mobile-tab-active' : 'mobile-tab'} onClick={() => setActivePage('home')}>Home</button>
            <button type="button" aria-current={activePage === 'commute' ? 'page' : undefined} className={activePage === 'commute' ? 'mobile-tab mobile-tab-active' : 'mobile-tab'} onClick={() => setActivePage('commute')}>Commute</button>
            <button type="button" aria-current={activePage === 'finance' ? 'page' : undefined} className={activePage === 'finance' ? 'mobile-tab mobile-tab-active' : 'mobile-tab'} onClick={() => setActivePage('finance')}>Finance</button>
            <button type="button" aria-current={activePage === 'work' ? 'page' : undefined} className={activePage === 'work' ? 'mobile-tab mobile-tab-active' : 'mobile-tab'} onClick={() => setActivePage('work')}>Work</button>
          </nav>
          <button className="theme-toggle theme-toggle-mobile" type="button" onClick={toggleTheme} aria-label={themeActionLabel} aria-pressed={theme === 'dark'} title={themeActionLabel}>
            <span className="theme-toggle-icon" aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
          </button>
        </div>
      </div>

      <section id="workspace-panel" className="app-content">
        <span id="top" />
        {activePage === 'home' ? (
          <DashboardPage onNavigate={setActivePage} />
        ) : activePage === 'commute' ? (
          <CommutePage />
        ) : activePage === 'finance' ? (
          <FinancePage />
        ) : (
          <WorkLogPage />
        )}
      </section>
    </main>
  );
}
