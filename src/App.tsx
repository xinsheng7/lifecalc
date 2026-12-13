import { Compass } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { RouteErrorBoundary } from '@/src/components/common/RouteErrorBoundary';
import { FinanceWorkflowProvider } from '@/src/components/finance/FinanceWorkflows';
import { QuickActions } from '@/src/components/common/QuickActions';
import { LoadingSpinner, NetworkActivity } from '@/src/components/common/LoadingIndicator';
import { ScrollRegion } from '@/src/components/common/ScrollRegion';
import { lockPageScroll } from '@/src/utils/scrollLock';
import { NavIcon } from '@/src/components/common/NavIcon';
import { SqliteMigrationNotice } from '@/src/components/common/SqliteMigrationNotice';
import { PERSISTENCE_EVENT } from '@/src/hooks/useLocalStorage';
import { getStorageClient, usesLocalSqlite } from '@/src/state/storageClient';
import type { FinanceTab } from '@/src/types/finance';
import type { TravelTab } from '@/src/types/travel';
import type { F1Tab } from '@/src/types/f1';
import { F1Page } from '@/src/views/F1Page';
import { FootballPage } from '@/src/views/FootballPage';
import { StocksPage } from '@/src/views/StocksPage';
import { NbaPage } from '@/src/views/NbaPage';
import { BadmintonPage } from '@/src/views/BadmintonPage';
import { DashboardPage } from '@/src/views/DashboardPage';
import { FinancePage } from '@/src/views/FinancePage';
import { GoalsPage } from '@/src/views/GoalsPage';
import { ParkingSamanPage } from '@/src/views/ParkingSamanPage';
import { TravelPage } from '@/src/views/TravelPage';
import { ListsPage } from '@/src/views/ListsPage';
import { WorkLogPage } from '@/src/views/WorkLogPage';
import { PokemonGoPage } from '@/src/views/PokemonGoPage';
import { GamingHubPage, type GamingHubTab } from '@/src/views/GamingHubPage';

type Theme = 'light' | 'dark';
type Page = 'stocks' | 'home' | 'finance' | 'travel' | 'goals' | 'parking' | 'work' | 'f1' | 'football' | 'nba' | 'badminton' | 'pokemon-go' | 'gaming' | 'lists' | 'not-found';
type PokemonGoTab = 'bag' | 'rotations';

interface RouteState {
  page: Page;
  financeTab?: FinanceTab;
  travelTab?: TravelTab;
  f1Tab?: F1Tab;
  pokemonGoTab?: PokemonGoTab;
  gamingTab?: GamingHubTab;
}

const PAGE_PATHS: Record<Exclude<Page, 'not-found'>, string> = {
  lists: '/lists',
  home: '/',
  finance: '/finance/overview',
  travel: '/travel/budget',
  goals: '/goals',
  parking: '/parking-saman',
  work: '/work',
  f1: '/f1/drivers',
  football: '/football',
  nba: '/nba',
  badminton: '/badminton',
  stocks: '/stocks',
  'pokemon-go': '/pokemon-go',
  gaming: '/gaming',
};

