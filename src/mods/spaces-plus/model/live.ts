/**
 * Pure live snapshot builder for Spaces Plus.
 * Imports ONLY `./types.ts` (zero `herdr` or `gpui-kit` imports) so `bun test` can verify
 * every counting, hierarchy, assignment, attention, and zero-invented-value invariant.
 */

import { formatLocation } from './format/agent.ts';
import { formatSystemActivityLine } from './format/fleet.ts';
import type {
  AgentStatus,
  AttentionItem,
  BlockedKind,
  Body,
  ConnectionState,
  LiveInput,
  Machine,
  RawAgent,
  RawMachine,
  RawPane,
  RawSpace,
  RawTerminal,
  SpacesPlusSnapshot,
  System,
  TimelineEvent,
} from './types.ts';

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
  if (value === 'live' || value === 'finished') {
    return value;
  }
  return 'unknown';
}

function isLiveTerminalState(state: RawTerminal['state']): boolean {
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

interface BodyDraft {
  body: Body;
  parentAddress: string | null;
  machineKey: string | null;
  rawParent: string | null;
  agentSpace: string | null;
  spaceLabel: string | null;
}

const BARE_TERMINAL_ID_RE = /^t\d[0-9a-z]*$/i;

function machineKeyFromAddress(address: string): string | null {
  const slash = address.indexOf('/');
  return slash > 0 ? address.slice(0, slash) : null;
}

function machineIdOf(machineKey: string | null): string {
  return machineKey === null ? 'machine:local' : `machine:${machineKey}`;
}

function machineLabelOf(machineKey: string | null): string {
  return machineKey === null ? 'This computer' : machineKey;
}

function unassignedSystemIdOf(machineId: string): string {
  return `sys:unassigned:${machineId}`;
}

function cleanTerminalTitle(title: string | null, address: string): string | null {
  if (title === null) return null;
  const trimmed = title.trim();
  if (trimmed.length === 0) return null;
  if (trimmed === address) return null;
  const slash = address.indexOf('/');
  const localPart = slash > 0 ? address.slice(slash + 1) : address;
  if (trimmed === localPart) return null;
  if (BARE_TERMINAL_ID_RE.test(trimmed)) return null;
  return trimmed;
}

function chooseLabel(
  paneName: string | null,
  hcName: string | null,
  template: string | null,
  title: string | null,
  address: string,
): { label: string; labelKind: 'role' | 'name' | 'title' | 'address' } {
  const explicitName = paneName ?? hcName;
  if (explicitName !== null && explicitName.length > 0) {
    return { label: explicitName, labelKind: 'name' };
  }
  if (template !== null && template.length > 0) {
    return { label: template, labelKind: 'role' };
  }
  if (title !== null && title.length > 0) {
    return { label: title, labelKind: 'title' };
  }
  return { label: address, labelKind: 'address' };
}

/**
 * Extracts an explicit model name ONLY from literal `--model <val>` or `--model=<val>` flags
 * in a terminal's launch argv. Ignores empty values and flag-like values starting with `-`.
 * Never returns or exposes any other part of `argv`.
 */
export function extractModelFromArgv(argv: readonly string[]): string | null {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === undefined) continue;
    if (arg === '--model') {
      const next = argv[i + 1];
      if (typeof next === 'string') {
        const trimmed = next.trim();
        if (trimmed.length > 0 && !trimmed.startsWith('-')) {
          return trimmed;
        }
      }
    } else if (arg.startsWith('--model=')) {
      const val = arg.slice('--model='.length).trim();
      if (val.length > 0 && !val.startsWith('-')) {
        return val;
      }
    }
  }
  return null;
}

/**
 * Resolves a child's `parent` string against the map of live bodies (Rule 3):
 * 1. Check `rawParent` as given in `bodyMap` (unless it points to the child itself).
 * 2. Else if `rawParent` is bare (no `/`) and the child is on another machine,
 *    check `${childMachine}/${rawParent}` in `bodyMap` (unless it points to the child itself).
 * 3. Else return `null` (parent unknown -> body becomes an unassigned planet).
 */
