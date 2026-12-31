/**
 * Pure `unknown`-checked parsers and terminal liveness classification for Herdr runtime records.
 * Imports ONLY canonical types from `../types.ts` (zero `herdr` or `gpui-kit` dependencies).
 */

import { isPositiveSafeInt, isRecord, readTrimmedNonEmpty } from '../guards.ts';
import { isValidEpochMs } from '../time.ts';
import type {
  AgentStatus,
  BlockedKind,
  RawAgent,
  RawBackgroundTask,
  RawMachine,
  RawPane,
  RawSpace,
  RawTerminal,
} from '../types.ts';

export function isLiveTerminalState(state: RawTerminal['state']): boolean {
  return state === 'live';
}

/**
 * Pure `unknown`-checked parser for one machine row from Herdr's `machines()`.
 * Rejects non-objects, non-string/blank layouts, and non-string/non-null names so bogus types
 * can never forge `null` (this computer). Unrecognized non-empty layout words (e.g. `'connecting'`)
 * are preserved as `'unknown'` so the machine stays listed with connection `unknown`.
 * Whitespace-only name strings normalize to `null` (local).
 */
export function parseRawMachine(entry: unknown): RawMachine | null {
  if (!isRecord(entry)) return null;
  const rawLayout = readTrimmedString(entry, 'layout');
  if (rawLayout === null) return null;
  const layout: RawMachine['layout'] =
    rawLayout === 'loading' || rawLayout === 'ready' || rawLayout === 'unavailable'
      ? rawLayout
      : 'unknown';
  const rawName = entry.name;
  let name: string | null;
  if (rawName === null || rawName === undefined) {
    name = null;
  } else if (typeof rawName === 'string') {
    const trimmed = rawName.trim();
    name = trimmed.length > 0 ? trimmed : null;
  } else {
    return null;
  }
  return { name, layout };
}

/**
 * Pure `unknown`-checked parser for one space row from Herdr's `spaces()`.
 * Requires a non-empty string `id`; rejects non-objects and non-string/non-null `machine`
 * so corrupt rows never create blank space buckets or misattribute remote spaces to this computer.
 */
export function parseRawSpace(entry: unknown): RawSpace | null {
  if (!isRecord(entry)) return null;
  const id = readTrimmedString(entry, 'id');
  if (id === null) return null;
  const rawMachine = entry.machine;
  let machine: string | null;
  if (rawMachine === null || rawMachine === undefined) {
    machine = null;
  } else if (typeof rawMachine === 'string') {
    const trimmed = rawMachine.trim();
    machine = trimmed.length > 0 ? trimmed : null;
  } else {
    return null;
  }
  return {
    id,
    name: readTrimmedString(entry, 'name') ?? id,
    named: entry.named === true,
    folder: readNonBlankString(entry, 'folder'),
    machine,
    branch: readTrimmedString(entry, 'branch'),
    active: entry.active === true,
  };
}

/**
 * Pure `unknown`-checked parser for one pane row from Herdr's `panes()`.
 * Requires a non-empty string `pane` id and normalizes optional string/boolean fields.
 */
export function parseRawPane(entry: unknown): RawPane | null {
  if (!isRecord(entry)) return null;
  const pane = readTrimmedString(entry, 'pane');
  if (pane === null) return null;
  return {
    pane,
    terminal: readTrimmedString(entry, 'terminal'),
    tab: readTrimmedString(entry, 'tab') ?? '',
    title: readTrimmedString(entry, 'title'),
    name: readTrimmedString(entry, 'name'),
    cwd: readNonBlankString(entry, 'cwd'),
    branch: readTrimmedString(entry, 'branch'),
    focused: entry.focused === true,
  };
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
    tab: readTrimmedString(entry, 'tab'),
    status,
    sinceMs: readEpochMs(entry, 'since'),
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

/**
 * Pure `unknown`-checked parser for one terminal record from Herdr's `terminals()`.
 * Matches the declared shape: `status` is a plain status word (or null), `report` holds
 * `{ app, state, msg, kind, title }`, and `status_ms` is top-level.
 */
export function parseRawTerminal(entry: unknown): RawTerminal | null {
  if (!isRecord(entry)) return null;
  const address = readTrimmedString(entry, 'address');
  if (address === null) return null;

  const reportObj = isRecord(entry.report) ? entry.report : null;
  const foregroundObj = isRecord(entry.foreground) ? entry.foreground : null;

  const status =
    parseAgentStatus(entry.status) ??
    (reportObj !== null ? parseAgentStatus(reportObj.state) : null);

  const app = reportObj !== null ? readTrimmedString(reportObj, 'app') : null;
  const statusMessage = reportObj !== null ? readTrimmedString(reportObj, 'msg') : null;

  const blockedKind = reportObj !== null ? parseBlockedKind(reportObj.kind) : null;
  const statusMs = readEpochMs(entry, 'status_ms');
  const turn = readNonNegativeInt(entry, 'turn');
  const createdMs = readEpochMs(entry, 'created_ms');
  const reportedTitle = reportObj !== null ? readTrimmedString(reportObj, 'title') : null;

  const argv = parseStringArray(entry.argv);
  const foregroundArgv = foregroundObj !== null ? parseStringArray(foregroundObj.argv) : [];

  const cwd = readNonBlankString(entry, 'cwd');
  const foregroundCwd = foregroundObj !== null ? readNonBlankString(foregroundObj, 'cwd') : null;
  const pid = isPositiveSafeInt(entry.pid) ? entry.pid : null;
  const foregroundPid =
    foregroundObj !== null && isPositiveSafeInt(foregroundObj.pid) ? foregroundObj.pid : null;

  const backgroundTasks = parseBackgroundTasks(entry.records);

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
    turn,
    createdMs,
    programName: extractProgramName(entry.program),
    spaceLabel: extractLabel(entry.labels, 'herdr.space'),
    argv,
    foregroundArgv,
    ...(pid !== null ? { pid } : {}),
    ...(foregroundPid !== null ? { foregroundPid } : {}),
    ...(backgroundTasks.length > 0 ? { backgroundTasks } : {}),
  };
}

/** Ordered by id, since the order of `records` says nothing. An entry without a state is skipped. */
function parseBackgroundTasks(records: unknown): RawBackgroundTask[] {
  if (!isRecord(records)) return [];
  const tasks: RawBackgroundTask[] = [];
  for (const [id, entry] of Object.entries(records)) {
    if (!isRecord(entry)) continue;
    const state = parseAgentStatus(entry.state);
    if (state === null) continue;
    tasks.push({
      id,
      app: readTrimmedString(entry, 'app'),
      title: readTrimmedString(entry, 'title'),
      state,
    });
  }
  return tasks.sort((a, b) => (a.id < b.id ? -1 : 1));
}

function readNonBlankString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function readTrimmedString(record: Record<string, unknown>, key: string): string | null {
  return readTrimmedNonEmpty(record[key]);
}

function readEpochMs(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return isValidEpochMs(value) ? value : null;
}

function readNonNegativeInt(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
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
