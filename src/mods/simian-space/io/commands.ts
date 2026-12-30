/**
 * Command IO boundary for Simian Space.
 * The sole caller outside `io/github.ts` of Herdr `run`, `openOverlay`,
 * `closeOverlay`, and GPUI `cx.open_url`.
 */

import { agents, closeOverlay, openOverlay, run, terminals } from 'herdr';
import { computeAssistOverlaySize } from '../model/geometry.ts';
import type { TerminalPrecheckStatus } from '../model/live/parse.ts';
import { classifyTerminalInInput, parseRawAgent, parseRawTerminal } from '../model/live/parse.ts';
import type { Body, RawAgent, RawTerminal } from '../model/types.ts';
import { readWindowViewportSize } from './herdr.ts';

type TerminalPrecheckFailure = Exclude<TerminalPrecheckStatus, 'live'>;

interface CommandResult<T = boolean> {
  data: T | null;
  error: string | null;
  /** When true, `error` is a standalone user-facing sentence shown without an action prefix. */
  standalone?: boolean;
  /** Which of the three pre-check refusal states prevented the command from running. */
  precheckFailure?: TerminalPrecheckFailure;
}

export interface CommandDeps {
  run?: typeof run;
  openOverlay?: typeof openOverlay;
  closeOverlay?: typeof closeOverlay;
  terminals?: () => readonly unknown[];
  agents?: () => readonly unknown[];
  readWindowViewport?: () => { width: number; height: number } | null;
}

const HTTP_URL_PREFIX = /^https?:\/\//i;
const ERROR_PIN_UNAVAILABLE = 'Pinned state unavailable for this terminal';
const ERROR_INVALID_URL = 'URL must start with http:// or https://';
export const ERROR_TERMINAL_NOT_RUNNING = 'This terminal is no longer running.';
export const ERROR_TERMINAL_STATE_UNRECOGNIZED = 'Terminal state unrecognized. Nothing ran.';
export const ERROR_TERMINAL_NOT_LISTED = 'Herdr no longer lists this terminal.';

const PRECHECK_ERROR_MESSAGE: Record<TerminalPrecheckFailure, string> = {
  finished: ERROR_TERMINAL_NOT_RUNNING,
  'unrecognized-state': ERROR_TERMINAL_STATE_UNRECOGNIZED,
  'not-listed': ERROR_TERMINAL_NOT_LISTED,
};

/**
 * Formats a command failure for the shell's action notice bar.
 * Standalone notices (e.g. `'This terminal is no longer running.'`) are shown as-is without
 * an action prefix; other host errors keep `'Action failed: ...'`.
 */
export function formatCommandErrorNotice(
  actionLabel: string,
  result: Pick<CommandResult, 'error' | 'standalone'>,
): string | null {
  if (result.error === null) return null;
  return result.standalone === true ? result.error : `${actionLabel} failed: ${result.error}`;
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

/** Opens Herdr's peek drawer for a running terminal and closes the mod overlay only on success. */
export function peekTerminal(
  body: Pick<Body, 'address'>,
  overlayId: string | null,
  deps?: CommandDeps,
): CommandResult {
  try {
    const status = checkTerminalStatus(
      body.address,
      deps?.terminals ?? terminals,
      deps?.agents ?? agents,
    );
    if (status !== 'live') {
      return precheckFailureResult(status);
    }
    (deps?.run ?? run)('terminal.peek', { terminal: body.address });
    closeIfPresent(overlayId, deps?.closeOverlay ?? closeOverlay);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

/** Opens a persistent assist window for a running terminal sized to fit the viewport, closing the mod overlay only on success. */
export function assistTerminal(
  body: Pick<Body, 'address'>,
  overlayId: string | null,
  viewport?: { width: number; height: number } | null,
  deps?: CommandDeps,
): CommandResult {
  try {
    const status = checkTerminalStatus(
      body.address,
      deps?.terminals ?? terminals,
      deps?.agents ?? agents,
    );
    if (status !== 'live') {
      return precheckFailureResult(status);
    }
    const windowSize = (deps?.readWindowViewport ?? readWindowViewportSize)();
    const { width, height } = computeAssistOverlaySize(windowSize, viewport);
    (deps?.openOverlay ?? openOverlay)({
      kind: 'window',
      key: `simian-space-assist-${body.address}`,
      width,
      height,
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

/** Focuses a running agent pane (or peeks a paneless terminal) and closes the mod overlay only on success. */
export function focusTerminal(
  body: Pick<Body, 'address' | 'paneId'>,
  overlayId: string | null,
  deps?: CommandDeps,
): CommandResult {
  try {
    const status = checkTerminalStatus(
      body.address,
      deps?.terminals ?? terminals,
      deps?.agents ?? agents,
    );
    if (status !== 'live') {
      return precheckFailureResult(status);
    }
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

/** Toggles a running terminal's pinned state when known. */
export function pinTerminal(
  body: Pick<Body, 'address' | 'pinned'>,
  deps?: CommandDeps,
): CommandResult {
  if (body.pinned === null) {
    return { data: null, error: ERROR_PIN_UNAVAILABLE };
  }
  try {
    const status = checkTerminalStatus(
      body.address,
      deps?.terminals ?? terminals,
      deps?.agents ?? agents,
    );
    if (status !== 'live') {
      return precheckFailureResult(status);
    }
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

/**
 * Reads `terminals()` once (and `agents()` at most once when `address` is absent from `terminals()`)
 * and classifies `address` via `classifyTerminalInInput`.
 */
function checkTerminalStatus(
  address: string,
  readTerminals: () => readonly unknown[],
  readAgents: () => readonly unknown[],
): TerminalPrecheckStatus {
  const parsedTerminals: RawTerminal[] = [];
  let seenInTerminals = false;
  for (const entry of readTerminals()) {
    const parsed = parseRawTerminal(entry);
    if (parsed !== null) {
      parsedTerminals.push(parsed);
      if (parsed.address === address) {
        seenInTerminals = true;
      }
    }
  }
  if (seenInTerminals) {
    return classifyTerminalInInput(address, parsedTerminals, []);
  }
  const parsedAgents: RawAgent[] = [];
  for (const entry of readAgents()) {
    const parsed = parseRawAgent(entry);
    if (parsed !== null) {
      parsedAgents.push(parsed);
    }
  }
  return classifyTerminalInInput(address, parsedTerminals, parsedAgents);
}

function precheckFailureResult(reason: TerminalPrecheckFailure): CommandResult {
  return {
    data: null,
    error: PRECHECK_ERROR_MESSAGE[reason],
    standalone: true,
    precheckFailure: reason,
  };
}
