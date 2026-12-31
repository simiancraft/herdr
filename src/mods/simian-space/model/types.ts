/**
 * Canonical pure data types for Simian Space.
 * Imported downward by `model/`, `io/`, `ui/`, and `tests/`.
 * Contains zero `herdr` or `gpui-kit` imports so `bun test` runs cleanly.
 */

export type TopTab = 'universe' | 'tree' | 'factories' | 'agents' | 'events' | 'settings';

export type SettingsSection =
  'factories' | 'backgrounds' | 'components' | 'data' | 'guide' | 'about';

export type UniverseScale = 'all' | 'galaxy' | 'system' | 'planet';

export type ScanMode =
  'activity' | 'attention' | 'communication' | 'consumption' | 'context' | 'ownership';

export type AgentStatus = 'working' | 'blocked' | 'done' | 'idle' | 'error' | 'unknown';

export type ConnectionState = 'connected' | 'unavailable' | 'loading' | 'unknown';

export type BlockedKind = 'permission' | 'question' | 'auth';

export type IssueKind = 'feature' | 'fix' | 'test' | 'refactor' | 'docs' | 'unknown';

export type KindSource = 'issue-type' | 'label' | 'title-prefix' | null;

export type StationPresence = 'board-and-blueprint' | 'board-only' | 'blueprint-only';

export type StationRole = 'work' | 'decision' | 'parked' | 'dlq' | 'done' | 'unknown';

export type FactoryColumn = 'carving' | 'delivery' | 'decisions';

export type BodyRole = 'planet' | 'moon';

type LineState = 'active' | 'paused' | 'finishing' | 'unknown';

export type SizeBand = 'small' | 'medium' | 'large' | 'unknown';

type ModelSource = 'reported' | 'launch-command' | 'foreground-command' | 'label' | 'derived';

/** A non-agent child terminal (build, test runner, monitor) shown as a row under its parent. */
interface ProcessRow {
  address: string;
  label: string;
  cwd: string | null;
}

export interface AttentionItem {
  id: string;
  bodyId: string;
  address: string;
  name: string;
  role: BodyRole;
  parentName: string | null;
  machineId: string;
  machineName: string;
  /** Canonical machine id of the system this request is placed in (copied from `Body.placedMachineId`). */
  placedMachineId: string;
  systemId: string;
  systemName: string;
  waitingSinceMs: number | null;
  blockedKind: BlockedKind | null;
  /** The agent's own reported message, or null when none was reported. */
  requestSummary: string | null;
  lastExchange: string | null;
}

interface AgentHistoryEntry {
  id: string;
  atMs: number;
  source: string;
  summary: string;
  kind: 'state' | 'message' | 'assignment' | 'intervention';
}

export interface ExchangeItem {
  id: string;
  atMs: number;
  fromId: string;
  fromLabel: string;
  toId: string;
  toLabel: string;
  systemId: string;
  summary: string;
  body: string | null;
}

export interface TalkPairSummary {
  readonly agentAAddress: string;
  readonly agentABodyId: string | null;
  readonly agentALabel: string;
  readonly agentBAddress: string;
  readonly agentBBodyId: string | null;
  readonly agentBLabel: string;
  readonly count: number;
  readonly aToBCount: number;
  readonly bToACount: number;
  readonly lastAtMs: number;
  readonly lastFromAddress: string;
  readonly lastToAddress: string;
}

export interface TalkReceiverCoverage {
  /** Epoch ms from which this receiver's session record was read. */
  readonly readFromMs: number;
  /** True when reading reached byte 0 of the receiver's session record. */
  readonly reachedBof: boolean;
}

export interface AgentTalkSenderCount {
  /** Validated sender address (`t6` or `east/t6`), or `null` for `"sender unknown"`. */
  readonly fromAddress: string | null;
  readonly count: number;
  readonly lastAtMs: number;
}

export interface AgentReceivedTalkSummary {
  readonly receiverAddress: string;
  readonly senders: readonly AgentTalkSenderCount[];
  readonly totalMessages: number;
  /**
   * Epoch ms where reading began when the 24-hour window was not completely covered,
   * or `null` when the full 24-hour window (or the whole session from byte 0) was covered.
   */
  readonly incompleteSinceMs: number | null;
}

export interface TalkWindowSummary {
  readonly pairs: readonly TalkPairSummary[];
  readonly byReceiver: ReadonlyMap<string, AgentReceivedTalkSummary>;
  readonly totalMessages: number;
  readonly unknownSenderCount: number;
}

export interface WorkstationItem {
  id: string;
  machineName: string;
  repository: string;
  path: string;
  branch: string | null;
  revision: string | null;
  changedFiles: number | null;
  hasConflicts: boolean | null;
  activeProcesses: string[];
  bodyIds: string[];
}

