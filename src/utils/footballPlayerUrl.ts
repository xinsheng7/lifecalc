export function playerSafeUrl(value: unknown, host: 'www.espn.com' | 'a.espncdn.com' | 'r2.thesportsdb.com') {
  try { const url = new URL(typeof value === 'string' ? value : ''); return url.protocol === 'https:' && url.hostname === host ? url.href : undefined; } catch { return undefined; }
}