function resolveParentAddress(
  childAddress: string,
  rawParent: string | null,
  candidates: ReadonlyMap<string, unknown>,
): string | null {
  if (rawParent === null || rawParent.length === 0) return null;
  if (rawParent === childAddress) return null;

  if (candidates.has(rawParent)) {
    return rawParent;
  }

  if (!rawParent.includes('/')) {
    const childMachine = machineKeyFromAddress(childAddress);
    if (childMachine !== null) {
      const qualified = `${childMachine}/${rawParent}`;
      if (qualified !== childAddress && candidates.has(qualified)) {
        return qualified;
      }
    }
  }

  return null;
}

function createsCycle(
  childAddress: string,
  candidateParent: string,
  bodyMap: ReadonlyMap<string, BodyDraft>,
): boolean {
  const visited = new Set<string>([childAddress]);
  let current: string | null = candidateParent;
  while (current !== null) {
    if (visited.has(current)) return true;
    visited.add(current);
    const node = bodyMap.get(current);
    current = node?.parentAddress ?? null;
  }
  return false;
}

function resolveDirectSpaceFields(
  machineKey: string | null,
  agentSpace: string | null,
  spaceLabel: string | null,
  spaceById: ReadonlyMap<string, RawSpace>,
): RawSpace | null {
  if (agentSpace !== null && agentSpace.length > 0) {
    const exact = spaceById.get(agentSpace);
    if (exact !== undefined) return exact;
    if (machineKey !== null && !agentSpace.includes('/')) {
      const prefixed = spaceById.get(`${machineKey}/${agentSpace}`);
      if (prefixed !== undefined) return prefixed;
    }
  }

  if (spaceLabel !== null && spaceLabel.length > 0) {
    if (spaceLabel.includes('/')) {
      const exact = spaceById.get(spaceLabel);
      if (exact !== undefined) return exact;
    } else if (machineKey !== null) {
      const prefixed = spaceById.get(`${machineKey}/${spaceLabel}`);
      if (prefixed !== undefined) return prefixed;
      const unprefixed = spaceById.get(spaceLabel);
      if (unprefixed !== undefined && unprefixed.machine === machineKey) {
        return unprefixed;
      }
    } else {
      const localSpace = spaceById.get(spaceLabel);
      if (localSpace !== undefined && localSpace.machine === null) {
        return localSpace;
      }
    }
  }

  return null;
}

function resolveInheritedSpace(
  address: string,
  spaceParentByAddress: ReadonlyMap<string, string | null>,
  directSpaceByAddress: ReadonlyMap<string, RawSpace | null>,
): RawSpace | null {
  const direct = directSpaceByAddress.get(address) ?? null;
  if (direct !== null) return direct;

  const visited = new Set<string>([address]);
  let parentAddr = spaceParentByAddress.get(address) ?? null;
  while (parentAddr !== null) {
    if (visited.has(parentAddr)) break;
    visited.add(parentAddr);
    const ancestorSpace = directSpaceByAddress.get(parentAddr) ?? null;
    if (ancestorSpace !== null) return ancestorSpace;
    parentAddr = spaceParentByAddress.get(parentAddr) ?? null;
  }

  return null;
}

function connectionStateOf(rawMachine: RawMachine | undefined): ConnectionState {
  if (rawMachine === undefined) return 'unknown';
  switch (rawMachine.layout) {
    case 'ready':
      return 'connected';
    case 'loading':
      return 'loading';
    case 'unavailable':
      return 'offline';
  }
}

