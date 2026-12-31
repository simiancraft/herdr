/**
 * Pure body draft assembly, argv model extraction, parent-chain cycle checks,
 * and space/machine resolution for live snapshots.
 * Imports ONLY canonical types from `../types.ts` (zero `herdr` or `gpui-kit` dependencies).
 */

import type {
  AgentStatus,
  Body,
  ConnectionState,
  RawAgent,
  RawMachine,
  RawPane,
  RawSpace,
  RawTerminal,
} from '../types.ts';

export interface BodyDraft {
  body: Body;
  parentAddress: string | null;
  machineKey: string | null;
  rawParent: string | null;
  agentSpace: string | null;
  spaceLabel: string | null;
}

const BARE_TERMINAL_ID_RE = /^t\d[0-9a-z]*$/i;
const LOCAL_MACHINE_ID = 'local:';
const REMOTE_MACHINE_ID_PREFIX = 'machine:';
const SPACE_SYSTEM_ID_PREFIX = 'sys:';
const UNASSIGNED_SYSTEM_ID_PREFIX = 'unassigned:';

export function machineKeyFromAddress(address: string): string | null {
  const slash = address.indexOf('/');
  return slash > 0 ? address.slice(0, slash) : null;
}

/**
 * Builds the canonical id for a machine.
 * This computer (`null`) gets `'local:'` while every named remote machine gets `'machine:<name>'`.
 * The prefixes are disjoint, so no machine name (including `'local'`, `'local:'`, `'local/x'`,
 * `''`, or a name with a colon) can collide with this computer or another machine.
 */
export function machineIdOf(machineKey: string | null): string {
  return machineKey === null ? LOCAL_MACHINE_ID : `${REMOTE_MACHINE_ID_PREFIX}${machineKey}`;
}

/** Returns true if and only if `machineId` is this computer's canonical machine id. */
export function isLocalMachineId(machineId: string): boolean {
  return machineId === LOCAL_MACHINE_ID;
}

export function machineLabelOf(machineKey: string | null): string {
  return machineKey === null ? 'This computer' : machineKey;
}

/**
 * Builds the canonical id for a real Herdr space system (`'sys:<spaceId>'`).
 * Disjoint from `unassignedSystemIdOf` (`'unassigned:<machineId>'`), so no space id or machine
 * name can forge another system's id.
 */
export function spaceSystemIdOf(spaceId: string): string {
  return `${SPACE_SYSTEM_ID_PREFIX}${spaceId}`;
}

/**
 * Builds the canonical id for a machine's Unassigned bucket (`'unassigned:<machineId>'`).
 * Disjoint from `spaceSystemIdOf` (`'sys:<spaceId>'`).
 */
