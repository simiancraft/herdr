/**
 * Pure filesystem path wording helpers for Spaces Plus.
 * Imports zero `herdr` or `gpui-kit` dependencies so every helper runs under `bun test`.
 */

/**
 * Returns the final directory component of a reported filesystem path (e.g. `'/work/alpha/'` -> `'alpha'`),
 * or `null` when no path is reported so callers omit the line instead of inventing a placeholder.
 */
export function formatPathBasename(path: string | null | undefined): string | null {
  if (path === null || path === undefined) return null;
  const trimmed = path.trim();
  if (trimmed.length === 0) return null;
  const segments = trimmed.split(/[\\/]+/).filter((part) => part.length > 0);
  if (segments.length === 0) {
    return trimmed[0] === '\\' ? '\\' : '/';
  }
  return segments[segments.length - 1] ?? null;
}

/**
 * Conservative character budget for `formatPathEnd` given an available horizontal text width
 * in pixels and font size, sized for proportional wide glyphs so GPUI's `.truncate()` does
 * not clip the preserved trailing end of a shortened path.
 */
export function pathCharBudget(availablePx: number, fontSizePx = 12): number {
  if (!(Number.isFinite(availablePx) && Number.isFinite(fontSizePx)) || fontSizePx <= 0) {
    return 12;
  }
  const safeCharPx = fontSizePx * 0.7;
  return Math.max(8, Math.floor(Math.max(0, availablePx) / safeCharPx));
}

/**
 * Shortens a reported path while keeping its END (the distinguishing trailing directory components),
 * prefixed with `'…/'` (or `'…\\'` for backslash-only paths). Short paths are returned unchanged;
 * missing or blank paths return `null`.
 */
export function formatPathEnd(path: string | null | undefined, maxChars = 32): string | null {
  if (path === null || path === undefined) return null;
  const trimmed = path.trim();
  if (trimmed.length === 0) return null;
  const limit = Math.max(4, Math.floor(maxChars));
  if (trimmed.length <= limit) return trimmed;

  const sep = trimmed.includes('\\') && !trimmed.includes('/') ? '\\' : '/';
  const segments = trimmed.split(/[\\/]+/).filter((part) => part.length > 0);
  if (segments.length === 0) {
    return trimmed.slice(-limit);
  }

  const last = segments[segments.length - 1] ?? '';
  const prefix = `…${sep}`;
  if (prefix.length + last.length > limit) {
    return `…${last.slice(-(limit - 1))}`;
  }

  const kept: string[] = [last];
  let currentLen = prefix.length + last.length;
  for (let i = segments.length - 2; i >= 0; i -= 1) {
    const seg = segments[i];
    if (seg === undefined) continue;
    const nextLen = currentLen + 1 + seg.length;
    if (nextLen > limit) break;
    kept.unshift(seg);
    currentLen = nextLen;
  }
  return `${prefix}${kept.join(sep)}`;
}

/**
 * Formats the directory line shown under an agent's blocked request: takes the final directory
 * component and keeps its distinguishing end within the narrowest request-card budget so
 * unusually long single folder names are never right-truncated. Returns `null` when absent.
 */
export function formatRequestDirectory(
  path: string | null | undefined,
  maxChars = pathCharBudget(296, 11.5),
): string | null {
  const base = formatPathBasename(path);
  if (base === null) return null;
  return formatPathEnd(base, maxChars);
}
