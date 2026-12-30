/**
 * Pure filesystem path wording helpers for Simian Space.
 * Imports zero `herdr` or `gpui-kit` dependencies so every helper runs under `bun test`.
 * Visual start-truncation is delegated to GPUI's native `text_ellipsis_start()` via `ui/parts/chrome.ts` (`tailLine`).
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
 * Formats the directory line shown under an agent's blocked request: returns the final
 * directory component (or `null` when absent). Any overlong single folder name is clipped
 * from the start at draw time by `tailLine` (`text_ellipsis_start`).
 */
export function formatRequestDirectory(path: string | null | undefined): string | null {
  return formatPathBasename(path);
}