function createDraftFromTerminal(
  term: RawTerminal,
  agent: RawAgent | undefined,
  pane: RawPane | undefined,
): BodyDraft {
  const status = term.status;
  if (status === null) {
    throw new Error('Expected terminal with non-null agent status');
  }

  const machineKey = machineKeyFromAddress(term.address);
  const machineId = machineIdOf(machineKey);
  const machineName = machineLabelOf(machineKey);
  const title = cleanTerminalTitle(term.title ?? agent?.title ?? pane?.title ?? null, term.address);
  const { label, labelKind } = chooseLabel(
    agent?.paneName ?? pane?.name ?? null,
    term.name,
    term.template,
    title,
    term.address,
  );
  const software = term.app ?? agent?.app ?? term.programName ?? agent?.programName ?? null;
  const launchModel = extractModelFromArgv(term.argv);
  const foregroundModel = launchModel === null ? extractModelFromArgv(term.foregroundArgv) : null;
  const modelName = launchModel ?? foregroundModel;
  const modelSource =
    launchModel !== null
      ? 'launch-command'
      : foregroundModel !== null
        ? 'foreground-command'
        : null;
  const agentSince = agent?.sinceMs ?? null;
  const termSince = term.statusMs;
  const sinceMs = agentSince ?? termSince;
  const sinceSource: 'agent' | 'terminal' | null =
    agentSince !== null ? 'agent' : termSince !== null ? 'terminal' : null;
  const isBlocked = status === 'blocked';
  const statusMsg =
    term.statusMessage !== null && term.statusMessage.trim().length > 0
      ? term.statusMessage.trim()
      : null;
  const unreadCompletion: boolean | null =
    status !== 'done' ? false : agent === undefined ? null : agent.status === 'done';

  const body: Body = {
    id: `planet:${term.address}`,
    address: term.address,
    machineId,
    machineName,
    systemId: unassignedSystemIdOf(machineId),
    systemName: 'Unassigned',
    ownSpaceName: null,
    paneId: agent?.pane ?? pane?.pane ?? null,
    tabId: agent?.tab ?? pane?.tab ?? term.tabLabel ?? null,
    role: 'planet',
    parentId: null,
    label,
    labelKind,
    title,
    software,
    modelName,
    modelSource,
    modelSizeLabel: null,
    sizeBand: 'unknown',
    account: null,
    accountInferred: false,
    status,
    sinceMs,
    sinceSource,
    pinned: agent !== undefined ? agent.pinned : null,
    focused: agent?.focused ?? pane?.focused ?? null,
    unreadCompletion,
    currentTask: !isBlocked ? statusMsg : null,
    lastAction: null,
    lastActionAtMs: null,
    blockedKind: isBlocked ? term.blockedKind : null,
    blockedRequest: isBlocked ? statusMsg : null,
    rateLabel: null,
    intensity: null,
    contextUsed: null,
    contextCapacity: null,
    cwd: term.foregroundCwd ?? pane?.cwd ?? term.cwd ?? null,
    branch: pane?.branch ?? null,
    workstationId: null,
    cardKey: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: [],
  };

  return {
    body,
    parentAddress: null,
    machineKey,
    rawParent: term.parent,
    agentSpace: agent?.space ?? null,
    spaceLabel: term.spaceLabel,
  };
}

function createDraftFromAgentFallback(agent: RawAgent, pane: RawPane | undefined): BodyDraft {
  const machineKey = machineKeyFromAddress(agent.address);
  const machineId = machineIdOf(machineKey);
  const machineName = machineLabelOf(machineKey);
  const title = cleanTerminalTitle(agent.title ?? pane?.title ?? null, agent.address);
  const { label, labelKind } = chooseLabel(
    agent.paneName ?? pane?.name ?? null,
    null,
    null,
    title,
    agent.address,
  );
  const software = agent.app ?? agent.programName ?? null;

  const body: Body = {
    id: `planet:${agent.address}`,
    address: agent.address,
    machineId,
    machineName,
    systemId: unassignedSystemIdOf(machineId),
    systemName: 'Unassigned',
    ownSpaceName: null,
    paneId: agent.pane ?? pane?.pane ?? null,
    tabId: agent.tab ?? pane?.tab ?? null,
    role: 'planet',
    parentId: null,
    label,
    labelKind,
    title,
    software,
    modelName: null,
    modelSource: null,
    modelSizeLabel: null,
    sizeBand: 'unknown',
    account: null,
    accountInferred: false,
    status: agent.status,
    sinceMs: agent.sinceMs,
    sinceSource: agent.sinceMs !== null ? 'agent' : null,
    pinned: agent.pinned,
    focused: agent.focused,
    unreadCompletion: agent.status === 'done',
    currentTask: null,
    lastAction: null,
    lastActionAtMs: null,
    blockedKind: null,
    blockedRequest: null,
    rateLabel: null,
    intensity: null,
    contextUsed: null,
    contextCapacity: null,
    cwd: pane?.cwd ?? null,
    branch: pane?.branch ?? null,
    workstationId: null,
    cardKey: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: [],
  };

  return {
    body,
    parentAddress: null,
    machineKey,
    rawParent: null,
    agentSpace: agent.space,
    spaceLabel: null,
  };
}

/**
 * Builds a live `SpacesPlusSnapshot` purely from `LiveInput` and `nowMs`.
 * Never invents unobserved values; every unknown field stays `null`, `'unknown'`, or `[]`.
 */
