/** Clamps a finite number into [min, max]. */
export function clampUnit(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}
export function orbitalPeriodMs(tokenRate: number | null): number | null {
  if (tokenRate === null || !Number.isFinite(tokenRate) || tokenRate <= 0) {
    return null;
  }
  const normalized = clampUnit(tokenRate, 1, 400);
  const ms = Math.round(14500 / (1 + (normalized / 24) ** 0.82));
  return clampUnit(ms, 900, 14000);
}
export function formatContextShare(contextShare: number | null): string {
  if (contextShare === null) return 'Not reported';
  return `${Math.round(clampUnit(contextShare, 0, 1) * 100)}%`;
}

/** High-resolution timer in ms using host `performance.now()` when available, falling back to `Date.now()`. */
export function nowPerfMs(): number {
  const perf = (globalThis as { readonly performance?: { readonly now?: () => number } })
    .performance;
  if (typeof perf?.now === 'function') {
    return perf.now();
  }
  return Date.now();
}
