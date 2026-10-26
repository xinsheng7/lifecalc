export function parseRaceLaps(value: unknown): number | undefined {
  const laps = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(laps) && laps > 0 ? laps : undefined;
}

export function formatRaceMilliseconds(value: unknown): string | undefined {
  const millis = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  const total = Math.round(millis);
  if (!Number.isSafeInteger(total) || total <= 0) return undefined;
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  return `${Math.floor(total / 3_600_000)}:${pad(Math.floor(total / 60_000) % 60)}:${pad(Math.floor(total / 1000) % 60)}.${pad(total % 1000, 3)}`;
}

export function parseRaceTime(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{2})\.(\d{3})$/.exec(value);
  if (!match || Number(match[2]) >= 60 || Number(match[3]) >= 60) return undefined;
  return formatRaceMilliseconds(Number(match[1] ?? 0) * 3_600_000 + Number(match[2]) * 60_000 + Number(match[3]) * 1000 + Number(match[4]));
}
