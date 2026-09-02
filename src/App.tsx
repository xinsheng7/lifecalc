import { useCallback, useEffect, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { RouteErrorBoundary } from '@/src/components/common/RouteErrorBoundary';
import { PERSISTENCE_EVENT } from '@/src/hooks/useLocalStorage';
import type { FinanceTab } from '@/src/types/finance';
import type { TravelTab } from '@/src/types/travel';
import { CommutePage } from '@/src/views/CommutePage';
import { DashboardPage } from '@/src/views/DashboardPage';
import { FinancePage } from '@/src/views/FinancePage';
import { GoalsPage } from '@/src/views/GoalsPage';
import { ParkingSamanPage } from '@/src/views/ParkingSamanPage';
import { TravelPage } from '@/src/views/TravelPage';
import { WorkLogPage } from '@/src/views/WorkLogPage';

type Theme = 'light' | 'dark';
type Page = 'home' | 'commute' | 'finance' | 'travel' | 'goals' | 'parking' | 'work' | 'not-found';

interface RouteState {
  page: Page;
  financeTab?: FinanceTab;
  travelTab?: TravelTab;
}

const PAGE_PATHS: Record<Exclude<Page, 'not-found'>, string> = {
  home: '/',
  commute: '/commute',
  finance: '/finance/cash',
  travel: '/travel/budget',
  goals: '/goals',
  parking: '/parking-saman',
  work: '/work',
};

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

function getRouteState(pathname = window.location.pathname): RouteState {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return { page: 'home' };
  if (path === '/commute') return { page: 'commute' };
  if (path === '/goals') return { page: 'goals' };
  if (path === '/parking-saman') return { page: 'parking' };
  if (path === '/work') return { page: 'work' };
  if (path === '/finance' || path === '/finance/cash') return { page: 'finance', financeTab: 'cash' };
  if (path === '/finance/runway') return { page: 'finance', financeTab: 'runway' };
  if (path === '/finance/subscriptions') return { page: 'finance', financeTab: 'subscriptions' };
  if (path === '/travel' || path === '/travel/budget') return { page: 'travel', travelTab: 'budget' };
  if (path === '/travel/transport') return { page: 'travel', travelTab: 'transport' };
  return { page: 'not-found' };
}

function getPageTitle(route: RouteState) {
  if (route.page === 'home') return 'LifeCalc — Everyday trade-offs, made clear';
  if (route.page === 'not-found') return 'Page not found — LifeCalc';
  const tab = route.financeTab ?? route.travelTab;
  const tabLabel = tab ? ` · ${tab.charAt(0).toUpperCase()}${tab.slice(1)}` : '';
  return `${route.page.charAt(0).toUpperCase()}${route.page.slice(1)}${tabLabel} — LifeCalc`;
}

export default function Home() {
  const [route, setRoute] = useState<RouteState>(getRouteState);
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [failedPersistenceKeys, setFailedPersistenceKeys] = useState<Set<string>>(() => new Set());
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const storageAvailable = failedPersistenceKeys.size === 0;
  const activePage = route.page;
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

  const navigate = useCallback((path: string, replace = false) => {
    const nextUrl = new URL(path, window.location.origin);
    const currentScenario = new URLSearchParams(window.location.search).get('scenario');
    const currentWorkspace = window.location.pathname.split('/').filter(Boolean)[0];
    const nextWorkspace = nextUrl.pathname.split('/').filter(Boolean)[0];
    if (currentScenario && currentWorkspace && currentWorkspace === nextWorkspace && !nextUrl.searchParams.has('scenario')) {
      nextUrl.searchParams.set('scenario', currentScenario);
    }
    const nextLocation = `${nextUrl.pathname}${nextUrl.search}`;
    if (`${window.location.pathname}${window.location.search}` !== nextLocation) {
      window.history[replace ? 'replaceState' : 'pushState']({}, '', nextLocation);
    }
    const nextRoute = getRouteState(nextUrl.pathname);
    setRoute(nextRoute);
    document.title = getPageTitle(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleNavigation = useCallback((event: ReactMouseEvent<HTMLAnchorElement>, path: string) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(path);
  }, [navigate]);

  useEffect(() => {
    document.title = getPageTitle(route);
    const handlePopState = () => setRoute(getRouteState());
    const handlePersistence = (event: Event) => {
      if (event instanceof CustomEvent
        && typeof event.detail?.key === 'string'
        && typeof event.detail?.persisted === 'boolean') {
        setFailedPersistenceKeys((currentKeys) => {
          const nextKeys = new Set(currentKeys);
          if (event.detail.persisted) nextKeys.delete(event.detail.key);
          else nextKeys.add(event.detail.key);
          return nextKeys;
        });
      }
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener(PERSISTENCE_EVENT, handlePersistence);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener(PERSISTENCE_EVENT, handlePersistence);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [route]);

  const toggleTheme = useCallback(() => {
    setTheme((prevTheme) => {
      const nextTheme = prevTheme === 'dark' ? 'light' : 'dark';
      applyDocumentTheme(nextTheme);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      } catch {
        // The theme still applies for the current session when storage is unavailable.
      }
      return nextTheme;
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInteractiveControl = activeEl instanceof HTMLElement && activeEl.matches(
        'input, textarea, select, button, a[href], [contenteditable]:not([contenteditable="false"])',
      );
      if (isInteractiveControl || event.metaKey || event.ctrlKey || event.altKey) return;

      const key = event.key.toLowerCase();
      if (key === '1' || key === 'h') {
        navigate('/');
      } else if (key === '2' || key === 'c') {
        navigate('/commute');
      } else if (key === '3' || key === 'f') {
        navigate('/finance/cash');
      } else if (key === '4' || key === 'v') {
        navigate('/travel/budget');
      } else if (key === '5' || key === 'g') {
        navigate('/goals');
      } else if (key === '6' || key === 'w') {
        navigate('/work');
      } else if (key === '7' || key === 'p') {
        navigate('/parking-saman');
      } else if (key === 't') {
        toggleTheme();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate, toggleTheme]);

  return (
    <main className="min-h-screen bg-canvas text-ink">
      <aside className="app-sidebar">
        <div>
          <a className="brand" href="/" aria-label="LifeCalc home" onClick={(event) => handleNavigation(event, '/')}>
            <img className="brand-logo" src="/lifecalc-logo.svg" alt="" aria-hidden="true" />
            <span>LifeCalc</span>
          </a>
          <p className="sidebar-label">Workspace</p>
          <nav className="sidebar-nav" aria-label="Main navigation">
            <a
              href="/"
              aria-current={activePage === 'home' ? 'page' : undefined}
              className={activePage === 'home' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/')}
            >
              <span className="nav-dot nav-dot-home" aria-hidden="true" />
              <span><strong>Home</strong><small>Your useful numbers</small></span>
            </a>
            <a
              href="/commute"
              aria-current={activePage === 'commute' ? 'page' : undefined}
              className={activePage === 'commute' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/commute')}
            >
              <span className="nav-dot nav-dot-coral" aria-hidden="true" />
              <span><strong>Commute</strong><small>Compare your routes</small></span>
            </a>
            <a
              href="/finance/cash"
              aria-current={activePage === 'finance' ? 'page' : undefined}
              className={activePage === 'finance' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/finance/cash')}
            >
              <span className="nav-dot nav-dot-green" aria-hidden="true" />
              <span><strong>Finance</strong><small>Plan your cash</small></span>
            </a>
            <a
              href="/travel/budget"
              aria-current={activePage === 'travel' ? 'page' : undefined}
              className={activePage === 'travel' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/travel/budget')}
            >
              <span className="nav-dot nav-dot-travel" aria-hidden="true" />
              <span><strong>Travel</strong><small>Plan your trips</small></span>
            </a>
            <a
              href="/goals"
              aria-current={activePage === 'goals' ? 'page' : undefined}
              className={activePage === 'goals' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/goals')}
            >
              <span className="nav-dot nav-dot-goals" aria-hidden="true" />
              <span><strong>Goals</strong><small>Plan what comes next</small></span>
            </a>
            <a
              href="/parking-saman"
              aria-current={activePage === 'parking' ? 'page' : undefined}
              className={activePage === 'parking' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/parking-saman')}
            >
              <span className="nav-dot nav-dot-parking" aria-hidden="true" />
              <span><strong>Parking Saman</strong><small>Keep a simple record</small></span>
            </a>
            <a
              href="/work"
              aria-current={activePage === 'work' ? 'page' : undefined}
              className={activePage === 'work' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/work')}
            >
              <span className="nav-dot nav-dot-work" aria-hidden="true" />
              <span><strong>Work Log</strong><small>Track version dates</small></span>
            </a>
          </nav>
        </div>
        <div className="sidebar-footer">
          <button className="theme-toggle" type="button" onClick={toggleTheme} aria-label={themeActionLabel} aria-pressed={theme === 'dark'} title={themeActionLabel}>
            <span className="theme-toggle-icon" aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
          <p className={storageAvailable ? 'sidebar-note storage-note-saved' : 'sidebar-note storage-note-session'}>
            {storageAvailable ? '● Saved locally' : '● Session only'}<br />Your numbers stay on this device.
          </p>
          {!isOnline ? <p className="offline-note" role="status">Offline · calculators still work</p> : null}
        </div>
      </aside>

      <div className="mobile-header">
        <a className="brand" href="/" aria-label="LifeCalc home" onClick={(event) => handleNavigation(event, '/')}>
          <img className="brand-logo" src="/lifecalc-logo.svg" alt="" aria-hidden="true" />
          <span>LifeCalc</span>
        </a>
        <div className="mobile-header-tools">
          {!isOnline ? <span className="mobile-offline-badge" role="status">Offline</span> : null}
          <button className="theme-toggle theme-toggle-mobile" type="button" onClick={toggleTheme} aria-label={themeActionLabel} aria-pressed={theme === 'dark'} title={themeActionLabel}>
            <span className="theme-toggle-icon" aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
          </button>
        </div>
      </div>

      <section id="workspace-panel" className="app-content">
        <span id="top" />
        <RouteErrorBoundary key={`${route.page}:${route.financeTab ?? route.travelTab ?? ''}`}>
          {activePage === 'home' ? (
            <DashboardPage onNavigate={(page, section) => navigate(section ? `/${page}/${section}` : PAGE_PATHS[page])} />
          ) : activePage === 'commute' ? (
            <CommutePage />
          ) : activePage === 'finance' ? (
            <FinancePage routeTab={route.financeTab} onRouteTabChange={(tab) => navigate(`/finance/${tab}`)} />
          ) : activePage === 'travel' ? (
            <TravelPage routeTab={route.travelTab} onRouteTabChange={(tab) => navigate(`/travel/${tab}`)} />
          ) : activePage === 'goals' ? (
            <GoalsPage />
          ) : activePage === 'parking' ? (
            <ParkingSamanPage />
          ) : activePage === 'work' ? (
            <WorkLogPage />
          ) : (
            <div className="not-found-card">
              <p className="eyebrow">404</p>
              <h1>This workspace does not exist.</h1>
              <p>The link may be outdated. Your saved LifeCalc data is still safe on this device.</p>
              <a href="/" onClick={(event) => handleNavigation(event, '/')}>Return home</a>
            </div>
          )}
        </RouteErrorBoundary>
      </section>

      <nav className="mobile-bottom-nav" aria-label="Mobile workspace navigation">
        <a
          href="/"
          aria-current={activePage === 'home' ? 'page' : undefined}
          className={activePage === 'home' ? 'mobile-bottom-item mobile-bottom-active' : 'mobile-bottom-item'}
          onClick={(event) => handleNavigation(event, '/')}
        >
          <span className="bottom-nav-dot nav-dot-home" aria-hidden="true" />
          <span>Home</span>
        </a>
        <a
          href="/commute"
          aria-current={activePage === 'commute' ? 'page' : undefined}
          className={activePage === 'commute' ? 'mobile-bottom-item mobile-bottom-active' : 'mobile-bottom-item'}
          onClick={(event) => handleNavigation(event, '/commute')}
        >
          <span className="bottom-nav-dot nav-dot-coral" aria-hidden="true" />
          <span>Commute</span>
        </a>
        <a
          href="/finance/cash"
          aria-current={activePage === 'finance' ? 'page' : undefined}
          className={activePage === 'finance' ? 'mobile-bottom-item mobile-bottom-active' : 'mobile-bottom-item'}
          onClick={(event) => handleNavigation(event, '/finance/cash')}
        >
          <span className="bottom-nav-dot nav-dot-green" aria-hidden="true" />
          <span>Finance</span>
        </a>
        <a
          href="/travel/budget"
          aria-current={activePage === 'travel' ? 'page' : undefined}
          className={activePage === 'travel' ? 'mobile-bottom-item mobile-bottom-active' : 'mobile-bottom-item'}
          onClick={(event) => handleNavigation(event, '/travel/budget')}
        >
          <span className="bottom-nav-dot nav-dot-travel" aria-hidden="true" />
          <span>Travel</span>
        </a>
        <a
          href="/goals"
          aria-current={activePage === 'goals' ? 'page' : undefined}
          className={activePage === 'goals' ? 'mobile-bottom-item mobile-bottom-active' : 'mobile-bottom-item'}
          onClick={(event) => handleNavigation(event, '/goals')}
        >
          <span className="bottom-nav-dot nav-dot-goals" aria-hidden="true" />
          <span>Goals</span>
        </a>
        <a
          href="/parking-saman"
          aria-current={activePage === 'parking' ? 'page' : undefined}
          className={activePage === 'parking' ? 'mobile-bottom-item mobile-bottom-active' : 'mobile-bottom-item'}
          onClick={(event) => handleNavigation(event, '/parking-saman')}
        >
          <span className="bottom-nav-dot nav-dot-parking" aria-hidden="true" />
          <span>Saman</span>
        </a>
        <a
          href="/work"
          aria-current={activePage === 'work' ? 'page' : undefined}
          className={activePage === 'work' ? 'mobile-bottom-item mobile-bottom-active' : 'mobile-bottom-item'}
          onClick={(event) => handleNavigation(event, '/work')}
        >
          <span className="bottom-nav-dot nav-dot-work" aria-hidden="true" />
          <span>Work</span>
        </a>
      </nav>
    </main>
  );
}
