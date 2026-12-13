const paths = {
  badminton: 'M9 17h6v1.2a3 3 0 0 1-6 0V17ZM9 17 5 5.2c1.4-1.3 3.2-1.2 4.5.3 1.4-1.8 3.6-1.8 5 0 1.3-1.5 3.1-1.6 4.5-.3L15 17M9.5 5.5 11 17M14.5 5.5 13 17M7.8 13.5h8.4',
  stocks: 'M3 3v18h18M6 16l5-5 4 3 6-8m-5 0h5v5',
  lists: 'M9 5h12M9 12h12M9 19h12M3 5l1 1 2-3M3 12l1 1 2-3M3 19l1 1 2-3',
  home: 'M3 10 12 3l9 7M5 9v12h5v-7h4v7h5V9',
  finance: 'M3 6h17v15H3V6Zm0 0 14-3v3M15 12h6v5h-6v-5Z',
  travel: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z',
  goals: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5m-5 0 9-9m-5 0h5v5',
  parking: 'M5 21V3h8a6 6 0 0 1 0 12H5m4 6V7h4a2 2 0 0 1 0 4H9',
  work: 'M8 5V3h8v2M3 7h18v14H3V7Zm0 5 9 4 9-4M10 13h4',
  f1: 'M5 21V3m0 1h14l-3 5 3 5H5m4-10v10m5-10v10M5 9h13',
  nba: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3v18M5.6 5.6c6 2 6 10.8 0 12.8m12.8-12.8c-6 2-6 10.8 0 12.8',
  football: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 8l4 3-2 5h-4l-2-5 4-3Zm0-5v5m9 4-5-1m1 9-3-4m-7 4 3-4M3 12l5-1',
  'pokemon-go': 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h6m6 0h6m-6 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  gaming: 'M6 12h4m-2-2v4m7-3h.01M17 13h.01M4.6 9.5A3.5 3.5 0 0 1 8 7h8a3.5 3.5 0 0 1 3.4 2.5l1.2 4.4A3 3 0 0 1 17.7 18c-1.1 0-2-.6-2.7-1.4L14 15.5h-4l-1 1.1C8.3 17.4 7.4 18 6.3 18a3 3 0 0 1-2.9-4.1l1.2-4.4Z',
};

export function NavIcon({ page }: { page: keyof typeof paths }) {
  return <svg className="nav-rail-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[page]} /></svg>;
}
