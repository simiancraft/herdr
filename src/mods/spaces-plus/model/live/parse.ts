/**
 * Pure `unknown`-checked parsers and terminal liveness classification for Herdr runtime records.
 * Imports ONLY canonical types from `../types.ts` (zero `herdr` or `gpui-kit` dependencies).
 */

import type { AgentStatus, BlockedKind, RawAgent, RawTerminal } from '../types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readNonEmptyString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function readTrimmedString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readFiniteNumber(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Parses a reported status word into `AgentStatus`, or `null` when no status word was reported.
 * Any unrecognized non-empty string word maps to `'unknown'` so live agents reporting a
 * status word this build does not recognize remain on the map with their helpers attached.
 */
function parseAgentStatus(value: unknown): AgentStatus | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (
    trimmed === 'working' ||
    trimmed === 'blocked' ||
    trimmed === 'done' ||
    trimmed === 'idle' ||
    trimmed === 'error' ||
    trimmed === 'unknown'
  ) {
    return trimmed;
  }
  return 'unknown';
}

function parseBlockedKind(value: unknown): BlockedKind | null {
  if (value === 'permission' || value === 'question' || value === 'auth') {
    return value;
  }
  return null;
}

function parseTerminalState(value: unknown): 'live' | 'finished' | 'unknown' {
  if (typeof value !== 'string') return 'unknown';
  const trimmed = value.trim();
  if (trimmed === 'live' || trimmed === 'finished') {
    return trimmed;
  }
  return 'unknown';
}

export function isLiveTerminalState(state: RawTerminal['state']): boolean {
  return state === 'live';
}

/**
 * Pure `unknown`-checked parser for one agent record from Herdr's `agents()`.
 * Shared by `io/herdr.ts` and `io/commands.ts` so the snapshot builder and the
 * command pre-check apply the exact same validation and trimming rules:
 * - requires a non-empty string `address` (trimmed); non-string or blank addresses are skipped
 * - requires a non-empty `status` word parsed via `parseAgentStatus`; absent or blank statuses are skipped
 */
export function parseRawAgent(entry: unknown): RawAgent | null {
  if (!isRecord(entry)) return null;
  const address = readTrimmedString(entry, 'address');
  if (address === null) return null;
  const status = parseAgentStatus(entry.status);
  if (status === null) return null;
  return {
    address,
    pane: readTrimmedString(entry, 'pane'),
    space: readTrimmedString(entry, 'space'),
    spaceName: readTrimmedString(entry, 'space_name'),
    tab: readTrimmedString(entry, 'tab'),
    status,
    sinceMs: readFiniteNumber(entry, 'since'),
    app: readTrimmedString(entry, 'app'),
    programName: extractProgramName(entry.program),
    title: readTrimmedString(entry, 'title'),
    paneName: readTrimmedString(entry, 'pane_name'),
    pinned: entry.pinned === true,
    focused: entry.focused === true,
  };
}

export type TerminalPrecheckStatus = 'live' | 'finished' | 'unrecognized-state' | 'not-listed';

/**
 * Classifies `address` under the same store precedence as `buildLiveSnapshot`:
 * - If `terminals` lists `address`: first matching entry decides (`'live'`, `'finished'`,
 *   or `'unrecognized-state'` for missing/unfamiliar state words).
 * - If `terminals` does not list `address`: `'live'` if `agents` still lists `address`
 *   (the defensive fallback path), otherwise `'not-listed'`.
 */
export function classifyTerminalInInput(
  address: string,
  rawTerminals: readonly Pick<RawTerminal, 'address' | 'state'>[],
  rawAgents: readonly Pick<RawAgent, 'address'>[],
): TerminalPrecheckStatus {
  for (const term of rawTerminals) {
    if (term.address === address) {
      if (isLiveTerminalState(term.state)) return 'live';
      if (term.state === 'finished') return 'finished';
      return 'unrecognized-state';
    }
  }
  for (const agent of rawAgents) {
    if (agent.address === address) {
      return 'live';
    }
  }
  return 'not-listed';
}

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const args: string[] = [];
  for (const item of value) {
    if (typeof item === 'string') {
      args.push(item);
    }
  }
  return args;
}