export interface Body {
  id: string;
  address: string;
  machineId: string;
  machineName: string;
  /** Canonical machine id of the system this body is placed in (derived once by the builder). */
  placedMachineId: string;
  systemId: string;
  systemName: string;
  /** Helper's own reported Herdr space name when it differs from its root planet's system, or null. */
  ownSpaceName: string | null;
  paneId: string | null;
  role: BodyRole;
  parentId: string | null;
  /** Canonical body id of the root planet at the top of this body's parent chain (self for planets). */
  rootPlanetId: string;
  /** Name, role, title, or address fallback. */
  label: string;
  labelKind: 'role' | 'name' | 'title' | 'address';
  /** Terminal title as reported by the program, distinct from currentTask. */
  title: string | null;
  /** Reported agent software / app identifier, or null when unknown. */
  software: string | null;
  /** Only populated from an explicit `--model` flag in launch args (live) or demo data. */
  modelName: string | null;
  modelSource: ModelSource | null;
  modelSizeLabel: string | null;
  sizeBand: SizeBand;
  account: string | null;
  accountInferred: boolean;
  status: AgentStatus;
  sinceMs: number | null;
  /** Which Herdr store supplied `sinceMs`: `'agent'` (`agents().since`, authoritative) or `'terminal'` (`terminals().status_ms`, fallback for paneless helpers). */
  sinceSource: 'agent' | 'terminal' | null;
  /** Epoch milliseconds when Herdr created the terminal (`created_ms`), or null when unreported. */
  createdMs?: number | null;
  pinned: boolean | null;
  focused: boolean | null;
  unreadCompletion: boolean | null;
  /** Agent's own status message when working/reporting, or null if unreported. */
  currentTask: string | null;
  lastAction: string | null;
  lastActionAtMs: number | null;
  blockedKind: BlockedKind | null;
  /** Agent's own reported blocked message, or null when none was reported. */
  blockedRequest: string | null;
  rates?: TokenRates;
  /** 0..1 normalized recent intensity, or null when unmeasured (always null in live mode). */
  intensity: number | null;
  /** Context used / capacity in tokens, null when unknown. */
  contextUsed: number | null;
  contextCapacity: number | null;
  /** Terminal's own working directory (never inherited from parent). */
  cwd: string | null;
  branch: string | null;
  workstationId: string | null;
  cardKey: string | null;
  cardNumber: number | null;
  cardTitle: string | null;
  factoryId: string | null;
  moonIds: string[];
  /** Non-agent child terminals (statusless builds/monitors) under this body. */
  processes: ProcessRow[];
  history: AgentHistoryEntry[];
}

export interface System {
  id: string;
  machineId: string;
  machineName: string;
  name: string;
  named: boolean;
  unassigned: boolean;
  folder: string | null;
  branch: string | null;
  active: boolean;
  planetIds: string[];
  moonCount: number;
  liveWorkingCount: number;
  lastKnownWorkingCount: number;
  attentionCount: number;
  unavailableAttentionCount: number;
}

export interface Machine {
  id: string;
  /** Null for local computer in Herdr commands; displayName is always human-readable. */
  machineKey: string | null;
  displayName: string;
  connection: ConnectionState;
  lastSeenMs: number | null;
  systemIds: string[];
  liveWorkingCount: number;
  lastKnownWorkingCount: number;
  attentionCount: number;
  totalAgents: number;
  gpuUtilization: string | null;
}

export type CardItemType = 'issue' | 'pull-request' | 'draft' | 'redacted';

export type CardFlag = 'discrepancy' | 'decision' | 'dead-letter';

export interface Card {
  id: string;
  itemType: CardItemType;
  /** Repository `owner/name` of this issue or PR, or null for drafts/redacted items. */
  repository: string | null;
  /** Null for draft or redacted items on a GitHub Project board. */
  number: number | null;
  title: string;
  kind: IssueKind;
  kindSource: KindSource;
  /** Null when the card has no Status recorded on the board. */
  stationId: string | null;
  boardStatus?: string | null;
  trackerState: 'open' | 'closed' | 'unknown';
  /** Non-null explanation when tracker state conflicts with recorded lane (null = no discrepancy). */
  discrepancy: string | null;
  /** Derived board-lane mark explaining why a card stands out (never an invented tracker priority). */
  flag: CardFlag | null;
  isParent: boolean;
  parentRepository: string | null;
  parentNumber: number | null;
  /** Canonical `owner/repo#n` keys of linked child cards present on this board. */
  childKeys: string[];
  childrenReported: number | null;
  /** Canonical `owner/repo#n` keys of blocking issues reported by GitHub (up to first 10). */
  blockedByKeys: string[];
  /** Total blocker count reported by GitHub's `blockedBy.totalCount`, or null when not reported. */
  blockedByTotal: number | null;
  waitReason: string | null;
  /** Status field updatedAt timestamp (displayed as "placed", not "waiting since"). */
  placedAtMs: number | null;
  seatLabel: string | null;
  bodyId: string | null;
  worktreePath: string | null;
  prNumber: number | null;
  prUrl: string | null;
  url: string | null;
  latestEvidence: string | null;
}

