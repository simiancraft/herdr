/**
 * Command IO boundary for Spaces Plus.
 * The sole caller outside `io/github.ts` of Herdr `run`, `openOverlay`,
 * `closeOverlay`, and GPUI `cx.open_url`.
 */

import type { Context } from 'gpui-kit';
import { closeOverlay, openOverlay, run } from 'herdr';
import type { Body } from '../model/types.ts';

interface CommandResult<T = boolean> {
  data: T | null;
  error: string | null;
}

const HTTP_URL_PREFIX = /^https?:\/\//i;
const ERROR_PIN_UNAVAILABLE = 'Pinned state unavailable for this terminal';
const ERROR_INVALID_URL = 'URL must start with http:// or https://';

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message.length > 0) return err.message;
  if (typeof err === 'string' && err.length > 0) return err;
  return String(err);
}

function closeIfPresent(overlayId: string | null): void {
  if (overlayId !== null && overlayId.length > 0) {
    closeOverlay(overlayId);
  }
}

/** Closes the active mod overlay if an overlay ID is present. */
export function closeModOverlay(overlayId: string | null): CommandResult {
  if (overlayId === null || overlayId.length === 0) {
    return { data: false, error: null };
  }
  try {
    closeOverlay(overlayId);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

/** Closes the mod overlay (if any) and opens Herdr's peek drawer for a terminal. */
export function peekTerminal(body: Body, overlayId: string | null): CommandResult {
  try {
    closeIfPresent(overlayId);
    run('terminal.peek', { terminal: body.address });
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

/** Closes the mod overlay (if any) and opens a persistent assist window for a terminal. */
export function assistTerminal(body: Body, overlayId: string | null): CommandResult {
  try {
    closeIfPresent(overlayId);
    openOverlay({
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
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

/** Closes the mod overlay (if any) and focuses an agent pane, or peeks a paneless terminal. */
export function focusTerminal(body: Body, overlayId: string | null): CommandResult {
  try {
    closeIfPresent(overlayId);
    if (body.paneId !== null) {
      run('agent.focus', { terminal: body.address });
    } else {
      run('terminal.peek', { terminal: body.address });
    }
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

/** Toggles a terminal's pinned state when known. */
export function pinTerminal(body: Body): CommandResult {
  if (body.pinned === null) {
    return { data: null, error: ERROR_PIN_UNAVAILABLE };
  }
  try {
    run('terminal.pin', { terminal: body.address, pinned: !body.pinned });
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

/** Validates an http/https URL and hands it to the system opener via GPUI context. */
export function openExternalUrl(url: string, cx: Context): CommandResult {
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