const THEME_STORAGE_KEY = 'lifecalc.theme';
const SCROLLBAR_STORAGE_KEY = 'lifecalc.scrollbars';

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
  if (path === '/lists') return { page: 'lists' };
  if (path === '/') return { page: 'home' };
  if (path === '/goals') return { page: 'goals' };
  if (path === '/parking-saman') return { page: 'parking' };
  if (path === '/work') return { page: 'work' };
  if (path === '/football') return { page: 'football' };
  if (path === '/stocks') return { page: 'stocks' };
  if (path === '/nba') return { page: 'nba' };
  if (path === '/badminton') return { page: 'badminton' };
  if (path === '/pokemon-go' || path === '/pokemon-go/rotations') return { page: 'pokemon-go', pokemonGoTab: 'rotations' };
  if (path === '/pokemon-go/bag') return { page: 'pokemon-go', pokemonGoTab: 'bag' };
  if (path === '/gaming' || path === '/gaming/updates') return { page: 'gaming', gamingTab: 'updates' };
  if (path === '/gaming/planner' || path === '/gaming/passes') return { page: 'gaming', gamingTab: 'planner' };
  if (path === '/f1' || path === '/f1/drivers') return { page: 'f1', f1Tab: 'drivers' };
  if (path === '/f1/dashboard') return { page: 'f1', f1Tab: 'dashboard' };
  if (path === '/f1/teams') return { page: 'f1', f1Tab: 'teams' };
  if (path === '/f1/calendar') return { page: 'f1', f1Tab: 'calendar' };
  if (path === '/f1/result') return { page: 'f1', f1Tab: 'result' };
  if (path === '/finance' || path === '/finance/overview') return { page: 'finance', financeTab: 'overview' };
  if (path === '/finance/cash' || path === '/finance/accounts') return { page: 'finance', financeTab: 'accounts' };
  if (path === '/finance/activity') return { page: 'finance', financeTab: 'activity' };
  if (path === '/finance/planning') return { page: 'finance', financeTab: 'planning' };
  if (path === '/finance/salary') return { page: 'finance', financeTab: 'salary' };
  if (path === '/finance/tax') return { page: 'finance', financeTab: 'tax' };
  if (path === '/finance/runway') return { page: 'finance', financeTab: 'runway' };
  if (path === '/finance/timeline') return { page: 'finance', financeTab: 'timeline' };
  if (path === '/finance/subscriptions') return { page: 'finance', financeTab: 'subscriptions' };
  if (path === '/finance/lists') return { page: 'finance', financeTab: 'lists' };
  if (path === '/finance/snapshots') return { page: 'finance', financeTab: 'snapshots' };
  if (path === '/travel' || path === '/travel/budget') return { page: 'travel', travelTab: 'budget' };
  if (path === '/travel/transport') return { page: 'travel', travelTab: 'transport' };
  if (path === '/travel/itinerary') return { page: 'travel', travelTab: 'itinerary' };
  if (path === '/travel/tracker') return { page: 'travel', travelTab: 'tracker' };
  return { page: 'not-found' };
}

function getPageTitle(route: RouteState) {
  if (route.page === 'home') return 'LifeCalc — Everyday trade-offs, made clear';
  if (route.page === 'not-found') return 'Page not found — LifeCalc';
  if (route.page === 'pokemon-go') {
    return route.pokemonGoTab === 'bag'
      ? 'Pokémon GO · Item bag — LifeCalc'
      : 'Pokémon GO · Raid & Max timeline — LifeCalc';
  }
  if (route.page === 'gaming') {
    return route.gamingTab === 'planner'
      ? 'Gaming Hub · Passes & spend — LifeCalc'
      : 'Gaming Hub · Patch schedules — LifeCalc';
  }
  if (route.page === 'nba') return 'NBA — LifeCalc';
  const tab = route.financeTab ?? route.travelTab ?? route.f1Tab;
  const tabLabel = tab ? ` · ${tab.charAt(0).toUpperCase()}${tab.slice(1)}` : '';
  return `${route.page.charAt(0).toUpperCase()}${route.page.slice(1)}${tabLabel} — LifeCalc`;
}

