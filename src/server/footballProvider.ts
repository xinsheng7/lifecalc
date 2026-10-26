// Both scoreboard and team-directory requests share the provider budget in this
// process/Worker isolate. Already-started requests may finish after a 429.
let footballProviderRetryAt = 0;
let footballProviderActive = 0;
const footballProviderQueue: { resume: () => void; priority: 'normal' | 'interactive' }[] = [];

export class FootballProviderError extends Error {
  constructor(message: string, readonly retryMs?: number) { super(message); }
}

export async function fetchFootballProvider(url: string, priority: 'normal' | 'interactive' = 'normal'): Promise<Response> {
  if (footballProviderActive >= 4) await new Promise<void>(resume => {
    const firstBackground = priority === 'interactive' ? footballProviderQueue.findIndex(item => item.priority === 'normal') : -1;
    const entry = { resume, priority };
    if (firstBackground < 0) footballProviderQueue.push(entry); else footballProviderQueue.splice(firstBackground, 0, entry);
  });
  else footballProviderActive++;
  try {
    if (Date.now() < footballProviderRetryAt) throw new FootballProviderError('ESPN request limit reached. Retaining saved data.', footballProviderRetryAt - Date.now());
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) });
    if (response.status === 429 || response.status === 503 && response.headers.has('retry-after')) {
      const value = response.headers.get('retry-after');
      const milliseconds = value && /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value ?? '') - Date.now();
      const retry = Math.max(60_000, Number.isFinite(milliseconds) ? milliseconds : 60_000);
      footballProviderRetryAt = Math.max(footballProviderRetryAt, Date.now() + retry);
      throw new FootballProviderError('ESPN request limit reached. Retaining saved data.', retry);
    }
    if (!response.ok) throw new Error(`ESPN returned HTTP ${response.status}. Retaining saved data.`);
    return response;
  } finally {
    const next = footballProviderQueue.shift();
    if (next) next.resume(); else footballProviderActive--;
  }
}
