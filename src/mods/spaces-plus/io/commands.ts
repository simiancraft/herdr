/**
 * Command IO boundary for Spaces Plus.
 * The sole caller outside `io/github.ts` of Herdr `run`, `openOverlay`,
 * `closeOverlay`, and GPUI `cx.open_url`.
 */

import { closeOverlay, openOverlay, run } from 'herdr';
import type { Body } from '../model/types.ts';

interface CommandResult<T = boolean> {
  data: T | null;
  error: string | null;
}

export interface CommandDeps {
  run?: typeof run;
  openOverlay?: typeof openOverlay;
  closeOverlay?: typeof closeOverlay;
}

const HTTP_URL_PREFIX = /^https?:\/\//i;
const ERROR_PIN_UNAVAILABLE = 'Pinned state unavailable for this terminal';
const ERROR_INVALID_URL = 'URL must start with http:// or https://';

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message.length > 0) return err.message;
  if (typeof err === 'string' && err.length > 0) return err;
  return String(err);
}

function closeIfPresent(overlayId: string | null, closeFn: typeof closeOverlay): void {
  if (overlayId !== null && overlayId.length > 0) {
    closeFn(overlayId);
  }
}

/** Closes the active mod overlay if an overlay ID is present. */
export function closeModOverlay(overlayId: string | null, deps?: CommandDeps): CommandResult {
  if (overlayId === null || overlayId.length === 0) {
    return { data: false, error: null };
  }
  try {
    (deps?.closeOverlay ?? closeOverlay)(overlayId);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

/** Opens Herdr's peek drawer for a terminal and closes the mod overlay only on success. */
export function peekTerminal(
  body: Pick<Body, 'address'>,
  overlayId: string | null,
  deps?: CommandDeps,
): CommandResult {
  try {
    (deps?.run ?? run)('terminal.peek', { terminal: body.address });
    closeIfPresent(overlayId, deps?.closeOverlay ?? closeOverlay);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

/** Opens a persistent assist window for a terminal and closes the mod overlay only on success. */
export function assistTerminal(
  body: Pick<Body, 'address'>,
  overlayId: string | null,
  deps?: CommandDeps,
): CommandResult {
  try {
    (deps?.openOverlay ?? openOverlay)({
      kind: 'window',
      key: `spaces-plus-assist-${body.address}`,
      width: 780,
      height: 520,
      layout: {
        type: 'column',
        children: [
          {
            type: 'block',
            size: { px: 32 },
            content: { mod: 'peek', props: { terminal: body.address } },
          },
          {
            type: 'block',
            content: { terminal: body.address },
          },
        ],
      },
    });
    closeIfPresent(overlayId, deps?.closeOverlay ?? closeOverlay);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

/** Focuses an agent pane (or peeks a paneless terminal) and closes the mod overlay only on success. */
export function focusTerminal(
  body: Pick<Body, 'address' | 'paneId'>,
  overlayId: string | null,
  deps?: CommandDeps,
): CommandResult {
  try {
    const runFn = deps?.run ?? run;
    if (body.paneId !== null) {
      runFn('agent.focus', { terminal: body.address });
    } else {
      runFn('terminal.peek', { terminal: body.address });
    }
    closeIfPresent(overlayId, deps?.closeOverlay ?? closeOverlay);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

/** Toggles a terminal's pinned state when known. */
export function pinTerminal(
  body: Pick<Body, 'address' | 'pinned'>,
  deps?: CommandDeps,
): CommandResult {
  if (body.pinned === null) {
    return { data: null, error: ERROR_PIN_UNAVAILABLE };
  }
  try {
    (deps?.run ?? run)('terminal.pin', { terminal: body.address, pinned: !body.pinned });
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

/** Validates an http/https URL and hands it to the system opener via GPUI context. */
export function openExternalUrl(
  url: string,
  cx: { open_url: (targetUrl: string) => unknown },
): CommandResult {
  if (!HTTP_URL_PREFIX.test(url)) {
    return { data: null, error: ERROR_INVALID_URL };
  }
  try {
    cx.open_url(url);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}
