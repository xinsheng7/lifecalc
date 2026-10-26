export type F1IconName = 'driver' | 'team' | 'calendar' | 'trophy' | 'refresh' | 'flag' | 'clock' | 'check' | 'warning' | 'close' | 'list' | 'table';
export function F1Icon({ name, className = '' }: { name: F1IconName; className?: string }) {
  const paths = {
    driver: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
    team: <><path d="m5 10 2-6h10l2 6M3 10h18v8H3zM5 18v3m14-3v3M3 10l-2-1m20 1 2-1M6 14h2m8 0h2" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18m-13 5h2m4 0h2" /></>,
    trophy: <><path d="M8 3h8v5a4 4 0 0 1-8 0V3Zm8 1h4v3a4 4 0 0 1-4 4M8 4H4v3a4 4 0 0 0 4 4m4 1v6m-4 3h8m-6-3h4v3" /></>,
    refresh: <><path d="M20 8a8 8 0 0 0-14-3L3 8m0-5v5h5m-4 8a8 8 0 0 0 14 3l3-3m0 5v-5h-5" /></>,
    flag: <><path d="M5 21V3m0 1c5-3 9 3 14 0v10c-5 3-9-3-14 0" /><path d="M10 4v10m4-9v10m-9-6c5-3 9 3 14 0" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
    warning: <><path d="m12 3 10 18H2L12 3Z" /><path d="M12 9v4m0 4h.01" /></>,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    list: <><rect x="3" y="3" width="18" height="7" rx="2" /><rect x="3" y="14" width="18" height="7" rx="2" /><path d="M7 6h10M7 17h10" /></>,
    table: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" /></>,
  };
  return <svg className={`f1-icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
