export interface CompactCountdownPart {
  value: string;
  unit: 'd' | 'h' | 'm' | 's';
  label: string;
}

/** Format remaining seconds concisely: omit leading zeros, show days/hours or hours/minutes when >= 1h, and show seconds only under 1h. */
export function formatCompactCountdown(remainingSeconds: number): CompactCountdownPart[] {
  const safe = Math.max(0, Math.floor(remainingSeconds));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor(safe / 3600) % 24;
  const minutes = Math.floor(safe / 60) % 60;
  const seconds = safe % 60;

  if (days > 0) {
    const parts: CompactCountdownPart[] = [{ value: String(days), unit: 'd', label: 'Days' }];
    if (hours > 0) parts.push({ value: String(hours), unit: 'h', label: 'Hours' });
    return parts;
  }
  if (hours > 0) {
    return [
      { value: String(hours), unit: 'h', label: 'Hours' },
      { value: String(minutes), unit: 'm', label: 'Minutes' },
    ];
  }
  if (minutes > 0) {
    return [
      { value: String(minutes), unit: 'm', label: 'Minutes' },
      { value: String(seconds), unit: 's', label: 'Seconds' },
    ];
  }
  return [{ value: String(seconds), unit: 's', label: 'Seconds' }];
}

/** Update every second only inside the final hour to avoid distracting dashboard ticks. */
export function compactCountdownIntervalMs(remainingMs: number): number {
  return remainingMs <= 3_600_000 ? 1000 : 15_000;
}