function extractLabel(labels: unknown, targetKey: string): string | null {
  if (isRecord(labels)) {
    return readTrimmedString(labels, targetKey);
  }
  if (Array.isArray(labels)) {
    const prefix = `${targetKey}=`;
    for (const item of labels) {
      if (typeof item === 'string' && item.startsWith(prefix)) {
        const val = item.slice(prefix.length).trim();
        if (val.length > 0) return val;
      }
    }
  }
  return null;
}

function extractProgramName(program: unknown): string | null {
  if (!isRecord(program)) return null;
  return readTrimmedString(program, 'name');
}

/**
 * Pure `unknown`-checked parser for one terminal record from Herdr's `terminals()` or `hc ls/get --json`.
 * Handles both shapes:
 * - `terminals()` shape: `status` is a string word, `report` holds `{ app, state, msg, kind, title, status_ms, since_ms }`
 * - `hc` JSON shape: `status` is an object `{ app, state, msg, kind, title }` and `status_ms` is top-level.
 */
export function parseRawTerminal(entry: unknown): RawTerminal | null {
  if (!isRecord(entry)) return null;
  const address = readTrimmedString(entry, 'address');
  if (address === null) return null;

  const statusField = entry.status;
  const statusObj = isRecord(statusField) ? statusField : null;
  const reportObj = isRecord(entry.report) ? entry.report : null;
  const foregroundObj = isRecord(entry.foreground) ? entry.foreground : null;

  const status =
    parseAgentStatus(statusField) ??
    (statusObj !== null ? parseAgentStatus(statusObj.state) : null) ??
    (reportObj !== null ? parseAgentStatus(reportObj.state) : null);

  const app =
    (reportObj !== null ? readTrimmedString(reportObj, 'app') : null) ??
    (statusObj !== null ? readTrimmedString(statusObj, 'app') : null) ??
    readTrimmedString(entry, 'agent') ??
    readTrimmedString(entry, 'app');

  const statusMessage =
    (reportObj !== null
      ? (readTrimmedString(reportObj, 'msg') ?? readTrimmedString(reportObj, 'message'))
      : null) ??
    (statusObj !== null
      ? (readTrimmedString(statusObj, 'msg') ?? readTrimmedString(statusObj, 'message'))
      : null);

  const blockedKind =
    (reportObj !== null ? parseBlockedKind(reportObj.kind) : null) ??
    (statusObj !== null ? parseBlockedKind(statusObj.kind) : null);

  const statusMs =
    readFiniteNumber(entry, 'status_ms') ??
    readFiniteNumber(entry, 'since_ms') ??
    (reportObj !== null
      ? (readFiniteNumber(reportObj, 'status_ms') ??
        readFiniteNumber(reportObj, 'since_ms') ??
        readFiniteNumber(reportObj, 'since'))
      : null) ??
    (statusObj !== null
      ? (readFiniteNumber(statusObj, 'status_ms') ??
        readFiniteNumber(statusObj, 'since_ms') ??
        readFiniteNumber(statusObj, 'since'))
      : null);

  const reportedTitle =
    (reportObj !== null ? readTrimmedString(reportObj, 'title') : null) ??
    (statusObj !== null ? readTrimmedString(statusObj, 'title') : null);

  const argv = parseStringArray(entry.argv);
  const foregroundArgv = foregroundObj !== null ? parseStringArray(foregroundObj.argv) : [];

  const cwd = readNonEmptyString(entry, 'cwd');
  const foregroundCwd = foregroundObj !== null ? readNonEmptyString(foregroundObj, 'cwd') : null;

  return {
    address,
    state: parseTerminalState(entry.state),
    name: readTrimmedString(entry, 'name'),
    template: readTrimmedString(entry, 'template'),
    title: reportedTitle ?? readTrimmedString(entry, 'title'),
    parent: readTrimmedString(entry, 'parent'),
    cwd,
    foregroundCwd,
    status,
    app,
    statusMessage,
    blockedKind,
    statusMs,
    programName: extractProgramName(entry.program),
    spaceLabel: extractLabel(entry.labels, 'herdr.space'),
    tabLabel: extractLabel(entry.labels, 'herdr.tab'),
    argv,
    foregroundArgv,
  };
}
