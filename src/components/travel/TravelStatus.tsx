import type { ReactNode } from 'react';

const paths = {
  day: 'M4 5h16v16H4V5ZM8 2v6M16 2v6M4 10h16',
  rail: 'M5 16V5c0-4 14-4 14 0v11H5ZM5 10h14M8 20l-3 3M16 20l3 3M8 13h.01M16 13h.01',
  flight: 'm3 10 7 2 8-9 3 1-6 10 5 4-1 2-7-3-4 4-2-1 2-6-5-3Z',
  pin: 'M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12Zm0-15a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z',
  pending: 'M12 8v5M12 17h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  check: 'm5 12 4 4L19 6',
};

export function TravelStatus({ icon, children, pending = false }: { icon: keyof typeof paths; children: ReactNode; pending?: boolean }) {
  return <span className={`travel-status${pending ? ' is-pending' : ''}`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[icon]} /></svg>{children}</span>;
}