export interface Station {
  previewCount?: number;
  id: string;
  code: string;
  label: string;
  phaseId: string;
  column: FactoryColumn;
  presence: StationPresence;
  role: StationRole;
  cardIds: string[];
  oldestPlacedAtMs: number | null;
  exits: { toStationId: string; label: string; condition: string }[];
  metrics: {
    arrivals: number | null;
    departures: number | null;
    retries: number | null;
    waitingShare: string | null;
  };
}

export interface Phase {
  id: string;
  label: string;
  column: FactoryColumn;
  stationIds: string[];
  collapsedByDefault: boolean;
}

interface LineActivity {
  stationAt: number | null;
  boardAt: number | null;
  done: number;
  total: number;
}

export type RepositoryMomentKind = 'merged-pull-request' | 'closed-issue';

/** One merged pull request or closed issue, at the time GitHub reported for it. */
export interface RepositoryMoment {
  readonly kind: RepositoryMomentKind;
  readonly atMs: number;
  /** `owner/name` as GitHub reported it. */
  readonly repository: string;
  readonly number: number;
  /** Control characters removed, at most 160 characters. */
  readonly title: string;
  /** Only an `https://github.com/` address; null when GitHub gave anything else. */
  readonly url: string | null;
}

/** The newest moments of one complete read, newest first. */
export interface RepositoryMoments {
  readonly items: readonly RepositoryMoment[];
  /** True when older moments of the same read were left out to keep only the newest. */
  readonly olderLeftOut: boolean;
}

export interface RepositoryActivity {
  merged: number[];
  closed: number[];
  readAt: number;
  latest: number | null;
  /**
   * Absent when the times were not kept (a read from before they were, or a damaged list):
   * the times are unknown, which never means that nothing merged or closed.
   */
  moments?: RepositoryMoments;
}
export interface Factory {
  repositoryActivity?: RepositoryActivity | null;
  demoHistory?: { merged: number[]; closed: number[] };
  /** Present for registered factories, including the selected board. Null until the first successful read. */
  summary?: {
    open: number;
    review: number;
    unknown: number;
    phases: Record<string, number>;
    /** Missing role counts are distinct from present but empty stations. */
    hasDecision?: boolean;
    openParked?: number;
    statuses?: Record<string, number>;
    line?: LineActivity;
    repositories?: string[];
  } | null;
  id: string;
  name: string;
  repository: string;
  boardLabel: string;
  blueprintVersion: string;
  blueprintMismatchNote: string | null;
  sourceLabel: string;
  /** Epoch ms when Simian Space fetched this board snapshot (never substituted with boardUpdatedAtMs). */
  refreshedAtMs: number;
  /** GitHub project's own updatedAt timestamp ("board last changed"), or null when absent. */
  boardUpdatedAtMs: number | null;
  fromCache?: boolean;
  staleError: string | null;
  lineState: LineState;
  pauseReason: string | null;
  driverLabel: string | null;
  workforceOccupied: number | null;
  workforceCapacity: number | null;
  phases: Phase[];
  stations: Station[];
  cards: Card[];
  unclassifiedCardIds: string[];
  decisionCount: number;
  discrepancyCount: number;
}

export interface TimelineEvent {
  id: string;
  atMs: number | null;
  kind: 'attention' | 'completion' | 'exchange' | 'transition' | 'gap';
  title: string;
  /** Explicit narrative detail (demo/custom events), or null when formatted from the linked body's location. */
  detail: string | null;
  bodyId: string | null;
  cardNumber: number | null;
  systemId: string | null;
}

export type EventFilter = TimelineEvent['kind'] | AgentStatus | 'all';

export interface SimianSpaceSnapshot {
  mode: 'demo' | 'live';
  /** Whether live token and context reading is switched on (`'on'` in Demo; `'off'` or `'on'` in Live). */
  usage?: 'off' | 'on';
  /** Epoch ms when this snapshot was captured (used for snapshot timestamp and rebuild-clock checks). */
  capturedAtMs: number;
  machines: Machine[];
  systems: System[];
  bodies: Body[];
  exchanges: ExchangeItem[];
  talks24h?: TalkWindowSummary;
  workstations: WorkstationItem[];
  attentionQueue: AttentionItem[];
  registered?: boolean;
  /** Number of saved entries, including paused boards, once the local read succeeds. */
  factoryRegister?: 'pending' | 'failed' | number;
  factories: Factory[];
  events: TimelineEvent[];
}

