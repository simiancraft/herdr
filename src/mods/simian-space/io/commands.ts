/**
 * Command IO boundary for Simian Space.
 * The sole caller outside `io/github.ts` of Herdr `run`, `openOverlay`,
 * `closeOverlay`, and GPUI `cx.open_url`.
 */

import {
  agents,
  closeOverlay,
  openOverlay,
  run,
  setShared,
  settings,
  shared,
  terminals,
} from 'herdr';
import {
  parseTerminalMetrics,
  TERMINAL_BAR_H,
  TERMINAL_HOLD_H,
  terminalWindowSize,
  terminalWindowSlot,
  terminalWindowSpot,
} from '../model/geometry.ts';
import { isRecord } from '../model/guards.ts';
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
  settings?: () => unknown;
  shared?: (key: string) => unknown;
  setShared?: (key: string, value: unknown) => unknown;
}

/** Where the cascade's places are kept: it has to outlive a mod that closes itself. */
export const TERMINAL_WINDOWS_KEY = 'simian-space.terminal-windows';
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

/**
 * Opens a draggable terminal window over the Herdr window, one per terminal: the same key brings
 * the open one forward where it stands. Closes the mod only when it is itself a dialog, which
 * would hide the window behind it.
 */
export function openTerminalWindow(
  body: Pick<Body, 'address'>,
  overlayId: string | null,
  deps?: CommandDeps,
): CommandResult {
  try {
    const entries = (deps?.terminals ?? terminals)();
    const status = checkTerminalStatus(body.address, () => entries, deps?.agents ?? agents);
    if (status !== 'live') {
      return precheckFailureResult(status);
    }
    const metrics = parseTerminalMetrics((deps?.settings ?? settings)());
    const viewport = (deps?.readWindowViewport ?? readWindowViewportSize)();
    // A dialog closes so that its windows can be seen. The keyboard would then go to the
    // terminal underneath, perhaps another agent's, so the window holds it until clicked.
    const hold = overlayId !== null;
    const size = terminalWindowSize({
      ...readGrid(body.address, entries),
      metrics,
      viewport,
      extraHeight: hold ? TERMINAL_HOLD_H : 0,
    });
    const { slot, next } = terminalWindowSlot(
      (deps?.shared ?? shared)(TERMINAL_WINDOWS_KEY),
      body.address,
    );
    (deps?.openOverlay ?? openOverlay)({
      kind: 'window',
      key: `simian-space-terminal-${body.address}`,
      ...size,
      ...(viewport ? { at: terminalWindowSpot(slot, size, metrics.zoom, viewport) } : {}),
      layout: {
        type: 'column',
        children: [
          {
            type: 'block',
            size: { px: TERMINAL_BAR_H },
            content: { mod: 'peek', props: { terminal: body.address } },
          },
          { type: 'block', content: { terminal: body.address } },
          ...(hold
            ? [
                {
                  type: 'block' as const,
                  size: { px: TERMINAL_HOLD_H },
                  // A new value each time, so that opening the same window again holds again.
                  content: { mod: 'simian-space', props: { keyboardHold: Date.now() } },
                },
              ]
            : []),
        ],
      },
    });
    (deps?.setShared ?? setShared)(TERMINAL_WINDOWS_KEY, next);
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

/** The terminal's present columns and rows, or null for what Herdr does not say. */
function readGrid(
  address: string,
  entries: readonly unknown[],
): { cols: number | null; rows: number | null } {
  const entry = entries.find((item) => isRecord(item) && item.address === address);
  const count = (value: unknown) => (typeof value === 'number' && value > 0 ? value : null);
  return isRecord(entry)
    ? { cols: count(entry.cols), rows: count(entry.rows) }
    : { cols: null, rows: null };
}

function precheckFailureResult(reason: TerminalPrecheckFailure): CommandResult {
  return {
    data: null,
    error: PRECHECK_ERROR_MESSAGE[reason],
    standalone: true,
    precheckFailure: reason,
  };
}