export function buildLiveSnapshot(input: LiveInput, nowMs: number): SpacesPlusSnapshot {
  const paneByTerminal = new Map<string, RawPane>();
  for (const pane of input.panes) {
    if (pane.terminal !== null && !paneByTerminal.has(pane.terminal)) {
      paneByTerminal.set(pane.terminal, pane);
    }
  }

  const agentByAddress = new Map<string, RawAgent>();
  for (const agent of input.agents) {
    if (!agentByAddress.has(agent.address)) {
      agentByAddress.set(agent.address, agent);
    }
  }

  const spaceById = new Map<string, RawSpace>();
  for (const space of input.spaces) {
    if (!spaceById.has(space.id)) {
      spaceById.set(space.id, space);
    }
  }

  const machineByKey = new Map<string | null, RawMachine>();
  for (const machine of input.machines) {
    if (!machineByKey.has(machine.name)) {
      machineByKey.set(machine.name, machine);
    }
  }

  // Pass 1: Build all bodies from live terminals reporting a valid agent status.
  const seenTerminalAddresses = new Set<string>();
  const bodyMap = new Map<string, BodyDraft>();
  const statuslessLiveTerminals: RawTerminal[] = [];

  for (const term of input.terminals) {
    if (seenTerminalAddresses.has(term.address)) continue;
    seenTerminalAddresses.add(term.address);
    if (!isLiveTerminalState(term.state)) continue;

    if (term.status === null) {
      statuslessLiveTerminals.push(term);
      continue;
    }

    const agent = agentByAddress.get(term.address);
    const pane = paneByTerminal.get(term.address);
    bodyMap.set(term.address, createDraftFromTerminal(term, agent, pane));
  }

  // Defensive fallback: include any agent from `input.agents` missing from `input.terminals`.
  for (const agent of input.agents) {
    if (seenTerminalAddresses.has(agent.address) || bodyMap.has(agent.address)) continue;
    const pane = paneByTerminal.get(agent.address);
    bodyMap.set(agent.address, createDraftFromAgentFallback(agent, pane));
  }

  // Pass 2: Resolve parents AFTER all bodies exist (order-independent, cycle-safe).
  for (const draft of bodyMap.values()) {
    const resolved = resolveParentAddress(draft.body.address, draft.rawParent, bodyMap);
    if (resolved !== null && !createsCycle(draft.body.address, resolved, bodyMap)) {
      draft.body.role = 'moon';
      draft.parentAddress = resolved;
      draft.body.parentId = `planet:${resolved}`;
    }
  }

  for (const draft of bodyMap.values()) {
    const parentAddr = draft.parentAddress;
    if (parentAddr !== null) {
      const parentDraft = bodyMap.get(parentAddr);
      if (parentDraft !== undefined) {
        parentDraft.body.moonIds.push(draft.body.id);
      }
    }
  }

  // Pass 3: Attach statusless live terminals as ProcessRows under their resolved parent body.
  for (const term of statuslessLiveTerminals) {
    const parentAddr = resolveParentAddress(term.address, term.parent, bodyMap);
    if (parentAddr === null) continue;
    const parentDraft = bodyMap.get(parentAddr);
    if (parentDraft === undefined) continue;
    const pane = paneByTerminal.get(term.address);
    parentDraft.body.processes.push({
      address: term.address,
      label: term.name ?? term.programName ?? term.address,
      cwd: term.foregroundCwd ?? pane?.cwd ?? term.cwd ?? null,
    });
  }

  // Pass 4: Resolve space/system for every body (direct space, else inherit from live ancestor
  // including statusless live parent terminals per Rule 4, else Unassigned).
  const statuslessByAddress = new Map<string, RawTerminal>();
  for (const term of statuslessLiveTerminals) {
    statuslessByAddress.set(term.address, term);
  }

  const directSpaceByAddress = new Map<string, RawSpace | null>();
  const spaceParentByAddress = new Map<string, string | null>();
  for (const draft of bodyMap.values()) {
    directSpaceByAddress.set(
      draft.body.address,
      resolveDirectSpaceFields(draft.machineKey, draft.agentSpace, draft.spaceLabel, spaceById),
    );
    spaceParentByAddress.set(
      draft.body.address,
      draft.parentAddress ??
        resolveParentAddress(draft.body.address, draft.rawParent, statuslessByAddress),
    );
  }
  for (const term of statuslessLiveTerminals) {
    directSpaceByAddress.set(
      term.address,
      resolveDirectSpaceFields(
        machineKeyFromAddress(term.address),
        null,
        term.spaceLabel,
        spaceById,
      ),
    );
    spaceParentByAddress.set(
      term.address,
      resolveParentAddress(term.address, term.parent, bodyMap) ??
        resolveParentAddress(term.address, term.parent, statuslessByAddress),
    );
  }

  const allBodies: Body[] = Array.from(bodyMap.values(), (d) => d.body);
  const bodyById = new Map<string, Body>(allBodies.map((b) => [b.id, b]));

  const rootPlanetOf = (body: Body): Body => {
    let current = body;
    const visited = new Set<string>([body.id]);
    while (current.role === 'moon' && current.parentId !== null) {
      if (visited.has(current.parentId)) break;
      visited.add(current.parentId);
      const parent = bodyById.get(current.parentId);
      if (parent === undefined) break;
      current = parent;
    }
    return current;
  };

  // Resolve systems for root planets first (direct space, else inherit through live parent chain,
  // else per-machine Unassigned). Then bind every helper (moon) to its root planet's system for
  // all counts and drawing while keeping any distinct own reported space on `ownSpaceName` (Amendment 4).
  const unassignedMachines = new Set<string | null>();
  for (const draft of bodyMap.values()) {
    if (rootPlanetOf(draft.body) !== draft.body) continue;
    const resolvedSpace = resolveInheritedSpace(
      draft.body.address,
      spaceParentByAddress,
      directSpaceByAddress,
    );
    if (resolvedSpace !== null) {
      draft.body.systemId = `sys:${resolvedSpace.id}`;
      draft.body.systemName = resolvedSpace.name;
    } else {
      draft.body.systemId = unassignedSystemIdOf(draft.body.machineId);
      draft.body.systemName = 'Unassigned';
      unassignedMachines.add(draft.machineKey);
    }
    draft.body.ownSpaceName = null;
  }

  for (const draft of bodyMap.values()) {
    const rootPlanet = rootPlanetOf(draft.body);
    if (rootPlanet === draft.body) continue;
    draft.body.systemId = rootPlanet.systemId;
    draft.body.systemName = rootPlanet.systemName;
    const ownDirectSpace = directSpaceByAddress.get(draft.body.address) ?? null;
    draft.body.ownSpaceName =
      ownDirectSpace !== null && `sys:${ownDirectSpace.id}` !== rootPlanet.systemId
        ? ownDirectSpace.name
        : null;
  }

  // Map every system id (real spaces and per-machine Unassigned systems) to the machine that owns it.
  const systemMachineIdBySystemId = new Map<string, string>();
  for (const space of input.spaces) {
    systemMachineIdBySystemId.set(`sys:${space.id}`, machineIdOf(space.machine));
  }
  for (const machineKey of unassignedMachines) {
    const mid = machineIdOf(machineKey);
    systemMachineIdBySystemId.set(unassignedSystemIdOf(mid), mid);
  }

  // Aggregate per-system and per-machine body counts in one single pass over allBodies.
  // Amendment 4 contract rules:
  // - Every body is counted once in `totalAgents` (and `workingCount`) at the machine in its address.
  // - A helper belongs to its root planet's system for every count and for drawing.
  // - Attention for ANY blocked body (planet or helper) is attributed to the system it is placed in
  //   and THAT system's machine, keeping per-machine, per-system, and global attention totals exact.
  interface SystemCounts {
    planetIds: string[];
    moonCount: number;
    workingCount: number;
    lastKnownWorkingCount: number;
    attentionCount: number;
    offlineAttentionCount: number;
    totalCount: number;
  }
  interface MachineCounts {
    workingCount: number;
    attentionCount: number;
    totalAgents: number;
  }
  const systemCounts = new Map<string, SystemCounts>();
  const machineCounts = new Map<string, MachineCounts>();
  const ensureSystemCounts = (systemId: string): SystemCounts => {
    let sc = systemCounts.get(systemId);
    if (sc === undefined) {
      sc = {
        planetIds: [],
        moonCount: 0,
        workingCount: 0,
        lastKnownWorkingCount: 0,
        attentionCount: 0,
        offlineAttentionCount: 0,
        totalCount: 0,
      };
      systemCounts.set(systemId, sc);
    }
    return sc;
  };
  const ensureMachineCounts = (machineId: string): MachineCounts => {
    let mc = machineCounts.get(machineId);
    if (mc === undefined) {
      mc = { workingCount: 0, attentionCount: 0, totalAgents: 0 };
      machineCounts.set(machineId, mc);
    }
    return mc;
  };

  // Collect all machines (local first, then remaining in discovery order) and resolve their
  // connection state up front so system live-working counts and recentActivity exclude offline hosts.
  const discoveredMachineKeys = new Set<string | null>();
  for (const m of input.machines) discoveredMachineKeys.add(m.name);
  for (const s of input.spaces) discoveredMachineKeys.add(s.machine);
  for (const d of bodyMap.values()) discoveredMachineKeys.add(d.machineKey);

  const orderedMachineKeys: (string | null)[] = [];
  if (discoveredMachineKeys.has(null)) {
    orderedMachineKeys.push(null);
  }
  for (const key of discoveredMachineKeys) {
    if (key !== null) {
      orderedMachineKeys.push(key);
    }
  }

  const connectionByMachineId = new Map<string, ConnectionState>();
  for (const machineKey of orderedMachineKeys) {
    connectionByMachineId.set(
      machineIdOf(machineKey),
      connectionStateOf(machineByKey.get(machineKey)),
    );
  }

  for (const b of allBodies) {
    const sc = ensureSystemCounts(b.systemId);
    sc.totalCount += 1;
    if (b.role === 'planet') {
      sc.planetIds.push(b.id);
    } else {
      sc.moonCount += 1;
    }
    const hostOffline = connectionByMachineId.get(b.machineId) === 'offline';
    if (b.status === 'working') {
      if (hostOffline) {
        sc.lastKnownWorkingCount += 1;
      } else {
        sc.workingCount += 1;
      }
    }

    const ownMachine = ensureMachineCounts(b.machineId);
    ownMachine.totalAgents += 1;
    if (b.status === 'working') ownMachine.workingCount += 1;

    if (b.status === 'blocked') {
      sc.attentionCount += 1;
      if (hostOffline) {
        sc.offlineAttentionCount += 1;
      }
      const placedMachineId = systemMachineIdBySystemId.get(b.systemId) ?? b.machineId;
      ensureMachineCounts(placedMachineId).attentionCount += 1;
    }
  }

  // Build Systems: real Herdr spaces first, then per-machine Unassigned systems when needed.
  const systems: System[] = input.spaces.map((space) => {
    const sysId = `sys:${space.id}`;
    const machineId = machineIdOf(space.machine);
    const machineName = machineLabelOf(space.machine);
    const counts = systemCounts.get(sysId);
    const planetIds = counts?.planetIds ?? [];
    const moonCount = counts?.moonCount ?? 0;
    const workingCount = counts?.workingCount ?? 0;
    const lastKnownWorkingCount = counts?.lastKnownWorkingCount ?? 0;
    const attentionCount = counts?.attentionCount ?? 0;
    const offlineAttentionCount = counts?.offlineAttentionCount ?? 0;
    const totalCount = counts?.totalCount ?? 0;
    const folder = space.folder !== null && space.folder.length > 0 ? space.folder : null;

    return {
      id: sysId,
      machineId,
      machineName,
      name: space.name,
      named: space.named,
      unassigned: false,
      folder,
      branch: space.branch,
      active: space.active,
      planetIds,
      moonCount,
      workingCount,
      attentionCount,
      recentActivity: formatSystemActivityLine({
        attentionCount,
        attentionLastKnown: attentionCount > 0 && offlineAttentionCount === attentionCount,
        working: { live: workingCount, lastKnown: lastKnownWorkingCount },
        bodyCount: totalCount,
      }),
    };
  });

  for (const machineKey of orderedMachineKeys) {
    if (!unassignedMachines.has(machineKey)) continue;
    const machineId = machineIdOf(machineKey);
    const machineName = machineLabelOf(machineKey);
    const sysId = unassignedSystemIdOf(machineId);
    const counts = systemCounts.get(sysId);
    const planetIds = counts?.planetIds ?? [];
    const moonCount = counts?.moonCount ?? 0;
    const workingCount = counts?.workingCount ?? 0;
    const lastKnownWorkingCount = counts?.lastKnownWorkingCount ?? 0;
    const attentionCount = counts?.attentionCount ?? 0;
    const offlineAttentionCount = counts?.offlineAttentionCount ?? 0;
    const totalCount = counts?.totalCount ?? 0;

    systems.push({
      id: sysId,
      machineId,
      machineName,
      name: 'Unassigned',
      named: false,
      unassigned: true,
      folder: null,
      branch: null,
      active: false,
      planetIds,
      moonCount,
      workingCount,
      attentionCount,
      recentActivity: formatSystemActivityLine({
        attentionCount,
        attentionLastKnown: attentionCount > 0 && offlineAttentionCount === attentionCount,
        working: { live: workingCount, lastKnown: lastKnownWorkingCount },
        bodyCount: totalCount,
      }),
    });
  }

  // Group system ids by machine in a single pass.
  const systemIdsByMachine = new Map<string, string[]>();
  for (const sys of systems) {
    const list = systemIdsByMachine.get(sys.machineId);
    if (list !== undefined) {
      list.push(sys.id);
    } else {
      systemIdsByMachine.set(sys.machineId, [sys.id]);
    }
  }

  // Build Machines: every body counted ONCE at the machine in its own address.
  const machinesOut: Machine[] = orderedMachineKeys.map((machineKey) => {
    const machineId = machineIdOf(machineKey);
    const connection = connectionByMachineId.get(machineId) ?? 'unknown';
    const counts = machineCounts.get(machineId);

    return {
      id: machineId,
      machineKey,
      displayName: machineLabelOf(machineKey),
      connection,
      lastSeenMs: null,
      systemIds: systemIdsByMachine.get(machineId) ?? [],
      workingCount: counts?.workingCount ?? 0,
      attentionCount: counts?.attentionCount ?? 0,
      totalAgents: counts?.totalAgents ?? 0,
      gpuUtilization: null,
    };
  });

  // Build AttentionQueue: blocked bodies ONLY, oldest first (`sinceMs` ascending, nulls last).
  const attentionQueue: AttentionItem[] = allBodies
    .filter((b) => b.status === 'blocked')
    .sort((a, b) => {
      if (a.sinceMs === null && b.sinceMs === null) return a.address.localeCompare(b.address);
      if (a.sinceMs === null) return 1;
      if (b.sinceMs === null) return -1;
      if (a.sinceMs !== b.sinceMs) return a.sinceMs - b.sinceMs;
      return a.address.localeCompare(b.address);
    })
    .map((b) => {
      const parent = b.parentId !== null ? bodyById.get(b.parentId) : undefined;
      return {
        id: `att:${b.id}`,
        bodyId: b.id,
        address: b.address,
        name: b.label,
        role: b.role,
        parentName: parent?.label ?? null,
        machineId: b.machineId,
        machineName: b.machineName,
        systemId: b.systemId,
        systemName: b.systemName,
        waitingSinceMs: b.sinceMs,
        blockedKind: b.blockedKind,
        requestSummary: b.blockedRequest,
        lastExchange: null,
      };
    });

  // Build TimelineEvents: one entry per reporting live agent (no cap), newest first with
  // unreported timestamps (`sinceMs === null`) sorted last.
  const systemById = new Map<string, System>(systems.map((s) => [s.id, s]));
  const events: TimelineEvent[] = [...allBodies]
    .sort((a, b) => {
      if (a.sinceMs === null && b.sinceMs === null) return a.address.localeCompare(b.address);
      if (a.sinceMs === null) return 1;
      if (b.sinceMs === null) return -1;
      if (b.sinceMs !== a.sinceMs) return b.sinceMs - a.sinceMs;
      return a.address.localeCompare(b.address);
    })
    .map((b) => ({
      id: `live-ev-${b.id}`,
      atMs: b.sinceMs,
      kind:
        b.status === 'blocked' ? 'attention' : b.status === 'done' ? 'completion' : 'transition',
      title: b.label,
      detail: formatLocation(b, systemById.get(b.systemId) ?? null),
      bodyId: b.id,
      cardNumber: null,
      systemId: b.systemId,
    }));

  return {
    mode: 'live',
    capturedAtMs: nowMs,
    machines: machinesOut,
    systems,
    bodies: allBodies,
    exchanges: [],
    workstations: [],
    attentionQueue,
    factories: [],
    events,
  };
}