export type SelectionTarget =
  | { kind: 'none' }
  | { kind: 'machine'; machineId: string }
  | { kind: 'system'; systemId: string }
  | { kind: 'body'; bodyId: string }
  | { kind: 'exchange'; exchangeId: string }
  | { kind: 'workstation'; workstationId: string }
  | { kind: 'station'; factoryId: string; stationId: string }
  | { kind: 'unclassified'; factoryId: string }
  | { kind: 'decisions'; factoryId: string }
  | { kind: 'card'; factoryId: string; cardId: string; fromStationId: string | null }
  | { kind: 'attention' }
  | { kind: 'event'; eventId: string };

/** Pure, `unknown`-validated input gathered by `io/herdr.ts` and consumed by `model/live/snapshot.ts`. */
export interface RawMachine {
  name: string | null;
  layout: 'loading' | 'ready' | 'unavailable' | 'unknown';
}

export interface RawSpace {
  id: string;
  name: string;
  named: boolean;
  folder: string | null;
  machine: string | null;
  branch: string | null;
  active: boolean;
}

export interface RawAgent {
  address: string;
  pane: string | null;
  space: string | null;
  tab: string | null;
  status: AgentStatus;
  sinceMs: number | null;
  app: string | null;
  programName: string | null;
  title: string | null;
  paneName: string | null;
  pinned: boolean;
  focused: boolean;
}

export interface RawPane {
  pane: string;
  terminal: string | null;
  tab: string;
  title: string | null;
  name: string | null;
  cwd: string | null;
  branch: string | null;
  focused: boolean;
}

export interface RawTerminal {
  address: string;
  state: 'live' | 'finished' | 'unknown';
  name: string | null;
  template: string | null;
  title: string | null;
  parent: string | null;
  /** Launch working directory reported on the terminal record (`cwd`), or null. */
  cwd: string | null;
  /** Live foreground process working directory (`foreground.cwd`), or null. */
  foregroundCwd: string | null;
  /** Validated agent status word, or null when this terminal reports no agent status. */
  status: AgentStatus | null;
  /** Agent's reported app identifier (`report.app`), or null. */
  app: string | null;
  /** Agent's reported status message (`report.msg`), or null. */
  statusMessage: string | null;
  /** Agent's reported blocked kind (`permission` | `question` | `auth`), or null. */
  blockedKind: BlockedKind | null;
  /** Epoch ms when status last changed (top-level `status_ms`), or null. */
  statusMs: number | null;
  /** Monotonic turn number reported by Herdr (`turn`), or null when omitted. */
  turn?: number | null;
  /** Terminal creation epoch ms (`created_ms`), or null when omitted. */
  createdMs?: number | null;
  /** Program name from Herdr's program table (`program.name`), or null. */
  programName: string | null;
  /** `herdr.space` label (local id without machine prefix), or null. */
  spaceLabel: string | null;
  /** Raw launch argv inspected ONLY for literal `--model <x>`, never displayed. */
  argv: string[];
  /** Raw foreground process argv inspected ONLY for literal `--model <x>`, never displayed. */
  foregroundArgv: string[];
  /** Root PTY process id (`pid`), when reported. */
  pid?: number | null;
  /** Foreground process id (`foreground.pid`), when reported. */
  foregroundPid?: number | null;
  /** What the terminal reports beside its agent (`records`), by id; absent when it reports none. */
  backgroundTasks?: RawBackgroundTask[];
}

/** One entry of a terminal's `records`: another thing its program reports on. */
export interface RawBackgroundTask {
  id: string;
  app: string | null;
  title: string | null;
  state: AgentStatus;
}

export interface TokenRates {
  /** Input tokens per minute over the last five minutes, cache included. */
  readonly readPerMin: number | null;
  /** The part of readPerMin that came from the cache. */
  readonly readCachedPerMin: number | null;
  /** Output tokens per minute over the last five minutes. */
  readonly writtenPerMin: number | null;
  /** False when the read did not reach back five minutes: the rates are then a lower bound. */
  readonly rateCovered: boolean;
  /** The part of the rates above that its helpers read and wrote; unset when they did neither. */
  readonly helpers?: { readonly readPerMin: number; readonly writtenPerMin: number };
}
export interface LiveBodyUsageOverlay extends TokenRates {
  readonly createdMs: number | null;
  readonly contextUsed: number | null;
  readonly contextCapacity: number | null;
}

export interface LiveInput {
  machines: RawMachine[];
  spaces: RawSpace[];
  agents: RawAgent[];
  panes: RawPane[];
  terminals: RawTerminal[];
}