export default function Home() {
  const [route, setRoute] = useState<RouteState>(getRouteState);
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [visibleScrollbars, setVisibleScrollbars] = useState(() => document.documentElement.dataset.scrollbars === 'visible');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const moreTrigger = useRef<HTMLButtonElement>(null);
  const moreDialog = useRef<HTMLElement>(null);
  const [failedPersistenceKeys, setFailedPersistenceKeys] = useState<Set<string>>(() => new Set());
  const [pendingPersistenceKeys, setPendingPersistenceKeys] = useState<Set<string>>(() => new Set());
  const [storageMessage, setStorageMessage] = useState('');
  const [storageChecked, setStorageChecked] = useState(() => !usesLocalSqlite());
  const [storageSetupRequired, setStorageSetupRequired] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const storageAvailable = failedPersistenceKeys.size === 0 && pendingPersistenceKeys.size === 0;
  const activePage = route.page;
  const themeActionLabel = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';

  const toggleScrollbars = () => {
    const next = !visibleScrollbars;
    setVisibleScrollbars(next);
    document.documentElement.dataset.scrollbars = next ? 'visible' : 'quiet';
    try { localStorage.setItem(SCROLLBAR_STORAGE_KEY, next ? 'visible' : 'quiet'); } catch { /* Apply for this session when storage is unavailable. */ }
  };

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === SCROLLBAR_STORAGE_KEY || event.key === null) {
        const visible = event.key !== null && event.newValue === 'visible';
        setVisibleScrollbars(visible);
        document.documentElement.dataset.scrollbars = visible ? 'visible' : 'quiet';
      }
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
    setMobileMoreOpen(false);
    document.title = getPageTitle(nextRoute);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const navigateToHomeSection = useCallback((sectionId: string) => {
    navigate('/');
    window.setTimeout(() => document.getElementById(sectionId)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }), 50);
  }, [navigate]);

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
        setStorageChecked(true);
        setPendingPersistenceKeys((currentKeys) => {
          const nextKeys = new Set(currentKeys);
          if (event.detail.pending) nextKeys.add(event.detail.key);
          else nextKeys.delete(event.detail.key);
          return nextKeys;
        });
        if (!event.detail.persisted && !event.detail.pending && event.detail.message) setStorageMessage(event.detail.message);
        setFailedPersistenceKeys((currentKeys) => {
          const nextKeys = new Set(currentKeys);
          if (event.detail.persisted) nextKeys.delete(event.detail.key);
          else if (!event.detail.pending) nextKeys.add(event.detail.key);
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
      if (activeEl instanceof HTMLElement && activeEl.closest('dialog[open], [aria-modal="true"]')) return;
      const isInteractiveControl = activeEl instanceof HTMLElement && activeEl.matches(
        'input, textarea, select, button, a[href], [contenteditable]:not([contenteditable="false"])',
      );
      if (isInteractiveControl || event.metaKey || event.ctrlKey || event.altKey) return;

      const key = event.key.toLowerCase();
      if (key === '1' || key === 'h') {
        navigate('/');
      } else if (key === '3' || key === 'f') {
        navigate('/finance/overview');
      } else if (key === '4' || key === 'v') {
        navigate('/travel/budget');
      } else if (key === '5' || key === 'g') {
        navigate('/goals');
      } else if (key === '6' || key === 'w') {
        navigate('/work');
      } else if (key === '7' || key === 'p') {
        navigate('/parking-saman');
      } else if (key === '8') {
        navigate('/f1/drivers');
      } else if (key === 't') {
        toggleTheme();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate, toggleTheme]);

  useEffect(() => {
    if (!mobileMoreOpen) return;
    const unlock = lockPageScroll();
    const returnTo = moreTrigger.current;
    moreDialog.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const closeMenus = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setMobileMoreOpen(false); }
      if (event.key !== 'Tab') return;
      const controls = [...(moreDialog.current?.querySelectorAll<HTMLElement>('a[href], button') ?? [])];
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    const desktop = window.matchMedia('(min-width: 720px)');
    const closeOnResize = () => { if (desktop.matches) setMobileMoreOpen(false); };
    desktop.addEventListener('change', closeOnResize);
    window.addEventListener('keydown', closeMenus);
    return () => {
      unlock();
      desktop.removeEventListener('change', closeOnResize);
      window.removeEventListener('keydown', closeMenus);
      returnTo?.focus({ preventScroll: true });
    };
  }, [mobileMoreOpen]);

  return (
    <main className="min-h-screen bg-canvas text-ink">
      <aside className="app-sidebar" inert={mobileMoreOpen}>
        <div className="sidebar-main">
          <a className="brand" href="/" aria-label="LifeCalc home" onClick={(event) => handleNavigation(event, '/')}>
            <img className="brand-logo" src="/lifecalc-logo.svg" alt="" aria-hidden="true" />
            <span>LifeCalc</span>
          </a>
          <p className="sidebar-label">Overview</p>
          <ScrollRegion className="sidebar-nav" shellClassName="sidebar-navigation" label="Main navigation" role="navigation" axis="vertical" scrollbar="hidden">
            <a
              href="/" title="Home"
              aria-current={activePage === 'home' ? 'page' : undefined}
              className={activePage === 'home' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/')}
            >
              <span className="nav-dot nav-dot-home" aria-hidden="true" /><NavIcon page="home" />
              <span><strong>Home</strong><small>Your useful numbers</small></span>
            </a>
            <span className="sidebar-group-label">Plan</span>
            <a
              href="/finance/overview" title="Finance"
              aria-current={activePage === 'finance' ? 'page' : undefined}
              className={activePage === 'finance' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/finance/overview')}
            >
              <span className="nav-dot nav-dot-green" aria-hidden="true" /><NavIcon page="finance" />
              <span><strong>Finance</strong><small>Plan your cash</small></span>
            </a>
            <a
              href="/stocks" title="Stocks"
              aria-current={activePage === 'stocks' ? 'page' : undefined}
              className={activePage === 'stocks' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/stocks')}
            >
              <span className="nav-dot nav-dot-green" aria-hidden="true" /><NavIcon page="stocks" />
              <span><strong>Stocks</strong><small>US & Malaysia watchlist</small></span>
            </a>
            <a
              href="/travel/budget" title="Travel planner"
              aria-current={activePage === 'travel' ? 'page' : undefined}
              className={activePage === 'travel' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/travel/budget')}
            >
              <span className="nav-dot nav-dot-travel" aria-hidden="true" /><NavIcon page="travel" />
              <span><strong>Travel</strong><small>Plan your trips</small></span>
            </a>
            <a
              href="/goals" title="Goals"
              aria-current={activePage === 'goals' ? 'page' : undefined}
              className={activePage === 'goals' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/goals')}
            >
              <span className="nav-dot nav-dot-goals" aria-hidden="true" /><NavIcon page="goals" />
              <span><strong>Goals</strong><small>Plan what comes next</small></span>
            </a>
            <span className="sidebar-group-label">Track</span>
            <a
              href="/parking-saman" title="Parking Saman"
              aria-current={activePage === 'parking' ? 'page' : undefined}
              className={activePage === 'parking' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/parking-saman')}
            >
              <span className="nav-dot nav-dot-parking" aria-hidden="true" /><NavIcon page="parking" />
              <span><strong>Parking Saman</strong><small>Keep a simple record</small></span>
            </a>
            <a
              href="/work" title="Work"
              aria-current={activePage === 'work' ? 'page' : undefined}
              className={activePage === 'work' ? 'nav-item nav-item-active' : 'nav-item'}
              onClick={(event) => handleNavigation(event, '/work')}
            >
              <span className="nav-dot nav-dot-work" aria-hidden="true" /><NavIcon page="work" />
              <span><strong>Work</strong><small>Holidays &amp; work log</small></span>
            </a>
            <a href="/gaming" title="Gaming Hub" aria-current={activePage === 'gaming' ? 'page' : undefined} className={activePage === 'gaming' ? 'nav-item nav-item-active' : 'nav-item'} onClick={(event) => handleNavigation(event, '/gaming')}>
              <span className="nav-dot nav-dot-green" aria-hidden="true" /><NavIcon page="gaming" />
              <span><strong>Gaming</strong><small>Patches, passes &amp; spend</small></span>
            </a>
            <a href="/pokemon-go" title="Pokémon GO" aria-current={activePage === 'pokemon-go' ? 'page' : undefined} className={activePage === 'pokemon-go' ? 'nav-item nav-item-active' : 'nav-item'} onClick={(event) => handleNavigation(event, '/pokemon-go')}>
              <span className="nav-dot nav-dot-green" aria-hidden="true" /><NavIcon page="pokemon-go" />
              <span><strong>Pokémon GO</strong><small>List your bag items</small></span>
            </a>
            <div className="sidebar-sport-group" role="group" aria-labelledby="sidebar-sport-title">
              <span className="sidebar-group-label" id="sidebar-sport-title">Sport</span>
              <a href="/f1/drivers" title="Formula 1" aria-current={activePage === 'f1' ? 'page' : undefined} className={activePage === 'f1' ? 'nav-item nav-item-active' : 'nav-item'} onClick={(event) => handleNavigation(event, '/f1/drivers')}>
                <span className="nav-dot nav-dot-f1" aria-hidden="true" /><NavIcon page="f1" />
                <span><strong>F1</strong><small>Follow the championship</small></span>
              </a>
              <a href="/nba" title="NBA" aria-current={activePage === 'nba' ? 'page' : undefined} className={activePage === 'nba' ? 'nav-item nav-item-active' : 'nav-item'} onClick={(event) => handleNavigation(event, '/nba')}>
                <span className="nav-dot nav-dot-coral" aria-hidden="true" /><NavIcon page="nba" />
                <span><strong>NBA</strong><small>Your teams · Malaysia time</small></span>
              </a>
              <a href="/badminton" title="Badminton" aria-current={activePage === 'badminton' ? 'page' : undefined} className={activePage === 'badminton' ? 'nav-item nav-item-active' : 'nav-item'} onClick={(event) => handleNavigation(event, '/badminton')}>
                <span className="nav-dot nav-dot-green" aria-hidden="true" /><NavIcon page="badminton" />
                <span><strong>Badminton</strong><small>Main BWF tournaments</small></span>
              </a>
              <a href="/football" title="Football" aria-current={activePage === 'football' ? 'page' : undefined} className={activePage === 'football' ? 'nav-item nav-item-active' : 'nav-item'} onClick={(event) => handleNavigation(event, '/football')}>
                <span className="nav-dot nav-dot-football" aria-hidden="true" /><NavIcon page="football" />
                <span><strong>Football</strong><small>What’s happening now</small></span>
              </a>
            </div>
          </ScrollRegion>
        </div>
        <div className="sidebar-footer">
          <button className="theme-toggle" type="button" onClick={toggleScrollbars} aria-label="Always show scrollbars" aria-pressed={visibleScrollbars} title="Always show scrollbars">
            <span className="theme-toggle-icon" aria-hidden="true">↕</span><span>Show scrollbars{visibleScrollbars ? ' · On' : ''}</span>
          </button>
          <button className="theme-toggle" type="button" onClick={toggleTheme} aria-label={themeActionLabel} aria-pressed={theme === 'dark'} title={themeActionLabel}>
            <span className="theme-toggle-icon" aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
          {!isOnline ? <p className="offline-note" role="status">Offline · calculators still work</p> : null}
        </div>
      </aside>

      <div className="mobile-header" inert={mobileMoreOpen}>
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

      <section id="workspace-panel" className="app-content" inert={mobileMoreOpen}>
        <div className="app-toolbar">
          <p className={storageAvailable ? 'global-storage-status storage-note-saved' : 'global-storage-status storage-note-session'} role="status" title={usesLocalSqlite() ? 'Saved in a SQLite database on this computer' : 'Saved in this browser on this device'}>
            {!storageChecked || pendingPersistenceKeys.size > 0 ? <LoadingSpinner /> : <span aria-hidden="true">●</span>}{!storageChecked ? 'Checking storage…' : storageAvailable ? (activePage === 'travel' ? 'All changes saved' : 'Saved locally') : failedPersistenceKeys.size > 0 ? (activePage === 'travel' ? 'Unsaved changes' : 'Save pending') : 'Saving…'}
          </p>
          {route.page !== 'finance' && <QuickActions key={route.page} onNavigate={navigate} travelContext={route.page === 'travel'} />}
        </div>
        <span id="top" />
        <NetworkActivity />
        <SqliteMigrationNotice onSetupChange={setStorageSetupRequired} />
        {failedPersistenceKeys.size > 0 && !storageSetupRequired ? (
          <section className="sqlite-migration-notice" role="status" aria-live="polite">
            <div><strong>Changes are not confirmed saved</strong><p>{storageMessage || 'Check storage and retry before closing LifeCalc.'}</p></div>
            <button type="button" onClick={() => window.dispatchEvent(new Event('focus'))}>Retry saving</button>
            {storageMessage.startsWith('Another browser') ? (
              <>
                <button type="button" onClick={async () => {
                  if (window.confirm('Replace the conflicting database records with this browser’s pending edits?')) {
                    await getStorageClient().resolvePending(true);
                    window.dispatchEvent(new Event('focus'));
                  }
                }}>Keep my edits</button>
                <button type="button" onClick={async () => {
                  if (window.confirm('Discard this browser’s pending edits and use the saved database records?')) {
                    await getStorageClient().resolvePending(false);
                    window.dispatchEvent(new Event('focus'));
                  }
                }}>Use saved records</button>
              </>
            ) : null}
          </section>
        ) : null}
        <FinanceWorkflowProvider><RouteErrorBoundary key={route.page} resetKey={`${route.financeTab ?? route.travelTab ?? route.f1Tab ?? ''}`}>
          {activePage === 'home' ? (
            <DashboardPage onNavigate={(page, section) => navigate(section ? `/${page}/${section}` : PAGE_PATHS[page])} />
          ) : activePage === 'finance' ? (
            <FinancePage routeTab={route.financeTab} onRouteTabChange={(tab) => navigate(`/finance/${tab}`)} />
          ) : activePage === 'travel' ? (
            <TravelPage routeTab={route.travelTab} onRouteTabChange={(tab) => navigate(`/travel/${tab}`)} />
          ) : activePage === 'goals' ? (
            <GoalsPage />
          ) : activePage === 'parking' ? (
            <ParkingSamanPage />
          ) : activePage === 'lists' ? (
            <ListsPage />
          ) : activePage === 'work' ? (
            <WorkLogPage />
          ) : activePage === 'f1' ? (
            <F1Page routeTab={route.f1Tab} onRouteTabChange={(tab) => navigate(`/f1/${tab}`)} />
          ) : activePage === 'football' ? (
            <FootballPage />
          ) : activePage === 'stocks' ? (
            <StocksPage />
          ) : activePage === 'nba' ? (
            <NbaPage />
          ) : activePage === 'badminton' ? (
            <BadmintonPage />
          ) : activePage === 'pokemon-go' ? (
            <PokemonGoPage
              activeTab={route.pokemonGoTab ?? 'rotations'}
              onTabChange={(tab) => navigate(tab === 'bag' ? '/pokemon-go/bag' : '/pokemon-go')}
            />
          ) : activePage === 'gaming' ? (
            <GamingHubPage
              activeTab={route.gamingTab ?? 'updates'}
              onTabChange={(tab) => navigate(tab === 'planner' ? '/gaming/planner' : '/gaming')}
              onOpenPokemonGo={() => navigate('/pokemon-go')}
            />
          ) : (
            <div className="not-found-card status-recovery-card">
              <div className="status-recovery-header">
                <span className="status-recovery-badge" aria-hidden="true">
                  <Compass size={20} strokeWidth={2} />
                </span>
                <div>
                  <p className="eyebrow">
                    <span className="eyebrow-dot" aria-hidden="true" />
                    404
                  </p>
                  <h1>This workspace does not exist.</h1>
                </div>
              </div>
              <p className="status-recovery-copy">The link may be outdated. Your saved LifeCalc data is still safe on this device.</p>
              <div className="status-recovery-actions">
                <a className="status-recovery-primary" href="/" onClick={(event) => handleNavigation(event, '/')}>Return home</a>
              </div>
            </div>
          )}
        </RouteErrorBoundary></FinanceWorkflowProvider>
      </section>


      {mobileMoreOpen ? (
        <>
          <button className="mobile-more-backdrop" type="button" aria-label="Close more menu" onClick={() => setMobileMoreOpen(false)} />
          <section ref={moreDialog} className="mobile-more-sheet" id="mobile-more-dialog" role="dialog" aria-modal="true" aria-label="More workspaces">
            <div className="mobile-more-heading"><div><span>More</span><strong>Workspaces & data</strong></div><button type="button" aria-label="Close more menu" onClick={() => setMobileMoreOpen(false)}>×</button></div>
            <div className="mobile-more-grid scrollbar-subtle" role="region" aria-label="Additional workspaces" tabIndex={0}>
              <a href="/goals" aria-current={activePage === 'goals' ? 'page' : undefined} onClick={(event) => handleNavigation(event, '/goals')}><span className="nav-dot nav-dot-goals" />Goals<small>Plan what comes next</small></a>
              <a href="/parking-saman" aria-current={activePage === 'parking' ? 'page' : undefined} onClick={(event) => handleNavigation(event, '/parking-saman')}><span className="nav-dot nav-dot-parking" />Parking Saman<small>Keep a simple record</small></a>
              <a href="/work" aria-current={activePage === 'work' ? 'page' : undefined} onClick={(event) => handleNavigation(event, '/work')}><span className="nav-dot nav-dot-work" />Work<small>Holidays &amp; work log</small></a>
              <a href="/f1/drivers" aria-current={activePage === 'f1' ? 'page' : undefined} onClick={(event) => handleNavigation(event, '/f1/drivers')}><span className="nav-dot nav-dot-f1" />F1<small>Follow the championship</small></a>
              <a href="/football" aria-current={activePage === 'football' ? 'page' : undefined} onClick={(event) => handleNavigation(event, '/football')}><span className="nav-dot nav-dot-football" />Football<small>What’s happening now</small></a>
              <a href="/stocks" aria-current={activePage === 'stocks' ? 'page' : undefined} onClick={(event) => handleNavigation(event, '/stocks')}><span className="nav-dot nav-dot-green" />Stocks<small>US & Malaysia watchlist</small></a>
              <a href="/nba" aria-current={activePage === 'nba' ? 'page' : undefined} onClick={(event) => handleNavigation(event, '/nba')}><span className="nav-dot nav-dot-coral" />NBA<small>Your teams · Malaysia time</small></a>
              <a href="/badminton" aria-current={activePage === 'badminton' ? 'page' : undefined} onClick={(event) => handleNavigation(event, '/badminton')}><span className="nav-dot nav-dot-green" />Badminton<small>Main BWF tournaments</small></a>
              <a href="/gaming" aria-current={activePage === 'gaming' ? 'page' : undefined} onClick={(event) => handleNavigation(event, '/gaming')}><span className="nav-dot nav-dot-green" />Gaming<small>Patches &amp; passes</small></a>
              <a href="/pokemon-go" aria-current={activePage === 'pokemon-go' ? 'page' : undefined} onClick={(event) => handleNavigation(event, '/pokemon-go')}><span className="nav-dot nav-dot-green" />Pokémon GO<small>Bag &amp; raid timeline</small></a>
              <button type="button" onClick={() => navigateToHomeSection('backup-title')}><span className="more-icon" aria-hidden="true">↧</span>Backup & restore<small>Manage local data</small></button>
              <button type="button" onClick={toggleTheme}><span className="more-icon" aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>Appearance<small>{theme === 'dark' ? 'Use light mode' : 'Use dark mode'}</small></button>
              <button type="button" onClick={toggleScrollbars} aria-label="Always show scrollbars" aria-pressed={visibleScrollbars}><span className="more-icon" aria-hidden="true">↕</span>Scrollbars<small>{visibleScrollbars ? 'Always visible' : 'Quiet appearance'}</small></button>
            </div>
          </section>
        </>
      ) : null}

      <nav className="mobile-bottom-nav" aria-label="Mobile workspace navigation" inert={mobileMoreOpen}>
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
          href="/finance/overview"
          aria-current={activePage === 'finance' ? 'page' : undefined}
          className={activePage === 'finance' ? 'mobile-bottom-item mobile-bottom-active' : 'mobile-bottom-item'}
          onClick={(event) => handleNavigation(event, '/finance/overview')}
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
        <button
          type="button"
          ref={moreTrigger}
          aria-expanded={mobileMoreOpen}
          aria-controls="mobile-more-dialog"
          aria-haspopup="dialog"
          className={['goals', 'parking', 'work', 'f1', 'football', 'nba', 'badminton', 'pokemon-go', 'gaming', 'stocks'].includes(activePage) || mobileMoreOpen ? 'mobile-bottom-item mobile-bottom-active' : 'mobile-bottom-item'}
          onClick={() => {
            setMobileMoreOpen((open) => !open);
          }}
        >
          <span className="bottom-nav-more" aria-hidden="true">•••</span>
          <span>More</span>
        </button>
      </nav>
    </main>
  );
}