export function unassignedSystemIdOf(machineId: string): string {
  return `${UNASSIGNED_SYSTEM_ID_PREFIX}${machineId}`;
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
 * Resolves a child's `parent` string against the map of live bodies:
 * 1. Check `rawParent` as given in `bodyMap` (unless it points to the child itself).
 * 2. Else if `rawParent` is bare (no `/`) and the child is on another machine,
 *    check `${childMachine}/${rawParent}` in `bodyMap` (unless it points to the child itself).
 * 3. Else return `null` (parent unknown -> body becomes an unassigned planet).
 */
export function resolveParentAddress(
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

export function createsCycle(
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

export function resolveDirectSpaceFields(
  machineKey: string | null,
  agentSpace: string | null,
  spaceLabel: string | null,
  spaceById: ReadonlyMap<string, RawSpace>,
): RawSpace | null {
  return (
    resolveSpaceRef(machineKey, agentSpace, spaceById) ??
    resolveSpaceRef(machineKey, spaceLabel, spaceById)
  );
}

export function resolveInheritedSpace(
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

/**
 * Single source of truth for which machine a body is placed on:
 * the owning machine of `systemId` when that system is known, falling back to
 * `rootPlanetMachineId` when the system record is missing.
 */
export function resolvePlacedMachineId(
  systemId: string,
  rootPlanetMachineId: string,
  systemMachineIdBySystemId: ReadonlyMap<string, string>,
): string {
  return systemMachineIdBySystemId.get(systemId) ?? rootPlanetMachineId;
}

export function connectionStateOf(rawMachine: RawMachine | undefined): ConnectionState {
  if (rawMachine === undefined) return 'unknown';
  switch (rawMachine.layout) {
    case 'ready':
      return 'connected';
    case 'loading':
      return 'loading';
    case 'unavailable':
      return 'unavailable';
    case 'unknown':
      return 'unknown';
  }
}

interface LiveBodyBase {
  address: string;
  machineKey: string | null;
  paneId: string | null;
  label: string;
  labelKind: Body['labelKind'];
  title: string | null;
  software: string | null;
  modelName: string | null;
  modelSource: Body['modelSource'];
  status: AgentStatus;
  sinceMs: number | null;
  sinceSource: Body['sinceSource'];
  createdMs?: number | null;
  pinned: boolean | null;
  focused: boolean | null;
  unreadCompletion: boolean | null;
  currentTask: string | null;
  blockedKind: Body['blockedKind'];
  blockedRequest: string | null;
  cwd: string | null;
  branch: string | null;
}

export function createDraftFromTerminal(
  term: RawTerminal,
  agent: RawAgent | undefined,
  pane: RawPane | undefined,
): BodyDraft {
  const termStatus = term.status;
  if (termStatus === null) {
    throw new Error('Expected terminal with non-null agent status');
  }

  // Reconcile status, seen-completion state, and state age across `terminals()` and `agents()`:
  // - Terminal idle + agents() done: the host turns `done` into `idle` once looked at, so
  //   `agents()` saying `done` is an unseen completion and is shown as Finished (`done`), never Idle.
  // - Terminal done + agents() idle: Finished with a seen completion (`unreadCompletion: false`).
  // - Age (`sinceMs`): use `agents().since` (falling back to `term.statusMs`) when `agents()`
  //   agrees with the displayed status or the pair is done/idle (both carry completion time).
  //   For any other disagreement between stores, keep `terminals()` status with age Unknown
  //   (`sinceMs: null`, `sinceSource: null`) rather than borrowing another state's timestamp.
  const status: AgentStatus =
    termStatus === 'idle' && agent?.status === 'done' ? 'done' : termStatus;
  const agentMatchesDisplayedStatus =
    agent === undefined ||
    agent.status === status ||
    (status === 'done' && agent.status === 'idle');

  const machineKey = machineKeyFromAddress(term.address);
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
  const agentSince = agentMatchesDisplayedStatus ? (agent?.sinceMs ?? null) : null;
  const termSince = agentMatchesDisplayedStatus ? term.statusMs : null;
  const sinceMs = agentSince ?? termSince;
  const sinceSource: 'agent' | 'terminal' | null =
    agentSince !== null ? 'agent' : termSince !== null ? 'terminal' : null;
  const isBlocked = status === 'blocked';
  const statusMsg =
    term.statusMessage !== null && term.statusMessage.trim().length > 0
      ? term.statusMessage.trim()
      : null;
  const unreadCompletion: boolean | null =
    status !== 'done'
      ? false
      : agent === undefined
        ? null
        : agent.status === 'done'
          ? true
          : agent.status === 'idle'
            ? false
            : null;

  const body = makeBody({
    address: term.address,
    machineKey,
    paneId: agent?.pane ?? pane?.pane ?? null,
    label,
    labelKind,
    title,
    software,
    modelName,
    modelSource,
    status,
    sinceMs,
    sinceSource,
    createdMs: term.createdMs ?? null,
    pinned: agent !== undefined ? agent.pinned : null,
    focused: agent?.focused ?? pane?.focused ?? null,
    unreadCompletion,
    currentTask: !isBlocked ? statusMsg : null,
    blockedKind: isBlocked ? term.blockedKind : null,
    blockedRequest: isBlocked ? statusMsg : null,
    cwd: term.foregroundCwd ?? pane?.cwd ?? term.cwd ?? null,
    branch: pane?.branch ?? null,
  });

  return {
    body,
    parentAddress: null,
    machineKey,
    rawParent: term.parent,
    agentSpace: agent?.space ?? null,
    spaceLabel: term.spaceLabel,
  };
}

export function createDraftFromAgentFallback(
  agent: RawAgent,
  pane: RawPane | undefined,
): BodyDraft {
  const machineKey = machineKeyFromAddress(agent.address);
  const title = cleanTerminalTitle(agent.title ?? pane?.title ?? null, agent.address);
  const { label, labelKind } = chooseLabel(
    agent.paneName ?? pane?.name ?? null,
    null,
    null,
    title,
    agent.address,
  );
  const software = agent.app ?? agent.programName ?? null;

  const body = makeBody({
    address: agent.address,
    machineKey,
    paneId: agent.pane ?? pane?.pane ?? null,
    label,
    labelKind,
    title,
    software,
    modelName: null,
    modelSource: null,
    status: agent.status,
    sinceMs: agent.sinceMs,
    sinceSource: agent.sinceMs !== null ? 'agent' : null,
    pinned: agent.pinned,
    focused: agent.focused,
    unreadCompletion: agent.status === 'done',
    currentTask: null,
    blockedKind: null,
    blockedRequest: null,
    cwd: pane?.cwd ?? null,
    branch: pane?.branch ?? null,
  });

  return {
    body,
    parentAddress: null,
    machineKey,
    rawParent: null,
    agentSpace: agent.space,
    spaceLabel: null,
  };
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
 * Resolves a single space reference (`agent.space` or `terminal.spaceLabel`) for a body on
 * `machineKey`. A machine-qualified reference (`machine/id`) matches by exact id; a bare
 * reference on remote machine `M` resolves only to `M/<ref>` (owned by `M`), and a bare
 * reference on this computer resolves only to a local space (`machine === null`).
 */
function resolveSpaceRef(
  machineKey: string | null,
  ref: string | null,
  spaceById: ReadonlyMap<string, RawSpace>,
): RawSpace | null {
  if (ref === null || ref.length === 0) return null;
  if (ref.includes('/')) {
    return spaceById.get(ref) ?? null;
  }
  if (machineKey !== null) {
    const prefixed = spaceById.get(`${machineKey}/${ref}`);
    return prefixed !== undefined && prefixed.machine === machineKey ? prefixed : null;
  }
  const localSpace = spaceById.get(ref);
  return localSpace !== undefined && localSpace.machine === null ? localSpace : null;
}

/**
 * Single constructor for live `Body` records (shared by terminal-backed and `agents()`-only
 * drafts) so unobserved fields (reported by neither source) stay defaulted identically in one place.
 */
function makeBody(base: LiveBodyBase): Body {
  const id = `planet:${base.address}`;
  const machineId = machineIdOf(base.machineKey);
  const machineName = machineLabelOf(base.machineKey);
  return {
    id,
    address: base.address,
    machineId,
    machineName,
    placedMachineId: machineId,
    systemId: unassignedSystemIdOf(machineId),
    systemName: 'Unassigned',
    ownSpaceName: null,
    paneId: base.paneId,
    role: 'planet',
    parentId: null,
    rootPlanetId: id,
    label: base.label,
    labelKind: base.labelKind,
    title: base.title,
    software: base.software,
    modelName: base.modelName,
    modelSource: base.modelSource,
    modelSizeLabel: null,
    sizeBand: 'unknown',
    account: null,
    accountInferred: false,
    status: base.status,
    sinceMs: base.sinceMs,
    sinceSource: base.sinceSource,
    ...(base.createdMs !== undefined && base.createdMs !== null
      ? { createdMs: base.createdMs }
      : {}),
    pinned: base.pinned,
    focused: base.focused,
    unreadCompletion: base.unreadCompletion,
    currentTask: base.currentTask,
    lastAction: null,
    lastActionAtMs: null,
    blockedKind: base.blockedKind,
    blockedRequest: base.blockedRequest,
    rateLabel: null,
    intensity: null,
    contextUsed: null,
    contextCapacity: null,
    cwd: base.cwd,
    branch: base.branch,
    workstationId: null,
    cardKey: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: [],
  };
}
